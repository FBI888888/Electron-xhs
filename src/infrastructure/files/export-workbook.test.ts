import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { DEFAULT_SETTINGS } from '@domain/migration'
import { projectCollectionAoa } from '@domain/export-projection'
import type { CollectionTaskState } from '@shared/models'

const state: CollectionTaskState = {
  id: 'task-1',
  status: 'completed',
  total: 1,
  completed: 1,
  succeeded: 1,
  failed: 0,
  targets: [
    {
      id: 'target-1',
      userId: 'abc123',
      pgyUrl: 'https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/abc123',
      xhsUrl: 'https://www.xiaohongshu.com/user/profile/abc123',
      nickname: '测试达人',
      healthLevel: 4,
      status: 'completed',
      statusText: '已完成',
      collectedAt: '2026-07-19T12:00:00.000Z',
      errors: [],
      snapshot: {
        schemaVersion: 1,
        userId: 'abc123',
        capturedAt: '2026-07-19T12:00:00.000Z',
        accountId: 'account-1',
        data: {
          name: '测试达人',
          fansCount: 12345
        }
      }
    }
  ]
}

describe('collection workbook write-back', () => {
  it('writes a workbook that reads back headers and collected nickname', () => {
    const aoa = projectCollectionAoa(state, {
      ...DEFAULT_SETTINGS,
      performanceFields: ['daily.all.30d']
    })
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(aoa), '采集数据')
    const directory = mkdtempSync(join(tmpdir(), 'xhs-export-'))
    const filePath = join(directory, 'collected_data.xlsx')
    try {
      XLSX.writeFile(workbook, filePath)
      const read = XLSX.readFile(filePath)
      const sheet = read.Sheets['采集数据']
      expect(sheet).toBeDefined()
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet!)
      expect(rows).toHaveLength(1)
      expect(rows[0]?.['昵称']).toBe('测试达人')
      expect(rows[0]?.['达人 ID']).toBe('abc123')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
