import { createRequire } from 'node:module'
import { join } from 'node:path'
import { getPerformancePlan } from '@domain/performance-fields'
import type { CollectionSubtaskError } from '@shared/models'

interface LegacyResult {
  success: boolean
  message?: string
  data?: Record<string, unknown> | null
}

interface LegacyBloggerApi {
  getBloggerInfo(userId: string, cookies: string): Promise<LegacyResult>
  getDataSummary(userId: string, cookies: string): Promise<LegacyResult>
  getFansSummary(userId: string, cookies: string): Promise<LegacyResult>
  getFansProfile(userId: string, cookies: string): Promise<LegacyResult>
  getRecentBrands(userId: string, cookies: string): Promise<LegacyResult>
  getCoreDataCpuv(userId: string, cookies: string): Promise<LegacyResult>
  getNotesRate(userId: string, cookies: string): Promise<LegacyResult>
  getFansHistory(userId: string, cookies: string): Promise<LegacyResult>
}

interface LegacyPerformanceOptions {
  includeBaseSummary?: boolean
  concurrency?: number
  spacingMs?: number
}

interface LegacyPerformanceApi {
  getPerformanceData(
    userId: string,
    fields: string[],
    cookies: string,
    options?: LegacyPerformanceOptions
  ): Promise<LegacyResult>
}

const require = createRequire(import.meta.url)
const loadLegacyModule = <T>(fileName: string): T => {
  for (const candidate of [
    `../../main/${fileName}`,
    `../../../main/${fileName}`,
    join(process.cwd(), 'main', fileName)
  ]) {
    try {
      return require(candidate) as T
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== 'MODULE_NOT_FOUND') throw error
    }
  }
  return require(`../../main/${fileName}`) as T
}
const bloggerApi = loadLegacyModule<LegacyBloggerApi>('api.js')
const performanceApi = loadLegacyModule<LegacyPerformanceApi>('performanceApi.js')

const classifyError = (source: string, message = '采集失败'): CollectionSubtaskError => {
  const normalized = message.toLowerCase()
  if (
    normalized.includes('300013') ||
    normalized.includes('429') ||
    normalized.includes('461') ||
    normalized.includes('频') ||
    normalized.includes('安全限制') ||
    normalized.includes('异常访问') ||
    normalized.includes('已被限制')
  ) {
    return { source, code: 'RATE_LIMITED', message, retryable: true }
  }
  if (
    normalized.includes('401') ||
    normalized.includes('403') ||
    normalized.includes('-100') ||
    normalized.includes('登录') ||
    normalized.includes('cookie')
  ) {
    return { source, code: 'AUTH_EXPIRED', message, retryable: false }
  }
  if (normalized.includes('406') || normalized.includes('不可用')) {
    return { source, code: 'UNAVAILABLE', message, retryable: false }
  }
  if (
    normalized.includes('http错误: 0') ||
    normalized.includes('超时') ||
    normalized.includes('网络') ||
    normalized.includes('请求失败')
  ) {
    return { source, code: 'NETWORK', message, retryable: true }
  }
  return { source, code: 'INVALID_RESPONSE', message, retryable: false }
}

export interface CollectedProfile {
  data: Record<string, unknown>
  errors: CollectionSubtaskError[]
}

const isEmptyOrZero = (value: unknown): boolean => {
  if (value === undefined || value === null) return true
  if (typeof value === 'number') return !Number.isFinite(value) || value === 0
  const text = String(value).trim()
  if (!text || text === '-' || text === '--') return true
  const stripped = text.endsWith('%') ? text.slice(0, -1).trim() : text
  const num = Number(stripped)
  return Number.isFinite(num) && num === 0
}

const isBlank = (value: unknown): boolean => {
  if (value === undefined || value === null) return true
  const text = String(value).trim()
  return !text || text === '-' || text === '--'
}

const firstNonEmpty = (...values: unknown[]): unknown =>
  values.find((value) => !isBlank(value))

const firstMeaningful = (...values: unknown[]): unknown =>
  values.find((value) => !isEmptyOrZero(value))

const computeRatePercent = (engage: unknown, read: unknown): string => {
  const r = Number(read)
  const e = Number(engage)
  if (!Number.isFinite(r) || r <= 0 || !Number.isFinite(e) || e < 0) return ''
  return `${((e / r) * 100).toFixed(1)}%`
}

/**
 * 跨接口字段回填与兜底：
 * 1. 修复 /blogger/{id} 长期恒返回 0/null 的字段（涨粉、回复率、合作曝光、CPUV、图文/视频阅读互动中位数等）
 * 2. 在基础 notes-rate、数据表现 performance、数据概览 data_summary 之间双向兜底互动率等核心指标
 */
export const enrichCollectedData = (data: Record<string, unknown>): Record<string, unknown> => {
  const daily30Prefix = '数据表现-日常笔记-图文+视频-近30天-全流量-'
  const daily90Prefix = '数据表现-日常笔记-图文+视频-近90天-全流量-'
  const coop30Prefix = '数据表现-合作笔记-图文+视频-近30天-全流量-'
  const coop90Prefix = '数据表现-合作笔记-图文+视频-近90天-全流量-'

  // 日常阅读/互动中位数若概览缺失，用 /blogger/{id} 或数据表现兜底
  if (isEmptyOrZero(data.daily_mValidRawReadFeedNum)) {
    const read = firstMeaningful(data._bloggerClickMidNum, data[`${daily30Prefix}阅读中位数`])
    if (read !== undefined) data.daily_mValidRawReadFeedNum = read
  }
  if (isEmptyOrZero(data.daily_mEngagementNum)) {
    const engage = firstMeaningful(data._bloggerInterMidNum, data[`${daily30Prefix}互动中位数`])
    if (engage !== undefined) data.daily_mEngagementNum = engage
  }

  // 近30天涨粉数 / 涨粉率 / 粉丝量变化幅度
  if (isEmptyOrZero(data['近30天涨粉数'])) {
    const inc = firstMeaningful(data['粉丝指标-粉丝增量'], data['近30日粉丝增量'])
    if (inc !== undefined) data['近30天涨粉数'] = inc
  }
  if (isBlank(data.fans30GrowthRate)) {
    const rate = firstNonEmpty(data['粉丝指标-粉丝量变化幅度'], data['近30日粉丝增量幅度'])
    if (rate !== undefined) data.fans30GrowthRate = rate
  }
  if (isEmptyOrZero(data['近30天涨粉率'])) {
    const rate = firstMeaningful(
      data.fans30GrowthRate,
      data['粉丝指标-粉丝量变化幅度'],
      data['近30日粉丝增量幅度']
    )
    if (rate !== undefined) data['近30天涨粉率'] = rate
  }

  // 48小时邀约回复率
  if (isEmptyOrZero(data['48小时邀约回复率'])) {
    const reply = firstMeaningful(data.responseRate)
    if (reply !== undefined) data['48小时邀约回复率'] = reply
  }

  // 近30天合作曝光中位数 & 近30天预估CPUV
  if (isEmptyOrZero(data['近30天合作曝光中位数'])) {
    const imp = firstMeaningful(data.coop_mAccumImpNum, data[`${coop30Prefix}曝光中位数`])
    if (imp !== undefined) data['近30天合作曝光中位数'] = imp
  }
  if (isEmptyOrZero(data['近30天预估CPUV'])) {
    const cpuv = firstMeaningful(
      data['笔记数据-合作笔记-图文+视频-近30天-全流量-外溢进店单价'],
      data[`${coop30Prefix}预估外溢进店单价`],
      data.estimateVideoCpuv,
      data.estimatePictureCpuv
    )
    if (cpuv !== undefined) data['近30天预估CPUV'] = cpuv
  }

  // 图文/视频 阅读中位数 & 互动中位数（/blogger/{id} 常返回 0，用数据表现图文/视频维度回填）
  if (isEmptyOrZero(data['图文阅读中位数'])) {
    const val = firstMeaningful(
      data['数据表现-日常笔记-图文-近30天-全流量-阅读中位数'],
      data['数据表现-合作笔记-图文-近30天-全流量-阅读中位数'],
      data['数据表现-日常笔记-图文-近90天-全流量-阅读中位数'],
      data['数据表现-合作笔记-图文-近90天-全流量-阅读中位数']
    )
    if (val !== undefined) data['图文阅读中位数'] = val
  }
  if (isEmptyOrZero(data['图文互动中位数'])) {
    const val = firstMeaningful(
      data['数据表现-日常笔记-图文-近30天-全流量-互动中位数'],
      data['数据表现-合作笔记-图文-近30天-全流量-互动中位数'],
      data['数据表现-日常笔记-图文-近90天-全流量-互动中位数'],
      data['数据表现-合作笔记-图文-近90天-全流量-互动中位数']
    )
    if (val !== undefined) data['图文互动中位数'] = val
  }
  if (isEmptyOrZero(data['视频阅读中位数'])) {
    const val = firstMeaningful(
      data['数据表现-日常笔记-视频-近30天-全流量-阅读中位数'],
      data['数据表现-合作笔记-视频-近30天-全流量-阅读中位数'],
      data['数据表现-日常笔记-视频-近90天-全流量-阅读中位数'],
      data['数据表现-合作笔记-视频-近90天-全流量-阅读中位数']
    )
    if (val !== undefined) data['视频阅读中位数'] = val
  }
  if (isEmptyOrZero(data['视频互动中位数'])) {
    const val = firstMeaningful(
      data['数据表现-日常笔记-视频-近30天-全流量-互动中位数'],
      data['数据表现-合作笔记-视频-近30天-全流量-互动中位数'],
      data['数据表现-日常笔记-视频-近90天-全流量-互动中位数'],
      data['数据表现-合作笔记-视频-近90天-全流量-互动中位数']
    )
    if (val !== undefined) data['视频互动中位数'] = val
  }

  // 互动率双向回填（基础列 <-> 数据表现列 <-> 互动/阅读兜底计算）
  const syncRatePair = (baseKey: string, perfKey: string, engageVal?: unknown, readVal?: unknown) => {
    if (isBlank(data[baseKey]) && !isBlank(data[perfKey])) {
      data[baseKey] = data[perfKey]
    } else if (isBlank(data[perfKey]) && !isBlank(data[baseKey])) {
      data[perfKey] = data[baseKey]
    }
    if (isBlank(data[baseKey])) {
      const computed = computeRatePercent(engageVal, readVal)
      if (computed) {
        data[baseKey] = computed
        if (isBlank(data[perfKey])) data[perfKey] = computed
      }
    }
  }

  syncRatePair('互动率', `${daily30Prefix}互动率`, data.daily_mEngagementNum, data.daily_mValidRawReadFeedNum)
  syncRatePair('近90天互动率', `${daily90Prefix}互动率`)
  syncRatePair('合作笔记近30天互动率', `${coop30Prefix}互动率`, data.coop_mEngagementNum, data.coop_mValidRawReadFeedNum)
  syncRatePair('合作笔记近90天互动率', `${coop90Prefix}互动率`)

  delete data._bloggerClickMidNum
  delete data._bloggerInterMidNum
  return data
}

export class LegacyCollectorAdapter {
  async collect(
    userId: string,
    cookies: string,
    performanceFieldIds: string[]
  ): Promise<CollectedProfile> {
    const base = await bloggerApi.getBloggerInfo(userId, cookies)
    if (!base.success || !base.data) {
      throw classifyError('blogger', base.message || '基础信息采集失败')
    }

    const labels = getPerformancePlan(performanceFieldIds).map((field) => field.label)
    // 将基础 notes_rate (4组) + CPUV core_data (2组) 与数据表现合并去重，单博主减少 6~12 次重复/空请求
    const tasks: Array<[string, Promise<LegacyResult>]> = [
      ['summary', bloggerApi.getDataSummary(userId, cookies)],
      ['performance', performanceApi.getPerformanceData(userId, labels, cookies, { includeBaseSummary: true })],
      ['fans-summary', bloggerApi.getFansSummary(userId, cookies)],
      ['fans-profile', bloggerApi.getFansProfile(userId, cookies)],
      ['brands', bloggerApi.getRecentBrands(userId, cookies)],
      ['fans-history', bloggerApi.getFansHistory(userId, cookies)]
    ]

    const settled = await Promise.allSettled(tasks.map(([, task]) => task))
    const data: Record<string, unknown> = { ...base.data }
    const errors: CollectionSubtaskError[] = []

    settled.forEach((entry, index) => {
      const source = tasks[index]?.[0] ?? 'unknown'
      if (entry.status === 'rejected') {
        errors.push(classifyError(source, entry.reason instanceof Error ? entry.reason.message : String(entry.reason)))
        return
      }
      // 保留部分成功的子任务数据（避免 24 组数据表现中单个失败导致全部已采集字段被丢弃）
      if (entry.value.data) Object.assign(data, entry.value.data)
      if (!entry.value.success) {
        errors.push(classifyError(source, entry.value.message))
      }
    })

    enrichCollectedData(data)

    return { data, errors }
  }
}