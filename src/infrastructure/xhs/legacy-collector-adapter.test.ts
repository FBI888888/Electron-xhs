import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { enrichCollectedData } from './legacy-collector-adapter'

const require = createRequire(import.meta.url)
const api = require('../../../main/api.js') as {
  formatPercentValue: (v: unknown) => string
  formatRatioPercent: (v: unknown, digits?: number) => string
  resolveInteractionRateFromNotesRate: (raw: Record<string, unknown>) => string
}

describe('PGY field formatting and enrichment', () => {
  it('formats percent and ratio helpers safely and idempotently', () => {
    expect(api.formatPercentValue('9.3')).toBe('9.3%')
    expect(api.formatPercentValue('9.3%')).toBe('9.3%')
    expect(api.formatPercentValue(0)).toBe('0%')
    expect(api.formatPercentValue(null)).toBe('')
    expect(api.formatPercentValue('--')).toBe('')
    expect(api.formatRatioPercent(0.985)).toBe('98.5%')
    expect(api.formatRatioPercent(0)).toBe('0.0%')
    expect(api.formatRatioPercent('')).toBe('')
  })

  it('resolves interactionRate directly or falls back to engage/read calculation', () => {
    expect(api.resolveInteractionRateFromNotesRate({ interactionRate: '9.3' })).toBe('9.3%')
    expect(api.resolveInteractionRateFromNotesRate({ interactRate: '6.2%' })).toBe('6.2%')
    expect(
      api.resolveInteractionRateFromNotesRate({
        interactionRate: null,
        readMedian: 10000,
        mEngagementNum: 750
      })
    ).toBe('7.5%')
    expect(api.resolveInteractionRateFromNotesRate({ interactionRate: '', readMedian: 0 })).toBe('')
  })

  it('backfills zeroed /blogger/{id} fields and bidirectionally syncs interaction rates', () => {
    const merged: Record<string, unknown> = {
      近30天涨粉数: 0,
      近30天涨粉率: '',
      '48小时邀约回复率': '0%',
      近30天合作曝光中位数: 0,
      '近30天预估CPUV': 0,
      图文阅读中位数: 0,
      图文互动中位数: 0,
      视频阅读中位数: 0,
      视频互动中位数: 0,
      _bloggerClickMidNum: 8834,
      _bloggerInterMidNum: 745,
      responseRate: '99.3%',
      fans30GrowthRate: '3.5%',
      coop_mAccumImpNum: 165860,
      coop_mValidRawReadFeedNum: 15426,
      coop_mEngagementNum: 661,
      '粉丝指标-粉丝增量': 388,
      '笔记数据-合作笔记-图文+视频-近30天-全流量-外溢进店单价': '22.76',
      '数据表现-日常笔记-图文-近30天-全流量-阅读中位数': 9699,
      '数据表现-日常笔记-图文-近30天-全流量-互动中位数': 706,
      '数据表现-日常笔记-视频-近30天-全流量-阅读中位数': 7931,
      '数据表现-日常笔记-视频-近30天-全流量-互动中位数': 763,
      '数据表现-日常笔记-图文+视频-近30天-全流量-互动率': '9.3%'
    }

    enrichCollectedData(merged)

    expect(merged.daily_mValidRawReadFeedNum).toBe(8834)
    expect(merged.daily_mEngagementNum).toBe(745)
    expect(merged['近30天涨粉数']).toBe(388)
    expect(merged['近30天涨粉率']).toBe('3.5%')
    expect(merged['48小时邀约回复率']).toBe('99.3%')
    expect(merged['近30天合作曝光中位数']).toBe(165860)
    expect(merged['近30天预估CPUV']).toBe('22.76')
    expect(merged['图文阅读中位数']).toBe(9699)
    expect(merged['图文互动中位数']).toBe(706)
    expect(merged['视频阅读中位数']).toBe(7931)
    expect(merged['视频互动中位数']).toBe(763)
    expect(merged['互动率']).toBe('9.3%')
    expect(merged['合作笔记近30天互动率']).toBe('4.3%')
    expect(merged['数据表现-合作笔记-图文+视频-近30天-全流量-互动率']).toBe('4.3%')
    expect(merged._bloggerClickMidNum).toBeUndefined()
    expect(merged._bloggerInterMidNum).toBeUndefined()
  })
})
