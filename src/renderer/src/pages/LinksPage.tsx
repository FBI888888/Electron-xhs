import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Copy, Download, FileInput, Link2, LogIn, Play, Square, Trash2 } from 'lucide-react'
import type { LinkConversionItem } from '@shared/models'
import { extractProfileUserId, extractShortLinks } from '@domain/profile-url'
import { Button } from '@renderer/components/Button'
import { EmptyState } from '@renderer/components/EmptyState'
import { PageHeader } from '@renderer/components/PageHeader'
import { StatusBadge } from '@renderer/components/StatusBadge'
import { TablePager } from '@renderer/components/TablePager'
import { useAppStore, useToastStore } from '@renderer/store/app-store'

const LinkRow = memo(
  ({
    item,
    running,
    onRetry
  }: {
    item: LinkConversionItem
    running: boolean
    onRetry: (item: LinkConversionItem) => void
  }) => (
    <tr>
      <td>
        <StatusBadge status={item.status} />
        <small>{item.message}</small>
      </td>
      <td><code>{item.shortUrl}</code></td>
      <td><code>{item.longUrl || '—'}</code></td>
      <td>
        <button type="button" className="cell-link" disabled={running} onClick={() => onRetry(item)}>
          重新转换
        </button>
      </td>
    </tr>
  )
)

export const LinksPage = () => {
  const navigate = useNavigate()
  const source = useAppStore((state) => state.linkSource)
  const setSource = useAppStore((state) => state.setLinkSource)
  const items = useAppStore((state) => state.linkItems)
  const setItems = useAppStore((state) => state.setLinkItems)
  const setDraftTargets = useAppStore((state) => state.setDraftTargets)
  const pushToast = useToastStore((state) => state.push)

  const [running, setRunning] = useState(false)
  const [loggedIn, setLoggedIn] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const stopRef = useRef(false)

  useEffect(() => {
    void window.desktop.links.hasCookies().then((result) => {
      if (result.ok) setLoggedIn(result.data)
    })
    const unsubscribe = window.desktop.links.onCookiesCaptured(() => {
      setLoggedIn(true)
      pushToast({ kind: 'success', title: '小红书已登录', message: '登录凭据已安全保存' })
    })
    return () => {
      stopRef.current = true
      unsubscribe()
    }
  }, [pushToast])

  const stats = useMemo(() => {
    let success = 0
    let failed = 0
    let pending = 0
    for (const item of items) {
      if (item.status === 'success') success += 1
      else if (item.status === 'failed' || item.status === 'unrecognized') failed += 1
      else pending += 1
    }
    const done = success + failed
    const percent = items.length > 0 ? Math.round((done / items.length) * 100) : 0
    return { success, failed, pending, done, percent }
  }, [items])

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pagedItems = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize
    return items.slice(startIndex, startIndex + pageSize)
  }, [items, currentPage, pageSize])

  const loadLinks = (text: string) => {
    const links = extractShortLinks(text)
    setItems(links.map((shortUrl) => ({ id: crypto.randomUUID(), shortUrl, longUrl: '', status: 'pending' })))
    setPage(1)
    pushToast({
      kind: links.length ? 'success' : 'warning',
      title: links.length ? '链接已载入' : '未识别到短链接',
      message: links.length ? `共 ${links.length} 条，已自动去重` : '请粘贴 xhslink.com 短链接或分享文案'
    })
  }

  const loadSource = () => loadLinks(source)

  const importFile = async () => {
    setBusyAction('import')
    const result = await window.desktop.links.importItems()
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '导入失败', message: result.error.message })
      return
    }
    const text = result.data.join('\n')
    setSource(text)
    loadLinks(text)
  }

  const convertOne = useCallback(
    async (item: LinkConversionItem): Promise<void> => {
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, status: 'running', message: '转换中…' } : entry))
      )
      const result = await window.desktop.links.resolve(item.shortUrl)
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? result.ok
              ? { ...result.data, id: item.id }
              : { ...entry, status: 'failed', message: result.error.message }
            : entry
        )
      )
    },
    [setItems]
  )

  const openLogin = async (): Promise<void> => {
    setBusyAction('login')
    const result = await window.desktop.links.openLogin()
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '无法打开小红书登录', message: result.error.message })
      return
    }
    pushToast({ kind: 'info', title: '登录窗口已打开', message: '请在窗口中完成小红书登录' })
  }

  const exportItems = async (): Promise<void> => {
    setBusyAction('export')
    const result = await window.desktop.links.export(items)
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '导出失败', message: result.error.message })
      return
    }
    if (result.data) pushToast({ kind: 'success', title: '导出成功', message: result.data })
  }

  const copyLongLinks = async (): Promise<void> => {
    const urls = [...new Set(items.filter((item) => item.status === 'success' && item.longUrl).map((item) => item.longUrl))]
    if (urls.length === 0) return
    await navigator.clipboard.writeText(urls.join('\n'))
    pushToast({ kind: 'success', title: '已复制长链接', message: `共 ${urls.length} 条达人主页链接` })
  }

  const sendToCollection = async (): Promise<void> => {
    const urls = items.filter((item) => item.status === 'success' && item.longUrl).map((item) => item.longUrl)
    if (urls.length === 0) return
    const currentTask = useAppStore.getState().task
    if (['preparing', 'running', 'paused', 'stopping'].includes(currentTask.status)) {
      pushToast({ kind: 'warning', title: '采集任务运行中', message: '请先停止或等待当前采集任务完成' })
      return
    }
    if (currentTask.status !== 'idle') {
      await window.desktop.collection.clear()
    }
    const base = currentTask.status === 'idle' ? useAppStore.getState().draftTargets : []
    const unique = new Map(base.map((target) => [target.userId, target]))
    for (const longUrl of urls) {
      const userId = extractProfileUserId(longUrl)
      if (!userId || unique.has(userId)) continue
      unique.set(userId, {
        id: crypto.randomUUID(),
        userId,
        pgyUrl: `https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/${userId}`,
        xhsUrl: `https://www.xiaohongshu.com/user/profile/${userId}`,
        nickname: '',
        status: 'pending',
        statusText: '待采集',
        errors: []
      })
    }
    setDraftTargets([...unique.values()])
    pushToast({ kind: 'success', title: '已导入采集任务', message: `采集列表现共 ${unique.size} 位达人` })
    navigate('/collection')
  }

  const start = async () => {
    if (items.length === 0 || running) return
    const queue = items.filter((item) => item.status !== 'success')
    if (queue.length === 0) {
      pushToast({ kind: 'info', title: '全部已转换', message: '列表中没有待转换或失败的短链接' })
      return
    }
    setRunning(true)
    stopRef.current = false
    let cursor = 0
    const concurrency = 2
    const worker = async () => {
      while (!stopRef.current) {
        const current = queue[cursor]
        cursor += 1
        if (!current) return
        await convertOne(current)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
    setRunning(false)
  }

  return (
    <div className="page">
      <PageHeader
        title="链接转换"
        description="将分享短链接批量解析为稳定的达人主页链接（优先 HTTP 快速解析，2 路并发）。"
        actions={
          <>
            <Button icon={<FileInput size={16} />} loading={busyAction === 'import'} disabled={running} onClick={() => void importFile()}>文件导入</Button>
            <Button icon={<LogIn size={16} />} loading={busyAction === 'login'} onClick={() => void openLogin()}>{loggedIn ? '小红书已登录(更新)' : '小红书登录'}</Button>
            <Button variant="primary" icon={<Play size={16} />} disabled={running || items.length === 0} onClick={() => void start()}>{stats.success > 0 && stats.success < items.length ? '继续转换' : '开始转换'}</Button>
            {running && <Button variant="danger" icon={<Square size={16} />} onClick={() => { stopRef.current = true }}>停止</Button>}
            <Button icon={<Copy size={16} />} disabled={stats.success === 0} onClick={() => void copyLongLinks()}>复制长链</Button>
            <Button icon={<ArrowRight size={16} />} disabled={stats.success === 0 || running} onClick={() => void sendToCollection()}>导入采集</Button>
            <Button icon={<Trash2 size={16} />} disabled={items.length === 0 || running} onClick={() => { setItems([]); setPage(1) }}>清空</Button>
            <Button icon={<Download size={16} />} loading={busyAction === 'export'} disabled={items.length === 0} onClick={() => void exportItems()}>导出</Button>
          </>
        }
      />
      <div className="page-content collection-layout">
        {items.length > 0 && (
          <section className="task-strip">
            <div><span>转换进度</span><StatusBadge status={running ? 'running' : stats.done === items.length ? 'completed' : 'idle'} /></div>
            <div className="task-strip__progress"><div className="progress-track"><span style={{ width: `${stats.percent}%` }} /></div><strong>{stats.percent}%</strong></div>
            <div className="task-strip__stats"><span>成功 {stats.success}</span><span>失败 {stats.failed}</span><span>待处理 {stats.pending}</span></div>
          </section>
        )}
        <div className="split-workspace" style={{ flex: 1, minHeight: 0 }}>
          <section className="input-panel">
            <div>
              <span className="eyebrow">输入</span>
              <h2>粘贴分享文案或短链接</h2>
              <p>支持 `xhslink.com/m/`、`/a/`、`/o/` 等短链格式并自动去重。</p>
            </div>
            <textarea value={source} onChange={(event) => setSource(event.target.value)} placeholder="每行一条，或直接粘贴整段分享文案" />
            <Button variant="primary" icon={<Link2 size={16} />} disabled={running} onClick={loadSource}>载入转换列表</Button>
          </section>
          <section className="table-panel">
            <div className="table-scroll">
              {items.length === 0 ? (
                <EmptyState title="暂无链接" description="在左侧粘贴短链接并载入后，转换结果会显示在这里。" />
              ) : (
                <table className="data-table">
                  <thead><tr><th>状态</th><th>短链接</th><th>达人主页</th><th>操作</th></tr></thead>
                  <tbody>
                    {pagedItems.map((item) => (
                      <LinkRow key={item.id} item={item} running={running} onRetry={(entry) => void convertOne(entry)} />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <TablePager
              total={items.length}
              page={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </section>
        </div>
      </div>
    </div>
  )
}
