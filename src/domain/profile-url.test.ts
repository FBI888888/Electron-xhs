import { describe, expect, it } from 'vitest'
import {
  extractBaseProfileUrl,
  extractProfileUserId,
  extractShortLinks,
  parseProfileUrl,
  parseProfileUrls
} from './profile-url'

describe('profile url', () => {
  it('normalizes pgy and xhs urls including mobile and bare hosts', () => {
    const pgy = parseProfileUrl('https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/abcdef123456')
    const xhs = parseProfileUrl('https://www.xiaohongshu.com/user/profile/abcdef123456')
    const mobile = parseProfileUrl('https://m.xiaohongshu.com/user/profile/abcdef123456')
    const bare = parseProfileUrl('https://xiaohongshu.com/user/profile/abcdef123456')
    expect(pgy).toEqual(xhs)
    expect(mobile).toEqual(xhs)
    expect(bare).toEqual(xhs)
    expect(pgy?.userId).toBe('abcdef123456')
  })

  it('deduplicates profile urls', () => {
    const result = parseProfileUrls(`
      https://www.xiaohongshu.com/user/profile/abcdef123456
      https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/abcdef123456
    `)
    expect(result).toHaveLength(1)
  })

  it('extracts profile ids and normalizes base profile URLs across hosts', () => {
    expect(
      extractProfileUserId('https://www.xiaohongshu.com/user/profile/abcdef123456abcdef123456')
    ).toBe('abcdef123456abcdef123456')
    expect(
      extractProfileUserId(
        'https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/abcdef123456abcdef123456'
      )
    ).toBe('abcdef123456abcdef123456')
    expect(
      extractBaseProfileUrl('https://m.xiaohongshu.com/user/profile/abcdef123456abcdef123456?xsec_token=abc')
    ).toBe('https://www.xiaohongshu.com/user/profile/abcdef123456abcdef123456')
  })

  it('extracts all xhslink short link variants from share copy', () => {
    const links = extractShortLinks(
      '查看达人 https://xhslink.com/m/AbC123\n重复 https://xhslink.com/m/AbC123\n分享 http://xhslink.com/a/Xy_9-0\n直接 https://xhslink.com/o/12345\n短码 http://xhslink.com/DirectCode99'
    )
    expect(links).toEqual([
      'https://xhslink.com/m/AbC123',
      'http://xhslink.com/a/Xy_9-0',
      'https://xhslink.com/o/12345',
      'http://xhslink.com/DirectCode99'
    ])
  })
})