import { useMemo, useState } from 'react'
import { FolderOpen, RotateCcw, Save, X } from 'lucide-react'
import { PERFORMANCE_FIELDS } from '@domain/performance-fields'
import type { CollectionConcurrency, CollectionSettings } from '@shared/models'
import { Button } from '@renderer/components/Button'
import { PageHeader } from '@renderer/components/PageHeader'
import { useAppStore, useToastStore } from '@renderer/store/app-store'

interface SettingsDraft {
  base: CollectionSettings
  value: CollectionSettings
  maxCountText: string
  throttleMsText: string
}

const clampInt = (raw: string, fallback: number, min: number, max: number): number => {
  const parsed = Number.parseInt(raw.trim(), 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export const SettingsPage = () => {
  const stored = useAppStore((state) => state.settings)
  const persist = useAppStore((state) => state.persistSettings)
  const pushToast = useToastStore((state) => state.push)
  const [edited, setEdited] = useState<SettingsDraft | null>(null)
  const [saving, setSaving] = useState(false)

  const current = edited && edited.base === stored ? edited : null
  const draft = current ? current.value : stored
  const maxCountText = current ? current.maxCountText : String(stored.maxCount)
  const throttleMsText = current ? current.throttleMsText : String(stored.throttleMs)

  const updateDraft = (patch: Partial<Omit<SettingsDraft, 'base'>>) => {
    setEdited({
      base: stored,
      value: patch.value ?? draft,
      maxCountText: patch.maxCountText ?? maxCountText,
      throttleMsText: patch.throttleMsText ?? throttleMsText
    })
  }

  const setDraft = (next: CollectionSettings) => updateDraft({ value: next })

  const isDirty = useMemo(
    () =>
      maxCountText !== String(stored.maxCount) ||
      throttleMsText !== String(stored.throttleMs) ||
      JSON.stringify(draft) !== JSON.stringify(stored),
    [draft, maxCountText, stored, throttleMsText]
  )

  const save = async () => {
    if (saving) return
    const normalized: CollectionSettings = {
      ...draft,
      maxCount: clampInt(maxCountText, stored.maxCount, 1, 99999),
      throttleMs: clampInt(throttleMsText, 0, 0, 60000)
    }
    setSaving(true)
    const result = await persist(normalized)
    setSaving(false)
    if (result.ok) {
      setEdited(null)
      pushToast({ kind: 'success', title: '设置已保存', message: '新任务将使用当前配置' })
    } else {
      pushToast({ kind: 'error', title: '设置保存失败', message: result.error || '请检查输入内容后重试' })
    }
  }

  const chooseDirectory = async () => {
    const result = await window.desktop.settings.chooseDirectory()
    if (!result.ok) {
      pushToast({ kind: 'error', title: '无法选择目录', message: result.error.message })
      return
    }
    if (result.data) setDraft({ ...draft, output: { ...draft.output, directory: result.data } })
  }

  const clearDirectory = () => {
    setDraft({ ...draft, output: { ...draft.output, directory: '' } })
  }

  const toggleField = (id: string) => {
    const selected = new Set(draft.performanceFields)
    if (selected.has(id)) selected.delete(id)
    else selected.add(id)
    setDraft({ ...draft, performanceFields: [...selected] })
  }

  return (
    <div className="page">
      <PageHeader
        title="采集设置"
        description="统一管理输出、字段范围、账号额度与请求节奏。"
        actions={
          <>
            {isDirty && <span className="dirty-pill">有未保存修改</span>}
            {isDirty && (
              <Button icon={<RotateCcw size={15} />} disabled={saving} onClick={() => setEdited(null)}>
                还原
              </Button>
            )}
            <Button variant="primary" icon={<Save size={16} />} loading={saving} onClick={() => void save()}>
              保存设置
            </Button>
          </>
        }
      />
      <div className="page-content page-content--scroll settings-layout">
        <section className="settings-section">
          <div className="settings-section__heading"><span className="eyebrow">输出</span><h2>本地快照文件</h2><p>未选择目录时，导出操作会询问保存位置。</p></div>
          <div className="form-grid settings-section__body">
            <label className="field"><span>默认文件名</span><input value={draft.output.filename} onChange={(event) => setDraft({ ...draft, output: { ...draft.output, filename: event.target.value } })} /></label>
            <label className="field field--full"><span>默认目录</span><div className="inline-field"><input readOnly value={draft.output.directory} placeholder="未设置（导出时询问保存位置）" /><Button icon={<FolderOpen size={15} />} onClick={() => void chooseDirectory()}>选择目录</Button>{draft.output.directory && <Button icon={<X size={15} />} onClick={clearDirectory}>清空</Button>}</div></label>
          </div>
        </section>

        <section className="settings-section">
          <div className="settings-section__heading"><span className="eyebrow">任务策略</span><h2>并发与账号额度</h2><p>更高并发会提高速度，也会增加账号触发限制的概率。</p></div>
          <div className="form-grid settings-section__body">
            <label className="field"><span>并发数量</span><select value={draft.concurrency} onChange={(event) => setDraft({ ...draft, concurrency: Number(event.target.value) as CollectionConcurrency })}>{Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value} 并发{value === 1 ? ' · 最稳定' : value === 2 ? ' · 推荐' : ' · 风控风险较高'}</option>)}</select></label>
            <label className="field">
              <span>单账号每日额度</span>
              <input
                inputMode="numeric"
                value={maxCountText}
                onChange={(event) => {
                  const text = event.target.value.replace(/[^\d]/g, '')
                  const parsed = Number.parseInt(text, 10)
                  updateDraft({
                    maxCountText: text,
                    value: Number.isFinite(parsed) && parsed > 0 ? { ...draft, maxCount: Math.min(99999, parsed) } : draft
                  })
                }}
                onBlur={() => {
                  const next = clampInt(maxCountText, stored.maxCount, 1, 99999)
                  updateDraft({ maxCountText: String(next), value: { ...draft, maxCount: next } })
                }}
              />
            </label>
            <label className="field">
              <span>目标间隔（毫秒）</span>
              <input
                inputMode="numeric"
                value={throttleMsText}
                onChange={(event) => {
                  const text = event.target.value.replace(/[^\d]/g, '')
                  const parsed = Number.parseInt(text, 10)
                  updateDraft({
                    throttleMsText: text,
                    value: Number.isFinite(parsed) ? { ...draft, throttleMs: Math.min(60000, Math.max(0, parsed)) } : draft
                  })
                }}
                onBlur={() => {
                  const next = clampInt(throttleMsText, 0, 0, 60000)
                  updateDraft({ throttleMsText: String(next), value: { ...draft, throttleMs: next } })
                }}
              />
            </label>
            <label className="toggle-row"><input type="checkbox" checked={draft.splitFansProfile} onChange={(event) => setDraft({ ...draft, splitFansProfile: event.target.checked })} /><span><strong>拆分粉丝画像字段</strong><small>导出时将画像分布展开为独立列</small></span></label>
          </div>
        </section>

        <section className="settings-section settings-section--vertical">
          <div className="settings-section__heading"><span className="eyebrow">字段范围</span><h2>数据表现组合</h2><p>共选择 {draft.performanceFields.length} / {PERFORMANCE_FIELDS.length} 组。</p><div className="settings-section__actions"><Button onClick={() => setDraft({ ...draft, performanceFields: PERFORMANCE_FIELDS.map((field) => field.id) })}>全选</Button><Button onClick={() => setDraft({ ...draft, performanceFields: [] })}>取消全选</Button></div></div>
          <div className="field-matrix">
            {(['daily', 'cooperation'] as const).map((business) => (
              <div key={business} className="field-matrix__group"><h3>{business === 'daily' ? '日常笔记' : '合作笔记'}</h3><div>{PERFORMANCE_FIELDS.filter((field) => field.business === business).map((field) => <label key={field.id} className="choice-card"><input type="checkbox" checked={draft.performanceFields.includes(field.id)} onChange={() => toggleField(field.id)} /><span>{field.label.replace(`${business === 'daily' ? '日常笔记' : '合作笔记'}-`, '')}</span></label>)}</div></div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}