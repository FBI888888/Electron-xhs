import { beforeEach, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import {
  WEB_ID_ROTATE_INTERVAL,
  applyRotatedWebId,
  forceRotateWebId,
  resetWebIdRotator
} from './web-id-rotator'

const require = createRequire(import.meta.url)
const legacyApi = require('../../../main/api.js') as {
  getRequestOptions: (url: string, cookies: string) => { headers: Record<string, string> }
  WEB_ID_ROTATE_INTERVAL: number
}

const readWebId = (cookies: string): string => cookies.match(/(?:^|;\s*)webId=([^;]+)/i)?.[1] ?? ''

describe('web-id-rotator', () => {
  beforeEach(() => {
    resetWebIdRotator()
  })

  it('rotates webId every 50 arbitrary requests instead of every single request', () => {
    const initialWebId = '0123456789abcdef0123456789abcdef'
    const baseCookie = `a1=acc-a1-value; webId=${initialWebId}; gid=abc`

    expect(WEB_ID_ROTATE_INTERVAL).toBe(50)
    expect(legacyApi.WEB_ID_ROTATE_INTERVAL).toBe(50)

    const firstBatch = new Set<string>()
    for (let i = 0; i < 50; i += 1) {
      firstBatch.add(readWebId(applyRotatedWebId(baseCookie)))
    }
    expect([...firstBatch]).toEqual([initialWebId])

    const secondBatch = new Set<string>()
    for (let i = 0; i < 50; i += 1) {
      secondBatch.add(readWebId(applyRotatedWebId(baseCookie)))
    }
    expect(secondBatch.size).toBe(1)
    const rotated1 = [...secondBatch][0]!
    expect(rotated1).toMatch(/^[0-9a-f]{32}$/)
    expect(rotated1).not.toBe(initialWebId)

    const rotated2 = readWebId(applyRotatedWebId(baseCookie))
    expect(rotated2).toMatch(/^[0-9a-f]{32}$/)
    expect(rotated2).not.toBe(rotated1)
  })

  it('shares the exact 50-request counter across TS modules and main/api.js', () => {
    const initialWebId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const baseCookie = `a1=shared-a1; webId=${initialWebId}`
    const url = 'https://pgy.xiaohongshu.com/api/solar/cooperator/user/blogger/123456'

    // 30 requests via TS rotator + 20 requests via main/api.js = 50 requests in epoch 0
    for (let i = 0; i < 30; i += 1) {
      expect(readWebId(applyRotatedWebId(baseCookie))).toBe(initialWebId)
    }
    for (let i = 0; i < 20; i += 1) {
      const opts = legacyApi.getRequestOptions(url, baseCookie)
      expect(readWebId(opts.headers.Cookie ?? '')).toBe(initialWebId)
    }

    // 51st request via main/api.js must rotate to a new random webId
    const opts51 = legacyApi.getRequestOptions(url, baseCookie)
    const rotatedFromLegacy = readWebId(opts51.headers.Cookie ?? '')
    expect(rotatedFromLegacy).toMatch(/^[0-9a-f]{32}$/)
    expect(rotatedFromLegacy).not.toBe(initialWebId)

    // 52nd request via TS rotator must reuse the exact same rotated webId
    expect(readWebId(applyRotatedWebId(baseCookie))).toBe(rotatedFromLegacy)
  })

  it('keeps distinct random webIds for different accounts and preserves non-webId cookies', () => {
    const cookieA = 'a1=account-A; mywebId=keep-me; webId=11111111111111111111111111111111'
    const cookieB = 'a1=account-B; gid=xyz'

    // Advance 50 requests
    for (let i = 0; i < 25; i += 1) {
      applyRotatedWebId(cookieA)
      applyRotatedWebId(cookieB)
    }

    // 51st & 52nd trigger rotation for both accounts
    const nextA = applyRotatedWebId(cookieA)
    const nextB = applyRotatedWebId(cookieB)
    const webIdA = readWebId(nextA)
    const webIdB = readWebId(nextB)

    expect(nextA).toContain('mywebId=keep-me')
    expect(webIdA).toMatch(/^[0-9a-f]{32}$/)
    expect(webIdB).toMatch(/^[0-9a-f]{32}$/)
    expect(webIdA).not.toBe('11111111111111111111111111111111')
    expect(webIdA).not.toBe(webIdB)
  })

  it('forceRotateWebId immediately generates a new webId and resets the 50-request window', () => {
    const initialWebId = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    const baseCookie = `a1=force-a1; webId=${initialWebId}`

    for (let i = 0; i < 45; i += 1) {
      applyRotatedWebId(baseCookie)
    }
    const forced = readWebId(forceRotateWebId(baseCookie))
    expect(forced).toMatch(/^[0-9a-f]{32}$/)
    expect(forced).not.toBe(initialWebId)

    // Next 50 requests should keep the forced webId before rotating again on request 51
    for (let i = 0; i < 50; i += 1) {
      expect(readWebId(applyRotatedWebId(baseCookie))).toBe(forced)
    }
    const after50 = readWebId(applyRotatedWebId(baseCookie))
    expect(after50).toMatch(/^[0-9a-f]{32}$/)
    expect(after50).not.toBe(forced)
  })
})
