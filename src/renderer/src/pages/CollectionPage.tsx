import { memo, useCallback, useMemo, useState } from 'react'
import {
  Copy,
  Download,
  FileInput,
  Pause,
  Play,
  RotateCcw,
  Search,
  Square,
  TextCursorInput,
  Trash2,
  X
} from 'lucide-react'
import type { CollectionTarget } from '@shared/models'
import { parseProfileUrl } from '@domain/profile-url'
import { Button } from '@renderer/components/Button'
import { Dialog } from '@renderer/components/Dialog'
import { EmptyState } from '@renderer/components/EmptyState'
import { PageHeader } from '@renderer/components/PageHeader'
import { StatusBadge } from '@renderer/components/StatusBadge'
import { TablePager } from '@renderer/components/TablePager'
import { useAppStore, useToastStore } from '@renderer/store/app-store'

type StatusFilter = 'all' | 'succeeded' | 'failed' | 'pending'

const asTarget = (url: { userId: string; pgyUrl: string; xhsUrl: string }): CollectionTarget => ({
  id: crypto.randomUUID(),
  ...url,
  nickname: '',
  status: 'pending',
  statusText: '待采集',
  errors: []
})

const hasTargetSnapshot = (target: CollectionTarget): boolean =>
  Boolean(target.hasSnapshot ?? target.snapshot)

const getFieldCount = (target: CollectionTarget): number =>
  target.snapshotFieldCount ?? Object.keys(target.snapshot?.data ?? {}).length

const formatCount = (value: number | undefined): string => {
  if (value === undefined) return '—'
  if (value >= 10000) return `${(value / 10000).toFixed(2)} 万`
  return value.toLocaleString()
}

const formatPrice = (value: number | undefined): string =>
  value !== undefined && value > 0 ? `¥${value.toLocaleString()}` : '—'

const TargetRow = memo(
  ({
    target,
    selected,
    canRemove,
    onSelect,
    onRemove
  }: {
    target: CollectionTarget
    selected: boolean
    canRemove: boolean
    onSelect: (id: string) => void
    onRemove: (id: string) => void
  }) => (
    <tr className={selected ? 'is-selected' : ''} onClick={() => onSelect(target.id)}>
      <td>
        <strong>{target.nickname || '待采集达人'}</strong>
        <small>{target.pgyUrl}</small>
      </td>
      <td><code>{target.userId}</code></td>
      <td>{target.healthLevel ?? '—'}</td>
      <td>
        <StatusBadge status={target.status} />
        <small>{target.statusText}</small>
      </td>
      <td>{target.collectedAt ? new Date(target.collectedAt).toLocaleString('zh-CN') : '—'}</td>
      {canRemove && (
        <td className="align-right">
          <div className="row-actions">
            <button
              type="button"
              title="移除"
              onClick={(event) => {
                event.stopPropagation()
                onRemove(target.id)
              }}
            >
              <X size={14} />
            </button>
          </div>
        </td>
      )}
    </tr>
  )
)

export const CollectionPage = () => {
  const task = useAppStore((state) => state.task)
  const settings = useAppStore((state) => state.settings)
  const draftTargets = useAppStore((state) => state.draftTargets)
  const setDraftTargets = useAppStore((state) => state.setDraftTargets)
  const accountCount = useAppStore((state) => state.accounts.filter((account) => account.status === 'active').length)
  const pushToast = useToastStore((state) => state.push)

  const [textOpen, setTextOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [includeIncomplete, setIncludeIncomplete] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const running = ['preparing', 'running', 'paused', 'stopping'].includes(task.status)
  const visibleTargets = task.status === 'idle' ? draftTargets : task.targets
  const selected = useMemo(
    () => visibleTargets.find((target) => target.id === selectedId) ?? null,
    [visibleTargets, selectedId]
  )
  const progress = task.total > 0 ? Math.round((task.completed / task.total) * 100) : 0
  const canStart = visibleTargets.length > 0 && !running
  const hasAnySnapshot = useMemo(
    () => visibleTargets.some((item) => hasTargetSnapshot(item)),
    [visibleTargets]
  )
  const retryTargets = useMemo(
    () => task.targets.filter((target) => ['failed', 'cancelled', 'pending'].includes(target.status)),
    [task.targets]
  )

  const filterCounts = useMemo(() => {
    let succeeded = 0
    let failed = 0
    let pending = 0
    for (const target of visibleTargets) {
      if (target.status === 'completed' || target.status === 'partial') succeeded += 1
      else if (target.status === 'failed' || target.status === 'cancelled') failed += 1
      else pending += 1
    }
    return { all: visibleTargets.length, succeeded, failed, pending }
  }, [visibleTargets])

  const filteredTargets = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return visibleTargets.filter((target) => {
      if (statusFilter === 'succeeded' && !['completed', 'partial'].includes(target.status)) return false
      if (statusFilter === 'failed' && !['failed', 'cancelled'].includes(target.status)) return false
      if (statusFilter === 'pending' && !['pending', 'running'].includes(target.status)) return false
      if (!query) return true
      return (
        target.userId.toLowerCase().includes(query) ||
        target.nickname.toLowerCase().includes(query) ||
        target.statusText.toLowerCase().includes(query)
      )
    })
  }, [visibleTargets, statusFilter, keyword])

  const pageCount = Math.max(1, Math.ceil(filteredTargets.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pagedTargets = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize
    return filteredTargets.slice(startIndex, startIndex + pageSize)
  }, [filteredTargets, currentPage, pageSize])

  const mergeUrls = async (lines: string[]) => {
    const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean)
    const baseTargets = task.status === 'idle' ? draftTargets : []
    const unique = new Map(baseTargets.map((target) => [target.userId, target]))
    let added = 0
    let duplicates = 0
    let invalid = 0

    for (const line of nonEmptyLines) {
      const parsed = parseProfileUrl(line)
      if (!parsed) {
        invalid += 1
        continue
      }
      if (unique.has(parsed.userId)) {
        duplicates += 1
        continue
      }
      unique.set(parsed.userId, asTarget(parsed))
      added += 1
    }

    if (added === 0 && duplicates === 0) {
      pushToast({ kind: 'warning', title: '未识别到达人主页', message: '请检查链接是否为蒲公英或小红书达人主页' })
      return
    }
    if (task.status !== 'idle' && !running) {
      await window.desktop.collection.clear()
      setSelectedId(null)
    }
    setDraftTargets([...unique.values()])
    setStatusFilter('all')
    setPage(1)
    const parts = [`新增 ${added} 条`, `共 ${unique.size} 条`]
    if (duplicates > 0) parts.push(`去重 ${duplicates} 条`)
    if (invalid > 0) parts.push(`未识别 ${invalid} 行`)
    pushToast({ kind: 'success', title: '导入完成', message: parts.join(' · ') })
  }

  const importFile = async () => {
    setBusyAction('import')
    const result = await window.desktop.collection.importTargets()
    setBusyAction(null)
    if (result.ok && result.data.length > 0) await mergeUrls(result.data)
    else if (!result.ok) pushToast({ kind: 'error', title: '导入失败', message: result.error.message })
  }

  const importFromText = async () => {
    await mergeUrls(importText.split(/\r?\n/))
    setImportText('')
    setTextOpen(false)
  }

  const startTargets = async (targets: CollectionTarget[]) => {
    if (accountCount === 0) {
      pushToast({ kind: 'warning', title: '没有可用账号', message: '请先在账号管理中验证至少一个账号' })
      return
    }
    setBusyAction('start')
    const result = await window.desktop.collection.start({
      targets: targets.map(({ userId, pgyUrl, xhsUrl }) => ({ userId, pgyUrl, xhsUrl })),
      settings
    })
    setBusyAction(null)
    if (!result.ok) pushToast({ kind: 'error', title: '无法开始', message: result.error.message })
  }

  const start = () => startTargets(task.status === 'idle' ? draftTargets : task.targets)

  const retryIncomplete = async () => {
    if (accountCount === 0) {
      pushToast({ kind: 'warning', title: '没有可用账号', message: '请先在账号管理中验证至少一个账号' })
      return
    }
    setBusyAction('retry')
    const result = await window.desktop.collection.retryIncomplete(settings)
    setBusyAction(null)
    if (!result.ok) pushToast({ kind: 'error', title: '无法重试', message: result.error.message })
  }

  const action = async (kind: 'pause' | 'resume' | 'stop') => {
    const result = await window.desktop.collection[kind]()
    if (!result.ok) pushToast({ kind: 'warning', title: '操作未执行', message: result.error.message })
  }

  const exportResults = async (): Promise<void> => {
    setBusyAction('export')
    const result = await window.desktop.collection.export(includeIncomplete)
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '导出失败', message: result.error.message })
      return
    }
    if (result.data) pushToast({ kind: 'success', title: '导出成功', message: result.data })
  }

  const clearList = async (): Promise<void> => {
    const result = await window.desktop.collection.clear()
    if (!result.ok) {
      pushToast({ kind: 'warning', title: '无法清空', message: result.error.message })
      return
    }
    setDraftTargets([])
    setSelectedId(null)
    setStatusFilter('all')
    setKeyword('')
    setPage(1)
    setClearOpen(false)
    pushToast({ kind: 'success', title: '已清空', message: '采集列表已清空' })
  }

  const removeDraftTarget = useCallback(
    (targetId: string) => {
      const next = useAppStore.getState().draftTargets.filter((item) => item.id !== targetId)
      setDraftTargets(next)
      setSelectedId((prev) => (prev === targetId ? null : prev))
    },
    [setDraftTargets]
  )

  const copyText = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value)
    pushToast({ kind: 'success', title: '已复制', message: `${label}已写入剪贴板` })
  }

  const summary = useMemo(
    () => ({ success: task.succeeded, failed: task.failed, pending: Math.max(0, task.total - task.completed) }),
    [task]
  )

  const canRemoveRows = task.status === 'idle' && !running

  return (
    <div className="page">
      <PageHeader
        title="采集任务"
        description="导入达人主页，创建可暂停、可停止并支持部分结果导出的快照任务。"
        actions={
          <>
            <Button icon={<FileInput size={16} />} loading={busyAction === 'import'} disabled={running} onClick={() => void importFile()}>文件导入</Button>
            <Button icon={<TextCursorInput size={16} />} disabled={running} onClick={() => setTextOpen(true)}>文本导入</Button>
            <Button variant="primary" icon={<Play size={16} />} loading={busyAction === 'start'} disabled={!canStart} onClick={() => void start()}>开始采集</Button>
            <Button icon={<Trash2 size={16} />} disabled={running || visibleTargets.length === 0} onClick={() => setClearOpen(true)}>清空列表</Button>
          </>
        }
      />
      <div className="page-content collection-layout">
        <section className="task-strip">
          <div><span>任务状态</span><StatusBadge status={task.status} /></div>
          <div className="task-strip__progress"><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong></div>
          <div className="task-strip__stats"><span>成功 {summary.success}</span><span>失败 {summary.failed}</span><span>待处理 {summary.pending}</span></div>
          <div className="task-strip__actions">
            {task.status === 'running' && <Button icon={<Pause size={15} />} onClick={() => void action('pause')}>暂停</Button>}
            {task.status === 'paused' && <Button icon={<RotateCcw size={15} />} onClick={() => void action('resume')}>继续</Button>}
            {running && <Button variant="danger" icon={<Square size={15} />} disabled={task.status === 'stopping'} onClick={() => void action('stop')}>{task.status === 'stopping' ? '停止中…' : '停止'}</Button>}
            {!running && retryTargets.length > 0 && <Button icon={<RotateCcw size={15} />} loading={busyAction === 'retry'} onClick={() => void retryIncomplete()}>重试未完成 ({retryTargets.length})</Button>}
            <label className="toggle-row toggle-row--compact"><input type="checkbox" checked={includeIncomplete} onChange={(event) => setIncludeIncomplete(event.target.checked)} /><span>含未完成</span></label>
            <Button icon={<Download size={15} />} loading={busyAction === 'export'} disabled={visibleTargets.length === 0 || (!includeIncomplete && !hasAnySnapshot)} onClick={() => void exportResults()}>导出结果</Button>
          </div>
        </section>

        <div className="collection-grid">
          <section className="table-panel">
            {visibleTargets.length > 0 && (
              <div className="table-toolbar">
                <div className="filter-pills">
                  {([
                    ['all', `全部 (${filterCounts.all})`],
                    ['succeeded', `成功 (${filterCounts.succeeded})`],
                    ['failed', `失败 (${filterCounts.failed})`],
                    ['pending', `待处理 (${filterCounts.pending})`]
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`filter-pill ${statusFilter === key ? 'filter-pill--active' : ''}`}
                      onClick={() => {
                        setStatusFilter(key)
                        setPage(1)
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="search-box">
                  <Search size={13} />
                  <input
                    value={keyword}
                    onChange={(event) => {
                      setKeyword(event.target.value)
                      setPage(1)
                    }}
                    placeholder="搜索昵称 / ID / 状态…"
                  />
                </div>
              </div>
            )}
            <div className="table-scroll">
              {visibleTargets.length === 0 ? (
                <EmptyState title="尚未导入采集目标" description="支持 Excel、TXT 与多行文本，系统会自动识别并去重达人主页。" />
              ) : pagedTargets.length === 0 ? (
                <EmptyState title="没有匹配的达人" description="尝试切换状态筛选或清空搜索关键词。" />
              ) : (
                <table className="data-table data-table--interactive">
                  <thead>
                    <tr>
                      <th>达人</th>
                      <th>小红书 ID</th>
                      <th>健康等级</th>
                      <th>状态</th>
                      <th>采集时间</th>
                      {canRemoveRows && <th className="align-right">操作</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedTargets.map((target) => (
                      <TargetRow
                        key={target.id}
                        target={target}
                        selected={selectedId === target.id}
                        canRemove={canRemoveRows}
                        onSelect={setSelectedId}
                        onRemove={removeDraftTarget}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <TablePager
              total={visibleTargets.length}
              filteredTotal={filteredTargets.length}
              page={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </section>
          <aside className="detail-panel">
            <span className="eyebrow">目标详情</span>
            {selected ? (
              <>
                <h2>{selected.nickname || selected.userId}</h2>
                {selected.snapshotPreview && (
                  <div className="preview-grid">
                    <div className="preview-card"><span>粉丝数</span><strong>{formatCount(selected.snapshotPreview.fansCount)}</strong></div>
                    <div className="preview-card"><span>归属地</span><strong>{selected.snapshotPreview.location || '—'}</strong></div>
                    <div className="preview-card"><span>图文报价</span><strong>{formatPrice(selected.snapshotPreview.picturePrice)}</strong></div>
                    <div className="preview-card"><span>视频报价</span><strong>{formatPrice(selected.snapshotPreview.videoPrice)}</strong></div>
                    <div className="preview-card"><span>日常阅读中位</span><strong>{formatCount(selected.snapshotPreview.dailyReadMid)}</strong></div>
                    <div className="preview-card"><span>合作阅读中位</span><strong>{formatCount(selected.snapshotPreview.coopReadMid)}</strong></div>
                    <div className="preview-card"><span>日常互动率</span><strong>{selected.snapshotPreview.dailyInteractionRate || '—'}</strong></div>
                    <div className="preview-card"><span>合作互动率</span><strong>{selected.snapshotPreview.coopInteractionRate || '—'}</strong></div>
                  </div>
                )}
                <dl>
                  <dt>蒲公英主页</dt>
                  <dd className="detail-url-row">
                    <span>{selected.pgyUrl}</span>
                    <button type="button" className="pager-btn" title="复制蒲公英主页" onClick={() => void copyText(selected.pgyUrl, '蒲公英主页')}>
                      <Copy size={12} />
                    </button>
                  </dd>
                  <dt>小红书主页</dt>
                  <dd className="detail-url-row">
                    <span>{selected.xhsUrl}</span>
                    <button type="button" className="pager-btn" title="复制小红书主页" onClick={() => void copyText(selected.xhsUrl, '小红书主页')}>
                      <Copy size={12} />
                    </button>
                  </dd>
                  <dt>结果字段</dt>
                  <dd>{getFieldCount(selected)} 个</dd>
                </dl>
                <div className="error-list">
                  {selected.errors.map((error) => (
                    <div key={`${error.source}-${error.code}`}>
                      <strong>{error.source}</strong>
                      <p>{error.message}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted-copy">选择一行查看采集关键指标、来源链接、错误和快照信息。</p>
            )}
          </aside>
        </div>
      </div>
      <Dialog open={textOpen} title="文本导入" onClose={() => setTextOpen(false)} footer={<><Button onClick={() => setTextOpen(false)}>取消</Button><Button variant="primary" onClick={() => void importFromText()}>导入并去重</Button></>}>
        <label className="field"><span>每行一个蒲公英或小红书达人主页</span><textarea rows={10} value={importText} onChange={(event) => setImportText(event.target.value)} placeholder="https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/..." /></label>
      </Dialog>
      <Dialog open={clearOpen} title="确认清空" onClose={() => setClearOpen(false)} footer={<><Button onClick={() => setClearOpen(false)}>取消</Button><Button variant="danger" onClick={() => void clearList()}>清空列表</Button></>}>
        <p>确定要清空采集列表吗？当前任务、导入目标和已采集快照都会被删除，此操作不可撤销。</p>
      </Dialog>
    </div>
  )
}
