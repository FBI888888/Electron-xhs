import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { buildSignedReplayHeaders, buildXsCommon, signPgyRequest } from './pgy-sign'

const require = createRequire(import.meta.url)
const legacyApi = require('../../../main/api.js') as {
  getSignHeaders: (url: string, body: string, cookies: string) => {
    'X-S-Common': string
    'X-S': string
    'X-T': string
  }
}

describe('pgy-sign', () => {
  it('matches live browser X-s signatures for blogger/v2 page 1 and page 2', () => {
    const url = 'https://pgy.xiaohongshu.com/api/solar/cooperator/blogger/v2'
    const page1Body =
      '{"searchType":1,"column":"comprehensiverank","sort":"desc","pageNum":1,"pageSize":20,"brandUserId":"60a3b06d0000000001009c45","trackId":"kolMatch_dd73911eee0e4b2d8f81d909e56dbd2a","marketTarget":null,"audienceGroup":[],"personalTags":[],"gender":null,"location":null,"signed":-1,"featureTags":[],"fansAge":0,"fansGender":0,"fansLocation":null,"fansMaritalStatus":-1,"fansConsumptionLevel":-1,"fansChildAgeInfo":[],"fansDevicePrice":[],"fansDeviceBrand":[],"accumCommonImpMedinNum30d":[],"readMidNor30":[],"interMidNor30":[],"thousandLikePercent30":[],"noteType":0,"progressOrderCnt":[],"tradeType":"不限","tradeReportBrandIdSet":[],"excludedTradeReportBrandId":false,"estimateCpuv30d":[],"inStar":0,"firstIndustry":"","secondIndustry":"","newHighQuality":0,"filterIntention":false,"flagList":[{"flagType":"HAS_BRAND_COOP_BUYER_AUTH","flagValue":"0"},{"flagType":"IS_HIGH_QUALITY","flagValue":"0"}],"activityCodes":[],"excludeLowActive":false,"fansNumUp":0,"excludedTradeReportBrand":false,"excludedTradeInviteReportBrand":false,"filterList":[],"contentSceneLabel":[]}'
    const page2Body =
      '{"searchType":1,"column":"comprehensiverank","sort":"desc","pageNum":2,"pageSize":20,"brandUserId":"60a3b06d0000000001009c45","trackId":"kolMatch_2d1c45f9d50e4ec18771b48f8da5404b","marketTarget":null,"audienceGroup":[],"personalTags":[],"gender":null,"location":null,"signed":-1,"featureTags":[],"fansAge":0,"fansGender":0,"fansLocation":null,"fansMaritalStatus":-1,"fansConsumptionLevel":-1,"fansChildAgeInfo":[],"fansDevicePrice":[],"fansDeviceBrand":[],"accumCommonImpMedinNum30d":[],"readMidNor30":[],"interMidNor30":[],"thousandLikePercent30":[],"noteType":0,"progressOrderCnt":[],"tradeType":"不限","tradeReportBrandIdSet":[],"excludedTradeReportBrandId":false,"estimateCpuv30d":[],"inStar":0,"firstIndustry":"","secondIndustry":"","newHighQuality":0,"filterIntention":false,"flagList":[{"flagType":"HAS_BRAND_COOP_BUYER_AUTH","flagValue":"0"},{"flagType":"IS_HIGH_QUALITY","flagValue":"0"}],"activityCodes":[],"excludeLowActive":false,"fansNumUp":0,"excludedTradeReportBrand":false,"excludedTradeInviteReportBrand":false,"filterList":[],"contentSceneLabel":[]}'

    expect(signPgyRequest(url, page1Body, 1796310520057)).toEqual({
      'X-s': 'Ojw6Zgvp1iOBsBF+sjMWZ6ZB1gUUOlvKOi1l0YsK1ls3',
      'X-t': '1796310520057'
    })
    expect(signPgyRequest(url, page2Body, 1796310539745)).toEqual({
      'X-s': 'Z2TpZB460gAislUBZYOks6TlZYs+Zg9LZj5lsBMGsjT3',
      'X-t': '1796310539745'
    })
  })

  it('matches legacy X-S-Common generation for a given a1 cookie', () => {
    const a1 = '1970abcd1234567890efgh'
    const legacy = legacyApi.getSignHeaders(
      'https://pgy.xiaohongshu.com/api/solar/invite/initiate_invite',
      '{"kolId":"123"}',
      `foo=1; a1=${a1}; bar=2`
    )
    expect(buildXsCommon(a1)).toBe(legacy['X-S-Common'])
  })

  it('re-signs headers cleanly without case-duplicate keys and keeps browser X-S-Common when a1 is unchanged', () => {
    const url = 'https://pgy.xiaohongshu.com/api/solar/cooperator/blogger/v2'
    const body = JSON.stringify({ pageNum: 2, pageSize: 20 })
    const headers = buildSignedReplayHeaders({
      url,
      body,
      timestamp: 1796310600000,
      traceId: '0123456789abcdef',
      capturedHeaders: {
        ':authority': 'pgy.xiaohongshu.com',
        Host: 'pgy.xiaohongshu.com',
        'Content-Length': '999',
        'Accept-Encoding': 'gzip, deflate, br',
        'x-s': 'stale-xs',
        'x-t': '1000000000000',
        'X-S-Common': 'captured-browser-xs-common',
        'x-b3-traceid': 'stale-trace',
        Cookie: 'a1=same-a1; webId=xyz',
        'Content-Type': 'application/json;charset=UTF-8'
      }
    })

    const lowerKeys = Object.keys(headers).map((key) => key.toLowerCase())
    expect(new Set(lowerKeys).size).toBe(lowerKeys.length)
    expect(headers[':authority']).toBeUndefined()
    expect(headers.Host).toBeUndefined()
    expect(headers['X-s']).toBe(signPgyRequest(url, body, 1796310600000)['X-s'])
    expect(headers['X-t']).toBe('1796310600000')
    expect(headers['X-S-Common']).toBe('captured-browser-xs-common')
    expect(headers['x-b3-traceid']).toBe('0123456789abcdef')
    expect(headers['accept-encoding']).toBe('identity')
    expect(headers['content-length']).toBe(String(Buffer.byteLength(body)))
    expect(headers.Cookie).toBe('a1=same-a1; webId=xyz')
  })

  it('replaces Cookie and rebuilds X-S-Common when cookieOverride switches account a1', () => {
    const url = 'https://pgy.xiaohongshu.com/api/solar/invite/initiate_invite'
    const body = JSON.stringify({ kolId: 'kol-1', productName: '测试商品' })
    const headers = buildSignedReplayHeaders({
      url,
      body,
      cookieOverride: 'a1=new-account-a1; webId=new-web',
      timestamp: 1796310700000,
      traceId: 'fedcba9876543210',
      capturedHeaders: {
        Cookie: 'a1=old-account-a1; webId=old-web',
        'X-s': 'stale-xs',
        'X-t': '1000000000000',
        'X-S-Common': 'old-xs-common'
      }
    })

    const cookieKeys = Object.keys(headers).filter((key) => key.toLowerCase() === 'cookie')
    expect(cookieKeys).toEqual(['Cookie'])
    expect(headers.Cookie).toBe('a1=new-account-a1; webId=new-web')
    expect(headers['X-S-Common']).toBe(buildXsCommon('new-account-a1'))
    expect(headers['X-s']).toBe(signPgyRequest(url, body, 1796310700000)['X-s'])
    expect(headers['X-t']).toBe('1796310700000')
  })
})
