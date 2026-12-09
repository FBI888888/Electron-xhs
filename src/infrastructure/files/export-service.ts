import { dialog } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { Worker } from 'node:worker_threads'
import * as XLSX from 'xlsx'
import type {
  BloggerListItem,
  CollectionSettings,
  CollectionTaskState,
  InviteItem,
  LinkConversionItem
} from '@shared/models'
import { formatLocalDate, formatLocalTimestamp } from '@shared/date'
import { projectCollectionAoa } from '@domain/export-projection'
import { err, ok, type Result } from '@shared/result'

const nodeRequire = createRequire(import.meta.url)

const buildWorkbookBufferInMain = (aoa: unknown[][], sheetName: string): Buffer => {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(aoa)
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName)
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

const buildWorkbookBufferAsync = (aoa: unknown[][], sheetName: string): Promise<Buffer> => {
  if (aoa.length <= 150) {
    return Promise.resolve(buildWorkbookBufferInMain(aoa, sheetName))
  }
  let xlsxPath = ''
  try {
    xlsxPath = nodeRequire.resolve('xlsx')
  } catch {
    return Promise.resolve(buildWorkbookBufferInMain(aoa, sheetName))
  }
  return new Promise((resolve) => {
    const workerScript = `
      const { parentPort, workerData } = require('node:worker_threads');
      const XLSX = require(workerData.xlsxPath);
      const workbook = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet(workerData.aoa);
      XLSX.utils.book_append_sheet(workbook, sheet, workerData.sheetName);
      const buf = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      parentPort.postMessage(buf);
    `
    let settled = false
    const fallback = (): void => {
      if (settled) return
      settled = true
      resolve(buildWorkbookBufferInMain(aoa, sheetName))
    }
    try {
      const worker = new Worker(workerScript, {
        eval: true,
        workerData: { xlsxPath, aoa, sheetName }
      })
      worker.once('message', (payload: Uint8Array) => {
        if (settled) return
        settled = true
        void worker.terminate()
        resolve(Buffer.from(payload))
      })
      worker.once('error', () => {
        void worker.terminate()
        fallback()
      })
      worker.once('exit', (code) => {
        if (code !== 0) fallback()
      })
    } catch {
      fallback()
    }
  })
}

const saveAoa = async (
  title: string,
  defaultPath: string,
  aoa: unknown[][],
  sheetName: string,
  destination?: string
): Promise<Result<string | null>> => {
  if (aoa.length <= 1) return err('INVALID_INPUT', '没有可导出的数据')
  let filePath = destination
  if (!filePath) {
    const selection = await dialog.showSaveDialog({
      title,
      defaultPath,
      filters: [{ name: 'Excel', extensions: ['xlsx'] }]
    })
    filePath = selection.filePath
  }
  if (!filePath) return ok(null)
  if (extname(filePath).toLowerCase() !== '.xlsx') filePath += '.xlsx'

  try {
    await mkdir(dirname(filePath), { recursive: true })
    const buffer = await buildWorkbookBufferAsync(aoa, sheetName)
    await writeFile(filePath, buffer)
    return ok(filePath)
  } catch (error) {
    return err('INTERNAL', error instanceof Error ? error.message : '导出失败')
  }
}

const saveWorkbook = async (
  title: string,
  defaultPath: string,
  rows: Record<string, unknown>[],
  sheetName: string,
  destination?: string,
  header?: string[]
): Promise<Result<string | null>> => {
  if (rows.length === 0) return err('INVALID_INPUT', '没有可导出的数据')
  const keys = header ?? Object.keys(rows[0] ?? {})
  return saveAoa(
    title,
    defaultPath,
    [keys, ...rows.map((row) => keys.map((key) => row[key] ?? ''))],
    sheetName,
    destination
  )
}

const collectionDestination = (
  settings: CollectionSettings,
  avoidOverwrite = false
): string | undefined => {
  const directory = settings.output.directory.trim()
  if (!directory) return undefined
  let target =
    extname(directory).toLowerCase() === '.xlsx'
      ? directory
      : join(directory, settings.output.filename || 'collected_data.xlsx')
  if (extname(target).toLowerCase() !== '.xlsx') target += '.xlsx'
  if (avoidOverwrite && existsSync(target)) {
    const suffix = formatLocalTimestamp()
    const base = target.slice(0, -'.xlsx'.length)
    target = `${base}_${suffix}.xlsx`
  }
  return target
}

const listValue = (value: unknown): string =>
  Array.isArray(value) ? value.map(String).filter(Boolean).join('、') : ''

const extractContentTagsValue = (raw: Record<string, unknown>): string => {
  const tags: string[] = []
  if (Array.isArray(raw.contentTags)) {
    for (const item of raw.contentTags) {
      if (item && typeof item === 'object') {
        const entry = item as { taxonomy1Tag?: unknown; taxonomy2Tags?: unknown }
        if (typeof entry.taxonomy1Tag === 'string' && entry.taxonomy1Tag.trim()) {
          tags.push(entry.taxonomy1Tag.trim())
        }
        if (Array.isArray(entry.taxonomy2Tags)) {
          for (const sub of entry.taxonomy2Tags) {
            if (typeof sub === 'string' && sub.trim()) tags.push(sub.trim())
          }
        }
      } else if (typeof item === 'string' && item.trim()) {
        tags.push(item.trim())
      }
    }
  }
  const unique = [...new Set(tags)]
  return unique.length > 0 ? unique.join('、') : listValue(raw.featureTags)
}

const computeBloggerRate = (raw: Record<string, unknown>): string => {
  const direct = raw.interactionRate ?? raw.interactRate ?? raw.engagementRate
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
    const str = String(direct).trim()
    return str.endsWith('%') ? str : `${str}%`
  }
  const coopRead = Number(raw.readMidCoop30)
  const coopInter = Number(raw.interMidCoop30)
  if (Number.isFinite(coopRead) && coopRead > 0 && Number.isFinite(coopInter) && coopInter >= 0) {
    return `${((coopInter / coopRead) * 100).toFixed(1)}%`
  }
  const read = Number(raw.clickMidNum)
  const inter = Number(raw.mEngagementNum ?? raw.mengagementNum ?? raw.interMidNum)
  if (Number.isFinite(read) && read > 0 && Number.isFinite(inter) && inter >= 0) {
    return `${((inter / read) * 100).toFixed(1)}%`
  }
  return ''
}

const linkStatusLabel: Record<LinkConversionItem['status'], string> = {
  pending: '未转换',
  running: '转换中',
  success: '成功',
  unrecognized: '未识别',
  failed: '失败'
}

const inviteStatusLabel: Record<InviteItem['status'], string> = {
  pending: '未邀约',
  running: '邀约中',
  success: '邀约成功',
  failed: '邀约失败'
}

export class ExportService {
  exportCollection(
    state: CollectionTaskState,
    settings: CollectionSettings,
    includeIncomplete = false,
    avoidOverwrite = false
  ): Promise<Result<string | null>> {
    return saveAoa(
      '导出采集快照',
      settings.output.filename || 'collected_data.xlsx',
      projectCollectionAoa(state, settings, includeIncomplete),
      '采集数据',
      collectionDestination(settings, avoidOverwrite)
    )
  }

  exportLinks(items: LinkConversionItem[]): Promise<Result<string | null>> {
    return saveWorkbook(
      '导出链接转换数据',
      'link_convert.xlsx',
      items.map((item) => ({ 状态: linkStatusLabel[item.status], 短链接: item.shortUrl, 长链接: item.longUrl, 信息: item.message ?? '' })),
      '链接转换',
      undefined,
      ['状态', '短链接', '长链接', '信息']
    )
  }

  exportBloggers(items: BloggerListItem[]): Promise<Result<string | null>> {
    return saveWorkbook(
      '导出达人列表',
      `达人列表_${formatLocalDate()}.xlsx`,
      items.map((item) => ({
        蒲公英主页: `https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/${item.userId}`,
        小红书主页: `https://www.xiaohongshu.com/user/profile/${item.userId}`,
        达人昵称: item.name,
        归属地: item.location ?? '',
        个人标签: listValue(item.raw.personalTags),
        内容标签: extractContentTagsValue(item.raw),
        特色标签: listValue(item.raw.featureTags),
        性别: item.raw.gender ?? '',
        粉丝数: item.fansCount ?? 0,
        '粉丝数-万': item.fansCount ? (item.fansCount / 10000).toFixed(2) : 0,
        '阅读中位数(合作)': item.raw.readMidCoop30 ?? 0,
        '互动中位数(合作)': item.raw.interMidCoop30 ?? 0,
        互动率: computeBloggerRate(item.raw),
        外溢进店中位数: item.raw.mCpuvNum30d ?? item.raw.mcpuvNum30d ?? 0,
        图文报价: item.picturePrice ?? 0,
        视频报价: item.videoPrice ?? 0
      })),
      '达人列表',
      undefined,
      [
        '蒲公英主页',
        '小红书主页',
        '达人昵称',
        '归属地',
        '个人标签',
        '内容标签',
        '特色标签',
        '性别',
        '粉丝数',
        '粉丝数-万',
        '阅读中位数(合作)',
        '互动中位数(合作)',
        '互动率',
        '外溢进店中位数',
        '图文报价',
        '视频报价'
      ]
    )
  }

  exportInvites(items: InviteItem[]): Promise<Result<string | null>> {
    return saveWorkbook(
      '导出邀约结果',
      `达人邀约数据_${formatLocalDate()}.xlsx`,
      items.map((item) => ({
        邀约状态: inviteStatusLabel[item.status],
        账号昵称: item.accountNickname ?? '',
        主页url: item.profileUrl,
        合作类型: item.cooperationType,
        产品名称: item.productName,
        合作内容: item.content,
        联系方式: item.contact,
        邀约时间: item.invitedAt ?? '',
        结果信息: item.message ?? ''
      })),
      '邀约数据',
      undefined,
      ['邀约状态', '账号昵称', '主页url', '合作类型', '产品名称', '合作内容', '联系方式', '邀约时间', '结果信息']
    )
  }

  exportInviteTemplate(): Promise<Result<string | null>> {
    return saveWorkbook(
      '导出邀约模板',
      `达人邀约模板_${formatLocalDate()}.xlsx`,
      [
        {
          账号昵称: '示例昵称',
          主页url: 'https://www.xiaohongshu.com/user/profile/xxxxxxxxxxxxxxxxxxxxxxxx',
          合作类型: '图文/视频',
          产品名称: '示例产品',
          合作内容: '示例合作内容：这里填写邀约文案',
          联系方式: '示例联系方式：微信/手机号'
        }
      ],
      '模板',
      undefined,
      ['账号昵称', '主页url', '合作类型', '产品名称', '合作内容', '联系方式']
    )
  }
}