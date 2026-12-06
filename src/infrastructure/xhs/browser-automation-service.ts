import { BrowserWindow, session } from 'electron'
import http from 'node:http'
import https from 'node:https'
import { randomUUID } from 'node:crypto'
import type {
  Account,
  BloggerListItem,
  InviteItem,
  LinkConversionItem
} from '@shared/models'
import { err, ok, type Result } from '@shared/result'
import { extractBaseProfileUrl, extractProfileUserId } from '@domain/profile-url'
import type { CookieRepository } from '../persistence/cookie-repository'
import { buildSignedReplayHeaders } from './pgy-sign'
import { applyRotatedWebId, forceRotateWebId } from './web-id-rotator'

const readHeaderCaseInsensitive = (
  headers: Record<string, string | string[]>,
  target: string
): string | undefined => {
  const lower = target.toLowerCase()
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() === lower) {
      return Array.isArray(value) ? value.join('; ') : value
    }
  }
  return undefined
}

interface CapturedRequest {
  requestId?: number
  url: string
  body: Record<string, unknown>
  headers: Record<string, string | string[]>
}

interface JsonHttpResponse<T> {
  statusCode: number
  payload: T
}

const cookieHeader = async (partition: Electron.Session, url: string): Promise<string> => {
  const cookies = await partition.cookies.get({ url })
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
}

const setCookieHeader = async (
  targetSession: Electron.Session,
  origin: string,
  cookies: string
): Promise<void> => {
  for (const pair of cookies.split(';').map((value) => value.trim()).filter(Boolean)) {
    const [name, ...parts] = pair.split('=')
    if (!name || parts.length === 0) continue
    await targetSession.cookies
      .set({ url: origin, name: name.trim(), value: parts.join('=').trim(), domain: '.xiaohongshu.com' })
      .catch(() => undefined)
  }
}

const formatResponseFailure = (
  fallback: string,
  statusCode: number,
  payload: Record<string, any>
): string => {
  const rawMessage = String(payload.msg ?? payload.data?.hint ?? '').trim()
  if (rawMessage) return rawMessage
  const details = [
    statusCode && statusCode !== 200 ? `HTTP ${statusCode}` : '',
    payload.code !== undefined && payload.code !== null ? `code=${payload.code}` : ''
  ].filter(Boolean)
  return details.length > 0 ? `${fallback}（${details.join(', ')}）` : fallback
}

const followShortLinkRedirects = (
  initialUrl: string,
  cookies: string,
  maxHops = 6
): Promise<string> =>
  new Promise((resolve) => {
    let current = initialUrl
    let hops = 0
    const step = (): void => {
      if (hops >= maxHops) {
        resolve('')
        return
      }
      hops += 1
      let parsed: URL
      try {
        parsed = new URL(current)
      } catch {
        resolve('')
        return
      }
      const client = parsed.protocol === 'http:' ? http : https
      const req = client.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || undefined,
          path: `${parsed.pathname}${parsed.search}`,
          method: 'GET',
          headers: {
            'user-agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
            accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'accept-language': 'zh-CN,zh;q=0.9',
            ...(cookies ? { cookie: cookies } : {})
          },
          timeout: 5000
        },
        (res) => {
          res.resume()
          const location = res.headers.location
          if (location && res.statusCode && res.statusCode >= 300 && res.statusCode < 400) {
            try {
              const nextUrl = new URL(location, current).toString()
              const matched = extractBaseProfileUrl(nextUrl)
              if (matched) {
                resolve(matched)
                return
              }
              if (/xiaohongshu\.com\/(?:login|explore\/login)/i.test(nextUrl)) {
                resolve('')
                return
              }
              current = nextUrl
              step()
              return
            } catch {
              resolve('')
              return
            }
          }
          resolve(extractBaseProfileUrl(current))
        }
      )
      req.on('error', () => resolve(''))
      req.on('timeout', () => {
        req.destroy()
        resolve('')
      })
      req.end()
    }
    step()
  })

const requestJson = <T>(
  url: URL,
  method: 'GET' | 'POST',
  headers: Record<string, string | string[]>,
  body?: string
): Promise<Result<JsonHttpResponse<T>>> =>
  new Promise((resolve) => {
    const request = https.request(
      {
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        method,
        headers: { ...headers, 'accept-encoding': 'identity' },
        timeout: 15000
      },
      (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk) =>
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        )
        response.on('end', () => {
          const statusCode = response.statusCode ?? 0
          const raw = Buffer.concat(chunks).toString('utf8')
          try {
            resolve(ok({ statusCode, payload: JSON.parse(raw) as T }))
          } catch (error) {
            const detail = statusCode && statusCode !== 200 ? `（HTTP ${statusCode}）` : ''
            resolve(
              err(
                'INVALID_RESPONSE',
                `${error instanceof Error ? error.message : '响应解析失败'}${detail}`
              )
            )
          }
        })
      }
    )
    request.on('error', (error) => resolve(err('NETWORK', error.message, { retryable: true })))
    request.on('timeout', () => {
      request.destroy()
      resolve(err('NETWORK', '请求超时', { retryable: true }))
    })
    if (body) request.write(body)
    request.end()
  })

export class BrowserAutomationService {
  private xhsLoginWindow: BrowserWindow | null = null
  private bloggerWindow: BrowserWindow | null = null
  private inviteWindow: BrowserWindow | null = null
  private capturedBloggerRequest: CapturedRequest | null = null
  private capturedInviteRequest: CapturedRequest | null = null
  private counter = 0

  constructor(
    private readonly parent: () => BrowserWindow | null,
    private readonly xhsCookies: CookieRepository
  ) {}

  async openXhsLogin(onCaptured: () => void): Promise<Result<void>> {
    if (this.xhsLoginWindow && !this.xhsLoginWindow.isDestroyed()) {
      this.xhsLoginWindow.focus()
      return ok(undefined)
    }

    const partition = `memory-xhs-login-${Date.now()}-${this.counter++}`
    const loginSession = session.fromPartition(partition, { cache: false })
    this.xhsLoginWindow = new BrowserWindow({
      width: 1200,
      height: 820,
      parent: this.parent() ?? undefined,
      title: '登录小红书',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        partition
      }
    })

    let captured = false
    const completeLogin = async (): Promise<void> => {
      if (captured || !this.xhsLoginWindow || this.xhsLoginWindow.isDestroyed()) return
      const cookies = await cookieHeader(loginSession, 'https://www.xiaohongshu.com')
      if (!cookies) return
      captured = true
      await this.xhsCookies.set(cookies)
      onCaptured()
      if (this.xhsLoginWindow && !this.xhsLoginWindow.isDestroyed()) {
        this.xhsLoginWindow.close()
      }
    }

    // Intercept the page's own signed /api/sns/web/v2/user/me (or selfinfo) responses via CDP
    const loginWindow = this.xhsLoginWindow
    const trackedRequestIds = new Set<string>()
    let cdpAttached = false
    const attachNetworkObserver = (): void => {
      if (cdpAttached || loginWindow.isDestroyed()) return
      cdpAttached = true
      try {
        loginWindow.webContents.debugger.attach('1.3')
        loginWindow.webContents.debugger.on('message', async (_event, method, params) => {
          if (captured || loginWindow.isDestroyed()) return
          if (method === 'Network.requestWillBeSent') {
            const url = String(params?.request?.url ?? '')
            if (url.includes('/api/sns/web/v2/user/me') || url.includes('/api/sns/web/v1/user/selfinfo')) {
              trackedRequestIds.add(String(params.requestId))
            }
          } else if (method === 'Network.loadingFinished') {
            const requestId = String(params?.requestId ?? '')
            if (!trackedRequestIds.has(requestId)) return
            trackedRequestIds.delete(requestId)
            try {
              const bodyResult = (await loginWindow.webContents.debugger.sendCommand(
                'Network.getResponseBody',
                { requestId }
              )) as { body?: string; base64Encoded?: boolean }
              const raw = bodyResult.base64Encoded
                ? Buffer.from(bodyResult.body ?? '', 'base64').toString('utf8')
                : (bodyResult.body ?? '')
              const parsed = JSON.parse(raw) as Record<string, any>
              if (
                parsed?.success === true &&
                parsed?.data?.guest !== true &&
                (parsed?.data?.red_id || parsed?.data?.user_id)
              ) {
                await completeLogin()
              }
            } catch {
              return
            }
          }
        })
        void loginWindow.webContents.debugger.sendCommand('Network.enable').catch(() => undefined)
      } catch {
        cdpAttached = false
      }
    }
    loginWindow.webContents.once('did-start-loading', attachNetworkObserver)

    // Fallback poll using page state + web_session cookie (no unsigned fetch calls)
    const timer = setInterval(async () => {
      if (captured || !this.xhsLoginWindow || this.xhsLoginWindow.isDestroyed()) return
      try {
        const currentUrl = this.xhsLoginWindow.webContents.getURL()
        const cookies = await loginSession.cookies.get({ url: 'https://www.xiaohongshu.com' })
        const hasSession = cookies.some((cookie) => cookie.name === 'web_session' && cookie.value.length > 10)
        if (!hasSession) return
        const loggedIn = (await this.xhsLoginWindow.webContents.executeJavaScript(`
          (() => {
            const user = window.__INITIAL_STATE__?.user;
            if (!user) return false;
            const loggedFlag = user.loggedIn === true || user.loggedIn?._value === true;
            const info = user.userInfo?._rawValue || user.userInfo?._value || user.userInfo || {};
            const hasId = Boolean(info.redId || info.red_id || info.userId || info.user_id);
            return Boolean((loggedFlag || hasId) && info.guest !== true);
          })()
        `)) as boolean
        if (loggedIn || (hasSession && !/xiaohongshu\.com\/login/i.test(currentUrl) && currentUrl.includes('xiaohongshu.com/user/profile'))) {
          await completeLogin()
        }
      } catch {
        return
      }
    }, 1500)

    this.xhsLoginWindow.on('closed', () => {
      clearInterval(timer)
      if (cdpAttached) {
        try {
          if (!loginWindow.isDestroyed() && loginWindow.webContents.debugger.isAttached()) {
            loginWindow.webContents.debugger.detach()
          }
        } catch {
          // ignore detach errors on closed window
        }
      }
      void loginSession.clearStorageData()
      void loginSession.clearCache()
      this.xhsLoginWindow = null
    })
    await this.xhsLoginWindow.loadURL('https://www.xiaohongshu.com/login')
    attachNetworkObserver()
    return ok(undefined)
  }

  async resolveShortLink(shortUrl: string): Promise<Result<LinkConversionItem>> {
    if (!/^https?:\/\/(?:www\.)?xhslink\.com\//i.test(shortUrl)) {
      return err('INVALID_INPUT', '短链接格式无效')
    }
    const storedCookies = await this.xhsCookies.get()
    // Fast path: follow HTTP 3xx redirects without spawning a hidden BrowserWindow
    const fastUrl = await followShortLinkRedirects(shortUrl, storedCookies)
    if (fastUrl) {
      return ok({ id: randomUUID(), shortUrl, longUrl: fastUrl, status: 'success' })
    }

    const partition = `memory-link-${Date.now()}-${this.counter++}`
    const linkSession = session.fromPartition(partition, { cache: false })
    await setCookieHeader(linkSession, 'https://www.xiaohongshu.com', storedCookies)

    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        partition
      }
    })

    return new Promise((resolve) => {
      let finalUrl = ''
      let settled = false
      let loginRetries = 0
      const finish = (result: Result<LinkConversionItem>): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        if (!window.isDestroyed()) window.close()
        void linkSession.clearStorageData()
        void linkSession.clearCache()
        resolve(result)
      }
      const capture = (_event: Electron.Event, url: string): void => {
        finalUrl = url
        const baseUrl = extractBaseProfileUrl(url)
        if (baseUrl) {
          finish(ok({ id: randomUUID(), shortUrl, longUrl: baseUrl, status: 'success' }))
          return
        }
        const loginRedirect = /xiaohongshu\.com\/(?:login|explore\/login)/i.test(url)
        if (loginRedirect && storedCookies && loginRetries < 2) {
          loginRetries += 1
          void setCookieHeader(linkSession, 'https://www.xiaohongshu.com', storedCookies).then(() =>
            window.loadURL(shortUrl).catch((error) => finish(err('NETWORK', error.message)))
          )
        }
      }
      window.webContents.on('will-redirect', capture)
      window.webContents.on('did-redirect-navigation', capture)
      window.webContents.on('did-navigate', capture)
      window.webContents.on('did-navigate-in-page', capture)
      window.on('closed', () => {
        if (!settled) finish(err('CANCELLED', '链接转换窗口已关闭'))
      })
      const timeout = setTimeout(() => {
        const baseUrl = extractBaseProfileUrl(finalUrl)
        finish(
          baseUrl
            ? ok({ id: randomUUID(), shortUrl, longUrl: baseUrl, status: 'success' })
            : ok({
                id: randomUUID(),
                shortUrl,
                longUrl: finalUrl,
                status: 'unrecognized',
                message: /xiaohongshu\.com\/(?:login|explore\/login)/i.test(finalUrl)
                  ? '登录凭据已失效，请重新登录小红书后重试'
                  : '跳转成功，但未识别到达人主页链接'
              })
        )
      }, 15000)
      void window.loadURL(shortUrl).catch((error) => finish(err('NETWORK', error.message)))
    })
  }

  async openBloggerBrowser(account: Account, onCaptured: () => void): Promise<Result<void>> {
    if (this.bloggerWindow && !this.bloggerWindow.isDestroyed()) {
      this.bloggerWindow.focus()
      return ok(undefined)
    }
    const partition = `memory-blogger-${Date.now()}-${this.counter++}`
    const browserSession = session.fromPartition(partition, { cache: false })
    await setCookieHeader(browserSession, 'https://pgy.xiaohongshu.com', account.cookies)
    this.capturedBloggerRequest = null

    browserSession.webRequest.onBeforeRequest(
      { urls: ['https://pgy.xiaohongshu.com/api/solar/cooperator/blogger/v2*'] },
      (details, callback) => {
        const bytes = details.uploadData?.[0]?.bytes
        if (details.method === 'POST' && bytes) {
          try {
            this.capturedBloggerRequest = {
              requestId: details.id,
              url: details.url,
              body: JSON.parse(bytes.toString('utf8')) as Record<string, unknown>,
              headers: {}
            }
          } catch {
            this.capturedBloggerRequest = null
          }
        }
        callback({})
      }
    )
    browserSession.webRequest.onBeforeSendHeaders(
      { urls: ['https://pgy.xiaohongshu.com/api/solar/cooperator/blogger/v2*'] },
      (details, callback) => {
        if (
          this.capturedBloggerRequest &&
          details.method === 'POST' &&
          this.capturedBloggerRequest.requestId === details.id
        ) {
          this.capturedBloggerRequest.headers = { ...details.requestHeaders }
          onCaptured()
        }
        callback({ requestHeaders: details.requestHeaders })
      }
    )

    this.bloggerWindow = new BrowserWindow({
      width: 1400,
      height: 900,
      parent: this.parent() ?? undefined,
      title: '博主广场',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, partition }
    })
    this.bloggerWindow.on('closed', () => {
      void browserSession.clearStorageData()
      void browserSession.clearCache()
      this.bloggerWindow = null
    })
    await this.bloggerWindow.loadURL('https://pgy.xiaohongshu.com/solar/pre-trade/note/kol')
    return ok(undefined)
  }

  async fetchBloggerPage(page: number): Promise<Result<{ items: BloggerListItem[]; total: number }>> {
    const captured = this.capturedBloggerRequest
    if (!captured) return err('CONFLICT', '请先在博主广场完成一次筛选，以捕获查询条件')
    const body = JSON.stringify({ ...captured.body, pageNum: page })
    const capturedCookie = readHeaderCaseInsensitive(captured.headers, 'cookie')
    const rotatedCookie = capturedCookie ? applyRotatedWebId(capturedCookie) : undefined
    const headers = buildSignedReplayHeaders({
      url: captured.url,
      capturedHeaders: captured.headers,
      body,
      cookieOverride: rotatedCookie
    })
    const response = await requestJson<Record<string, any>>(
      new URL(captured.url),
      'POST',
      headers,
      body
    )
    if (!response.ok) return response
    const { statusCode, payload } = response.data
    if (payload.success !== true || payload.code !== 0) {
      const message = formatResponseFailure('达人列表获取失败', statusCode, payload)
      const normalized = message.toLowerCase()
      if (
        statusCode === 429 ||
        statusCode === 461 ||
        payload.code === 300013 ||
        normalized.includes('安全限制') ||
        normalized.includes('异常访问')
      ) {
        if (capturedCookie) forceRotateWebId(capturedCookie)
        return err('RATE_LIMITED', message, { retryable: true })
      }
      if (
        statusCode === 401 ||
        statusCode === 403 ||
        payload.code === 401 ||
        payload.code === 403 ||
        payload.code === -100 ||
        normalized.includes('登录') ||
        normalized.includes('cookie')
      ) {
        return err('AUTH_EXPIRED', message)
      }
      return err('INVALID_RESPONSE', message)
    }
    const rawItems = Array.isArray(payload.data?.kols) ? payload.data.kols : []
    const items = rawItems.map((raw: Record<string, any>) => ({
      userId: String(raw.userId ?? raw.kolId ?? raw.id ?? ''),
      name: String(raw.name ?? raw.nickName ?? ''),
      avatarUrl: String(raw.headPhoto ?? raw.avatar ?? raw.image ?? raw.imageb ?? raw.headImage ?? raw.avatarUrl ?? ''),
      location: String(raw.location ?? ''),
      fansCount: Number(raw.fansCount || raw.fansNum || 0),
      picturePrice: Number(raw.picturePrice ?? 0),
      videoPrice: Number(raw.videoPrice ?? 0),
      raw
    }))
    return ok({ items, total: Number(payload.data?.total ?? items.length) })
  }

  closeBloggerBrowser(): Result<void> {
    this.bloggerWindow?.close()
    this.bloggerWindow = null
    this.capturedBloggerRequest = null
    return ok(undefined)
  }

  async openBloggerDetail(account: Account, profileUrl: string): Promise<Result<void>> {
    const userId = extractProfileUserId(profileUrl)
    if (!userId) return err('INVALID_INPUT', '无法识别达人主页地址')
    const partition = `memory-blogger-detail-${Date.now()}-${this.counter++}`
    const detailSession = session.fromPartition(partition, { cache: false })
    await setCookieHeader(detailSession, 'https://pgy.xiaohongshu.com', account.cookies)
    const window = new BrowserWindow({
      width: 1200,
      height: 820,
      parent: this.parent() ?? undefined,
      title: '博主详情',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, partition }
    })
    window.on('closed', () => {
      void detailSession.clearStorageData()
      void detailSession.clearCache()
    })
    try {
      await window.loadURL(`https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/${userId}`)
      return ok(undefined)
    } catch (error) {
      if (!window.isDestroyed()) window.close()
      return err('NETWORK', error instanceof Error ? error.message : '达人详情页加载失败')
    }
  }

  async openInviteBrowser(
    account: Account,
    profileUrl: string,
    onCaptured: (kolId?: string) => void
  ): Promise<Result<void>> {
    if (this.inviteWindow && !this.inviteWindow.isDestroyed()) {
      this.inviteWindow.close()
      this.inviteWindow = null
    }
    const partition = `memory-invite-${Date.now()}-${this.counter++}`
    const inviteSession = session.fromPartition(partition, { cache: false })
    await setCookieHeader(inviteSession, 'https://pgy.xiaohongshu.com', account.cookies)
    this.capturedInviteRequest = null

    inviteSession.webRequest.onBeforeRequest(
      { urls: ['https://pgy.xiaohongshu.com/api/solar/invite/initiate_invite*'] },
      (details, callback) => {
        const bytes = details.uploadData?.[0]?.bytes
        if (details.method === 'POST' && bytes) {
          try {
            this.capturedInviteRequest = {
              requestId: details.id,
              url: details.url,
              body: JSON.parse(bytes.toString('utf8')) as Record<string, unknown>,
              headers: {}
            }
          } catch {
            this.capturedInviteRequest = null
          }
        }
        callback({})
      }
    )
    inviteSession.webRequest.onBeforeSendHeaders(
      { urls: ['https://pgy.xiaohongshu.com/api/solar/invite/initiate_invite*'] },
      (details, callback) => {
        if (
          this.capturedInviteRequest &&
          details.method === 'POST' &&
          this.capturedInviteRequest.requestId === details.id
        ) {
          this.capturedInviteRequest.headers = { ...details.requestHeaders }
          const kolId = String(this.capturedInviteRequest.body.kolId ?? '').trim() || undefined
          onCaptured(kolId)
        }
        callback({ requestHeaders: details.requestHeaders })
      }
    )

    const inviteWindow = new BrowserWindow({
      width: 1200,
      height: 820,
      parent: this.parent() ?? undefined,
      title: '达人邀约',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, partition }
    })
    this.inviteWindow = inviteWindow
    inviteWindow.webContents.setWindowOpenHandler(() => ({
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent: inviteWindow,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, partition }
      }
    }))
    inviteWindow.on('closed', () => {
      void inviteSession.clearStorageData()
      void inviteSession.clearCache()
      if (this.inviteWindow === inviteWindow) this.inviteWindow = null
    })
    const kolId = extractProfileUserId(profileUrl)
    const inviteUrl = kolId
      ? `https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/${kolId}`
      : profileUrl
    await inviteWindow.loadURL(inviteUrl)
    return ok(undefined)
  }

  closeInviteBrowser(): Result<void> {
    if (this.inviteWindow && !this.inviteWindow.isDestroyed()) {
      this.inviteWindow.close()
    }
    this.inviteWindow = null
    this.capturedInviteRequest = null
    return ok(undefined)
  }

  async sendInvite(item: InviteItem, account: Account): Promise<Result<InviteItem>> {
    const captured = this.capturedInviteRequest
    if (!captured) return err('CONFLICT', '请先手动发起一次邀约，以捕获请求模板')
    const kolId = extractProfileUserId(item.profileUrl)
    if (!kolId) return err('INVALID_INPUT', '无法从达人主页解析 ID')

    const body = JSON.stringify({
      ...captured.body,
      kolId,
      inviteType: ['视频', '视频合作'].includes(item.cooperationType.trim()) ? 2 : 1,
      productName: item.productName,
      inviteContent: item.content,
      contactInfo: item.contact
    })
    const rotatedCookie = applyRotatedWebId(account.cookies)
    const headers = buildSignedReplayHeaders({
      url: captured.url,
      capturedHeaders: captured.headers,
      body,
      cookieOverride: rotatedCookie
    })
    const response = await requestJson<Record<string, any>>(new URL(captured.url), 'POST', headers, body)
    if (!response.ok) return response
    const { statusCode, payload } = response.data
    const success = payload.success === true && payload.code === 0 && payload.data?.inviteSucceed === true
    const message = success
      ? '邀约成功'
      : formatResponseFailure('邀约失败', statusCode, payload)
    const updated: InviteItem = {
      ...item,
      status: success ? 'success' : 'failed',
      message,
      invitedAt: success ? new Date().toISOString() : undefined
    }
    if (success) return ok(updated)
    const normalized = message.toLowerCase()
    if (
      statusCode === 429 ||
      statusCode === 461 ||
      payload.code === 300013 ||
      normalized.includes('安全限制') ||
      normalized.includes('异常访问')
    ) {
      forceRotateWebId(account.cookies)
      return err('RATE_LIMITED', message, { retryable: true })
    }
    if (
      statusCode === 401 ||
      statusCode === 403 ||
      payload.code === 401 ||
      payload.code === 403 ||
      payload.code === -100 ||
      normalized.includes('登录') ||
      normalized.includes('cookie')
    ) {
      return err('AUTH_EXPIRED', message)
    }
    return err('INVALID_RESPONSE', message)
  }
}