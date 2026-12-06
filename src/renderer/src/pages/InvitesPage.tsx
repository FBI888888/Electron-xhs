import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, ExternalLink, FileInput, FileOutput, Pause, Play, Plus, Search, Square, Trash2, X } from 'lucide-react'
import type { InviteItem } from '@shared/models'
import { extractProfileUserId } from '@domain/profile-url'
import { Button } from '@renderer/components/Button'
import { Dialog } from '@renderer/components/Dialog'
import { EmptyState } from '@renderer/components/EmptyState'
import { PageHeader } from '@renderer/components/PageHeader'
import { StatusBadge } from '@renderer/components/StatusBadge'
import { TablePager } from '@renderer/components/TablePager'
import { useAppStore, useToastStore } from '@renderer/store/app-store'

const InviteRow = memo(
  ({
    item,
    disabled,
    onUpdate,
    onRemove
  }: {
    item: InviteItem
    disabled: boolean
    onUpdate: (id: string, patch: Partial<InviteItem>) => void
    onRemove: (id: string) => void
  }) => {
    const normalizedType = ['视频', '视频合作'].includes(item.cooperationType.trim())
      ? '视频合作'
      : '图文合作'
    return (
      <tr>
        <td>
          <StatusBadge status={item.status} />
          <small>{item.message}</small>
        </td>
        <td>{item.accountNickname || '—'}</td>
        <td><code>{item.profileUrl}</code></td>
        <td>
          <select
            disabled={disabled}
            value={normalizedType}
            onChange={(event) => onUpdate(item.id, { cooperationType: event.target.value })}
          >
            <option value="图文合作">图文合作</option>
            <option value="视频合作">视频合作</option>
          </select>
        </td>
        <td>
          <input
            disabled={disabled}
            value={item.productName}
            onChange={(event) => onUpdate(item.id, { productName: event.target.value })}
          />
        </td>
        <td>
          <input
            disabled={disabled}
            value={item.content}
            onChange={(event) => onUpdate(item.id, { content: event.target.value })}
          />
        </td>
        <td>
          <input
            disabled={disabled}
            value={item.contact}
            onChange={(event) => onUpdate(item.id, { contact: event.target.value })}
          />
        </td>
        <td>{item.invitedAt ? new Date(item.invitedAt).toLocaleString('zh-CN') : '—'}</td>
        <td className="align-right">
          <div className="row-actions">
            <button type="button" title="移除" disabled={disabled} onClick={() => onRemove(item.id)}>
              <X size={14} />
            </button>
          </div>
        </td>
      </tr>
    )
  }
)

export const InvitesPage = () => {
  const license = useAppStore((state) => state.license)
  const accounts = useAppStore((state) => state.accounts).filter((account) => account.status === 'active')
  const upsertAccount = useAppStore((state) => state.upsertAccount)
  const items = useAppStore((state) => state.inviteItems)
  const setItems = useAppStore((state) => state.setInviteItems)
  const captured = useAppStore((state) => state.inviteCaptured)
  const setCaptured = useAppStore((state) => state.setInviteCaptured)
  const selectedAccountId = useAppStore((state) => state.inviteAccountId)
  const setSelectedAccountId = useAppStore((state) => state.setInviteAccountId)
  const pushToast = useToastStore((state) => state.push)

  const accountId = accounts.some((account) => account.id === selectedAccountId)
    ? selectedAccountId
    : (accounts[0]?.id ?? '')
  const [profileUrl, setProfileUrl] = useState('')
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [paused, setPaused] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const stopRef = useRef(false)
  const pausedRef = useRef(false)
  const itemsRef = useRef(items)

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  useEffect(() => {
    const unsubscribe = window.desktop.invites.onRequestCaptured((capturedKolId) => {
      setCaptured(true)
      setItems((current) => {
        const matchedIndex = capturedKolId
          ? current.findIndex((item) => extractProfileUserId(item.profileUrl) === capturedKolId)
          : -1
        const fallbackIndex = current.findIndex((item) => item.status !== 'success')
        const targetIndex = matchedIndex >= 0 ? matchedIndex : fallbackIndex
        if (targetIndex < 0) return current
        return current.map((item, index) =>
          index === targetIndex
            ? {
                ...item,
                status: 'success',
                message: '手动邀约已完成',
                invitedAt: new Date().toISOString()
              }
            : item
        )
      })
      pushToast({
        kind: 'success',
        title: '邀约模板已捕获',
        message: '后续邀约将复用本次填写的模板字段'
      })
    })
    return () => {
      stopRef.current = true
      pausedRef.current = false
      unsubscribe()
    }
  }, [pushToast, setCaptured, setItems])

  const filteredItems = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return items
    return items.filter(
      (item) =>
        item.profileUrl.toLowerCase().includes(query) ||
        item.productName.toLowerCase().includes(query) ||
        item.content.toLowerCase().includes(query) ||
        (item.accountNickname ?? '').toLowerCase().includes(query)
    )
  }, [items, keyword])

  const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pagedItems = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize
    return filteredItems.slice(startIndex, startIndex + pageSize)
  }, [filteredItems, currentPage, pageSize])

  const selectAccount = async (nextAccountId: string): Promise<void> => {
    stopRef.current = true
    pausedRef.current = false
    await window.desktop.invites.closeBrowser()
    setCaptured(false)
    setSelectedAccountId(nextAccountId)
  }

  const add = () => {
    if (!profileUrl.trim()) return
    setItems((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        profileUrl: profileUrl.trim(),
        cooperationType: '图文合作',
        productName: '',
        content: '',
        contact: '',
        status: 'pending'
      }
    ])
    setProfileUrl('')
  }

  const update = useCallback(
    (id: string, patch: Partial<InviteItem>) =>
      setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item))),
    [setItems]
  )

  const remove = useCallback(
    (id: string) => setItems((current) => current.filter((item) => item.id !== id)),
    [setItems]
  )

  const importItems = async () => {
    setBusyAction('import')
    const result = await window.desktop.invites.importItems()
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '导入失败', message: result.error.message })
      return
    }
    if (result.data.length === 0) return
    setItems(result.data)
    setCaptured(false)
    setPage(1)
    pushToast({ kind: 'success', title: '导入成功', message: `已导入 ${result.data.length} 条邀约数据` })
  }

  const exportTemplate = async () => {
    setBusyAction('template')
    const result = await window.desktop.invites.exportTemplate()
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '模板导出失败', message: result.error.message })
      return
    }
    if (result.data) pushToast({ kind: 'success', title: '模板已导出', message: result.data })
  }

  const openTemplate = async () => {
    const target = items.find((item) => item.status !== 'success') ?? items[0]
    if (!accountId || !target) return
    setBusyAction('browser')
    const result = await window.desktop.invites.openBrowser(accountId, target.profileUrl)
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '无法打开邀约窗口', message: result.error.message })
      return
    }
    pushToast({ kind: 'info', title: '邀约窗口已打开', message: '请手动完成一次邀约以捕获请求模板' })
  }

  const exportItems = async (): Promise<void> => {
    setBusyAction('export')
    const result = await window.desktop.invites.export(items)
    setBusyAction(null)
    if (!result.ok) {
      pushToast({ kind: 'error', title: '导出失败', message: result.error.message })
      return
    }
    if (result.data) pushToast({ kind: 'success', title: '导出成功', message: result.data })
  }

  const start = async () => {
    if (!captured || !accountId || running) return
    const selectedAccount = accounts.find((account) => account.id === accountId)
    setRunning(true)
    setStopping(false)
    setPaused(false)
    stopRef.current = false
    pausedRef.current = false
    const pendingIds = itemsRef.current.filter((entry) => entry.status !== 'success').map((entry) => entry.id)
    for (const itemId of pendingIds) {
      if (stopRef.current) break
      while (pausedRef.current && !stopRef.current) {
        await new Promise((resolve) => window.setTimeout(resolve, 100))
      }
      if (stopRef.current) break
      const item = itemsRef.current.find((entry) => entry.id === itemId)
      if (!item || item.status === 'success') continue
      const requestItem = {
        ...item,
        accountNickname: selectedAccount?.nickname || selectedAccount?.remark || item.accountNickname
      }
      update(item.id, { status: 'running', message: '邀约中' })
      let result = await window.desktop.invites.send(requestItem, accountId)
      if (!result.ok && result.error.code !== 'RATE_LIMITED' && !stopRef.current) {
        update(item.id, { status: 'running', message: '首次失败，正在重试' })
        await new Promise((resolve) => window.setTimeout(resolve, 1000))
        result = await window.desktop.invites.send(requestItem, accountId)
      }

      if (!result.ok && result.error.code !== 'RATE_LIMITED' && !stopRef.current) {
        const latestAccount = useAppStore.getState().accounts.find((account) => account.id === accountId)
        if (!latestAccount?.hasCredentials) {
          update(item.id, {
            status: 'failed',
            message: `${result.error.message}；账号未保存密码，无法自动更新 Cookies`
          })
          pushToast({
            kind: 'error',
            title: '邀约已停止',
            message: '账号请求连续失败，且未保存密码，无法自动更新 Cookies'
          })
          stopRef.current = true
          break
        }

        update(item.id, { status: 'running', message: '正在自动更新账号 Cookies' })
        const refreshed = await window.desktop.accounts.refresh(accountId)
        if (!refreshed.ok) {
          update(item.id, { status: 'failed', message: `Cookies 更新失败：${refreshed.error.message}` })
          pushToast({ kind: 'error', title: '邀约已停止', message: refreshed.error.message })
          stopRef.current = true
          break
        }
        upsertAccount(refreshed.data)
        update(item.id, { status: 'running', message: 'Cookies 已更新，正在重新发送' })
        result = await window.desktop.invites.send(requestItem, accountId)
        if (!result.ok) {
          update(item.id, {
            status: 'failed',
            message: `更新 Cookies 后仍失败：${result.error.message}`
          })
          if (result.error.code === 'AUTH_EXPIRED') {
            setCaptured(false)
            pushToast({
              kind: 'error',
              title: '邀约模板已失效',
              message: '登录会话已更新，但请求授权仍失效，请重新完成首条邀约'
            })
          } else {
            pushToast({ kind: 'error', title: '邀约已停止', message: result.error.message })
          }
          stopRef.current = true
          break
        }
      }

      update(item.id, result.ok ? result.data : { status: 'failed', message: result.error.message })
      if (!result.ok && result.error.code === 'RATE_LIMITED') {
        pushToast({ kind: 'warning', title: '邀约已暂停', message: result.error.message })
        break
      }
      await new Promise((resolve) => window.setTimeout(resolve, 500))
    }
    pausedRef.current = false
    setPaused(false)
    setStopping(false)
    setRunning(false)
  }

  const togglePause = () => {
    pausedRef.current = !pausedRef.current
    setPaused(pausedRef.current)
  }

  const requestStop = () => {
    stopRef.current = true
    pausedRef.current = false
    setPaused(false)
    setStopping(true)
  }

  const clearAll = async () => {
    await window.desktop.invites.closeBrowser()
    setItems([])
    setCaptured(false)
    setKeyword('')
    setPage(1)
    setClearOpen(false)
  }

  if (license?.memberLevel !== 'SVIP') {
    return (
      <div className="page">
        <PageHeader title="达人邀约" description="批量邀约为 SVIP 专属功能。" />
        <div className="page-content">
          <EmptyState title="当前授权不包含达人邀约" description="升级到 SVIP 后可使用模板捕获、批量邀约和结果导出。" />
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeader
        title="达人邀约"
        description="先手动完成一次邀约以捕获模板，再按列表批量发送。"
        actions={
          <>
            <Button icon={<FileInput size={16} />} loading={busyAction === 'import'} disabled={running} onClick={() => void importItems()}>导入Excel</Button>
            <Button icon={<FileOutput size={16} />} loading={busyAction === 'template'} disabled={running} onClick={() => void exportTemplate()}>导出模板</Button>
            <select className="compact-select" value={accountId} onChange={(event) => void selectAccount(event.target.value)}>
              <option value="">选择账号</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.remark || account.nickname}</option>)}
            </select>
            <Button icon={<ExternalLink size={16} />} loading={busyAction === 'browser'} disabled={!accountId || items.length === 0} onClick={() => void openTemplate()}>首条邀约</Button>
            <Button variant="primary" icon={<Play size={16} />} disabled={!captured || running || items.length === 0} onClick={() => void start()}>批量开始</Button>
            {running && <Button icon={paused ? <Play size={16} /> : <Pause size={16} />} onClick={togglePause}>{paused ? '继续' : '暂停'}</Button>}
            {running && <Button variant="danger" icon={<Square size={16} />} disabled={stopping} onClick={requestStop}>{stopping ? '停止中…' : '停止'}</Button>}
            <Button icon={<Trash2 size={16} />} disabled={items.length === 0 || running} onClick={() => setClearOpen(true)}>清空</Button>
            <Button icon={<Download size={16} />} loading={busyAction === 'export'} disabled={items.length === 0} onClick={() => void exportItems()}>导出</Button>
          </>
        }
      />
      <div className="page-content invites-layout">
        <section className="invite-add">
          <input value={profileUrl} onChange={(event) => setProfileUrl(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && add()} placeholder="粘贴蒲公英或小红书达人主页" />
          <Button variant="primary" icon={<Plus size={16} />} disabled={running} onClick={add}>添加达人</Button>
          <span className={captured ? 'capture-state capture-state--ready' : 'capture-state'}>
            {captured ? '模板已就绪（切页保留）' : '等待首条邀约'}
          </span>
        </section>
        <section className="table-panel">
          {items.length > 0 && (
            <div className="table-toolbar">
              <span className="muted-copy" style={{ fontSize: 11 }}>
                共 {items.length} 条 · 已成功 {items.filter((i) => i.status === 'success').length} 条
              </span>
              <div className="search-box">
                <Search size={13} />
                <input
                  value={keyword}
                  onChange={(event) => {
                    setKeyword(event.target.value)
                    setPage(1)
                  }}
                  placeholder="搜索主页 / 产品 / 内容…"
                />
              </div>
            </div>
          )}
          <div className="table-scroll">
            {items.length === 0 ? (
              <EmptyState title="暂无邀约对象" description="添加达人详情页后填写合作信息，再打开首条邀约捕获模板。" />
            ) : pagedItems.length === 0 ? (
              <EmptyState title="没有匹配的邀约项" description="尝试更换搜索关键词。" />
            ) : (
              <table className="data-table data-table--form">
                <thead>
                  <tr>
                    <th>状态</th>
                    <th>账号昵称</th>
                    <th>达人主页</th>
                    <th>合作类型</th>
                    <th>产品名称</th>
                    <th>合作内容</th>
                    <th>联系方式</th>
                    <th>邀约时间</th>
                    <th className="align-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedItems.map((item) => (
                    <InviteRow
                      key={item.id}
                      item={item}
                      disabled={running}
                      onUpdate={update}
                      onRemove={remove}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <TablePager
            total={items.length}
            filteredTotal={filteredItems.length}
            page={currentPage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </section>
      </div>
      <Dialog
        open={clearOpen}
        title="确认清空邀约列表"
        onClose={() => setClearOpen(false)}
        footer={
          <>
            <Button onClick={() => setClearOpen(false)}>取消</Button>
            <Button variant="danger" onClick={() => void clearAll()}>清空列表</Button>
          </>
        }
      >
        <p>确定要清空当前所有邀约记录并重置已捕获的邀约模板吗？</p>
      </Dialog>
    </div>
  )
}
