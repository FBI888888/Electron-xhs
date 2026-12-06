import { useState } from 'react'
import { Copy, KeyRound, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button } from '@renderer/components/Button'
import { Dialog } from '@renderer/components/Dialog'
import { PageHeader } from '@renderer/components/PageHeader'
import { useAppStore, useToastStore } from '@renderer/store/app-store'

export const LicensePage = () => {
  const license = useAppStore((state) => state.license)
  const appInfo = useAppStore((state) => state.appInfo)
  const setLicense = useAppStore((state) => state.setLicense)
  const pushToast = useToastStore((state) => state.push)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [unbinding, setUnbinding] = useState(false)
  const [confirmForce, setConfirmForce] = useState(false)
  const [confirmUnbind, setConfirmUnbind] = useState(false)

  const verify = async () => {
    if (verifying) return
    setVerifying(true)
    const result = await window.desktop.license.verify(true)
    setVerifying(false)
    if (result.ok) {
      setLicense(result.data)
      pushToast({ kind: 'success', title: '授权正常', message: '已完成在线校验' })
    } else pushToast({ kind: 'error', title: '校验失败', message: result.error.message })
  }

  const activate = async (force = false) => {
    const normalizedKey = key.trim().toUpperCase()
    if (!normalizedKey || busy) return
    setConfirmForce(false)
    setBusy(true)
    const result = await window.desktop.license.activate(normalizedKey, force)
    setBusy(false)
    if (result.ok) {
      setLicense(result.data)
      setKey('')
      pushToast({ kind: 'success', title: '授权已更新', message: '新授权码已绑定到当前设备' })
      return
    }
    if (!force && (result.error.code === 'CONFLICT' || result.error.message.includes('绑定'))) {
      setConfirmForce(true)
      return
    }
    pushToast({ kind: 'error', title: '更换失败', message: result.error.message })
  }

  const executeUnbind = async () => {
    if (unbinding) return
    setUnbinding(true)
    const result = await window.desktop.license.unbind()
    setUnbinding(false)
    if (result.ok) {
      setConfirmUnbind(false)
      setLicense(null, '软件未激活')
      await window.desktop.app.quit()
    } else {
      pushToast({ kind: 'error', title: '解绑失败', message: result.error.message })
    }
  }

  const copy = async (value: string) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      pushToast({ kind: 'success', title: '已复制', message: '内容已写入剪贴板' })
    } catch {
      pushToast({ kind: 'error', title: '复制失败', message: '无法写入系统剪贴板' })
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="授权信息"
        description="查看设备授权、存储安全与在线校验状态。"
        actions={
          <Button icon={<RefreshCw size={16} />} loading={verifying} onClick={() => void verify()}>
            重新校验
          </Button>
        }
      />
      <div className="page-content page-content--scroll license-layout">
        <section className="license-hero">
          <div className="license-hero__icon"><ShieldCheck size={28} /></div>
          <div><span className="eyebrow">当前会员</span><h2>{license?.memberLevel}</h2><p>授权有效期至 {license?.expireAt ? new Date(license.expireAt).toLocaleString('zh-CN') : '—'}</p></div>
          <strong>{license?.daysRemaining ?? 0}<small>剩余天数</small></strong>
        </section>
        <section className="section-panel detail-list">
          <div><span>授权码</span><code>{license?.licenseKey ?? '—'}</code><button type="button" title="复制授权码" onClick={() => void copy(license?.licenseKey ?? '')}><Copy size={15} /></button></div>
          <div><span>机器码</span><code>{license?.machineCode ?? '—'}</code><button type="button" title="复制机器码" onClick={() => void copy(license?.machineCode ?? '')}><Copy size={15} /></button></div>
          <div><span>本地数据目录</span><code>{appInfo?.dataDirectory ?? '—'}</code></div>
          <div><span>敏感信息保护</span><strong>{appInfo?.security.secretsEncrypted ? '系统加密已启用' : '兼容存储模式'}</strong></div>
          {appInfo?.security.warning && <div className="inline-alert inline-alert--warning">{appInfo.security.warning}</div>}
        </section>
        <section className="section-panel">
          <h3>更换授权码</h3>
          <p>输入新的授权码并验证。更换不会删除本机采集数据。</p>
          <label className="field">
            <span>新授权码</span>
            <div className="input-with-icon">
              <KeyRound size={16} />
              <input
                value={key}
                onChange={(event) => setKey(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && void activate()}
                placeholder="XXXX-XXXX-XXXX-XXXX"
              />
            </div>
          </label>
          <div className="card-actions">
            <Button variant="primary" icon={<RefreshCw size={15} />} loading={busy} disabled={!key.trim()} onClick={() => void activate()}>
              {busy ? '正在验证…' : '验证授权'}
            </Button>
          </div>
        </section>
        <section className="danger-zone">
          <div><h3>解绑当前设备</h3><p>解绑后需要重新输入授权码才能进入软件。</p></div>
          <Button variant="danger" icon={<LogOut size={16} />} onClick={() => setConfirmUnbind(true)}>解绑并退出</Button>
        </section>
      </div>

      <Dialog
        open={confirmForce}
        title="强制换绑授权"
        onClose={() => setConfirmForce(false)}
        footer={
          <>
            <Button onClick={() => setConfirmForce(false)}>取消</Button>
            <Button variant="primary" loading={busy} onClick={() => void activate(true)}>
              强制换绑到当前设备
            </Button>
          </>
        }
      >
        <p className="muted-copy">该授权码已绑定其他设备，继续操作将自动解绑原设备并绑定到当前设备。确认继续吗？</p>
      </Dialog>

      <Dialog
        open={confirmUnbind}
        title="解绑当前设备"
        onClose={() => { if (!unbinding) setConfirmUnbind(false) }}
        footer={
          <>
            <Button disabled={unbinding} onClick={() => setConfirmUnbind(false)}>取消</Button>
            <Button variant="danger" loading={unbinding} onClick={() => void executeUnbind()}>
              确认解绑并退出
            </Button>
          </>
        }
      >
        <p className="muted-copy">确定要解绑当前设备的授权并立即退出软件吗？本机采集数据不会被删除，但下次使用需要重新激活。</p>
      </Dialog>
    </div>
  )
}
