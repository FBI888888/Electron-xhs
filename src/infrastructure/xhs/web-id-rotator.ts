import { createHash, randomBytes } from 'node:crypto'

export const WEB_ID_ROTATE_INTERVAL = 50
const DEFAULT_WEB_ID_LENGTH = 32
const SHARED_STATE_KEY = Symbol.for('xhs.pgyWebIdRotator')
const WEB_ID_COOKIE_PATTERN = /(^|;\s*)webId=([^;]*)/i

interface AccountWebIdEntry {
  epoch: number
  webId: string
}

interface SharedWebIdState {
  requestCount: number
  epoch: number
  entries: Map<string, AccountWebIdEntry>
}

const getSharedState = (): SharedWebIdState => {
  const holder = globalThis as Record<PropertyKey, unknown>
  const existing = holder[SHARED_STATE_KEY] as SharedWebIdState | undefined
  if (existing && existing.entries instanceof Map) return existing
  const created: SharedWebIdState = {
    requestCount: 0,
    epoch: 0,
    entries: new Map<string, AccountWebIdEntry>()
  }
  holder[SHARED_STATE_KEY] = created
  return created
}

const generateRandomHex = (length: number, previous?: string): string => {
  const size = length >= 8 ? length : DEFAULT_WEB_ID_LENGTH
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = randomBytes(Math.ceil(size / 2)).toString('hex').slice(0, size)
    if (candidate !== previous) return candidate
  }
  return randomBytes(Math.ceil(size / 2)).toString('hex').slice(0, size)
}

const extractAccountKey = (cookies: string): string => {
  const a1Match = cookies.match(/(?:^|;\s*)a1=([^;]+)/i)
  if (a1Match?.[1]?.trim()) return `a1:${a1Match[1].trim()}`
  const normalized = cookies.replace(WEB_ID_COOKIE_PATTERN, '$1webId=').trim()
  return `hash:${createHash('sha256').update(normalized).digest('hex').slice(0, 16)}`
}

const replaceOrAppendWebId = (cookies: string, webId: string): string => {
  if (WEB_ID_COOKIE_PATTERN.test(cookies)) {
    return cookies.replace(WEB_ID_COOKIE_PATTERN, `$1webId=${webId}`)
  }
  const trimmed = cookies.trim().replace(/;+\s*$/, '')
  return trimmed ? `${trimmed}; webId=${webId}` : `webId=${webId}`
}

export const applyRotatedWebId = (
  cookies: string,
  rotateInterval: number = WEB_ID_ROTATE_INTERVAL
): string => {
  if (!cookies || !cookies.trim()) return cookies
  const interval = Math.max(1, Math.trunc(rotateInterval))
  const state = getSharedState()
  state.requestCount += 1
  if (state.requestCount > interval) {
    state.requestCount = 1
    state.epoch += 1
  }

  const accountKey = extractAccountKey(cookies)
  const existingMatch = cookies.match(WEB_ID_COOKIE_PATTERN)
  const originalWebId = existingMatch?.[2]?.trim() ?? ''
  const targetLength = originalWebId.length >= 8 ? originalWebId.length : DEFAULT_WEB_ID_LENGTH
  let entry = state.entries.get(accountKey)

  if (!entry) {
    const initialWebId =
      state.epoch === 0 && originalWebId.length >= 8
        ? originalWebId
        : generateRandomHex(targetLength, originalWebId || undefined)
    entry = { epoch: state.epoch, webId: initialWebId }
    state.entries.set(accountKey, entry)
  } else if (entry.epoch !== state.epoch) {
    entry = {
      epoch: state.epoch,
      webId: generateRandomHex(targetLength, entry.webId)
    }
    state.entries.set(accountKey, entry)
  }

  return replaceOrAppendWebId(cookies, entry.webId)
}

export const forceRotateWebId = (cookies: string): string => {
  if (!cookies || !cookies.trim()) return cookies
  const state = getSharedState()
  const accountKey = extractAccountKey(cookies)
  const existingMatch = cookies.match(WEB_ID_COOKIE_PATTERN)
  const originalWebId = existingMatch?.[2]?.trim() ?? ''
  const targetLength = originalWebId.length >= 8 ? originalWebId.length : DEFAULT_WEB_ID_LENGTH
  const current = state.entries.get(accountKey)?.webId ?? (originalWebId || undefined)
  const nextWebId = generateRandomHex(targetLength, current)
  state.entries.set(accountKey, { epoch: state.epoch, webId: nextWebId })
  state.requestCount = 0
  return replaceOrAppendWebId(cookies, nextWebId)
}

export const resetWebIdRotator = (): void => {
  const state = getSharedState()
  state.requestCount = 0
  state.epoch = 0
  state.entries.clear()
}
