import https from 'node:https'
import { err, ok, type Result } from '@shared/result'
import { applyRotatedWebId, forceRotateWebId } from './web-id-rotator'

export interface AccountCheckResult {
  nickname: string
}

export const checkPgyAccount = (cookies: string): Promise<Result<AccountCheckResult>> =>
  new Promise((resolve) => {
    const rotatedCookies = applyRotatedWebId(cookies)
    const request = https.request(
      {
        hostname: 'pgy.xiaohongshu.com',
        port: 443,
        path: '/api/solar/user/info',
        method: 'GET',
        headers: {
          accept: 'application/json, text/plain, */*',
          'accept-encoding': 'identity',
          'accept-language': 'zh-CN,zh;q=0.9',
          referer: 'https://pgy.xiaohongshu.com/solar/pre-trade/home',
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/127.0.0.0 Safari/537.36',
          cookie: rotatedCookies
        },
        timeout: 10000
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
            const json = JSON.parse(raw) as Record<string, any>
            if (json.success === true && json.code === 0) {
              resolve(ok({ nickname: String(json.data?.roleInfoList?.[0]?.nickName ?? '') }))
              return
            }
            const message = String(json.msg ?? '账号验证失败')
            if (
              statusCode === 429 ||
              statusCode === 461 ||
              json.code === 300013 ||
              message.includes('安全限制') ||
              message.includes('异常访问')
            ) {
              forceRotateWebId(cookies)
              resolve(err('RATE_LIMITED', message, { retryable: true }))
              return
            }
            resolve(err('AUTH_EXPIRED', message))
          } catch (error) {
            if (statusCode === 429 || statusCode === 461 || raw.includes('300013') || raw.includes('安全限制')) {
              forceRotateWebId(cookies)
              resolve(err('RATE_LIMITED', '触发平台安全限制(300013)', { retryable: true }))
              return
            }
            resolve(err('INVALID_RESPONSE', error instanceof Error ? error.message : '响应解析失败'))
          }
        })
      }
    )

    request.on('error', (error) => resolve(err('NETWORK', error.message, { retryable: true })))
    request.on('timeout', () => {
      request.destroy()
      resolve(err('NETWORK', '账号验证请求超时', { retryable: true }))
    })
    request.end()
  })