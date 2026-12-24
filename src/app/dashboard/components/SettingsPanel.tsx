'use client'

import { useCallback, useEffect, useState, useTransition } from 'react'
import { BarChart3, Brain, Cloud, Database, MapIcon, Sparkles, Target } from 'lucide-react'

import { saveSettingsAction } from '@/app/actions'
import { CATEGORY_META, SETTING_DEFINITIONS, type SettingCategory, type SettingDefinition } from '@/lib/settings'
import type { StoredSetting } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/ui/toast'

import { CollapsibleSection, PanelHeader } from './shared'
import { EnvTransfer } from './EnvTransfer'
import { gatewayFieldLabel, PrGatewaySection, type OverrideView } from './PrGatewaySection'
import { SettingField, type SavedValue } from './SettingField'
import { SetupDiagnostic } from './SetupDiagnostic'
import { SyncSourceProbe } from './SyncSourceProbe'

type Section = 'pr' | SettingCategory
type Drafts = Record<string, string>

const CATEGORY_ICONS: Record<SettingCategory, React.ComponentType<{ className?: string }>> = {
  database: Database,
  sync: Cloud,
  ai: Brain,
  map: MapIcon,
  goals: Target,
  analytics: BarChart3,
}

// 常改的在前，几乎不动的在后
const CATEGORY_ORDER: SettingCategory[] = ['sync', 'goals', 'map', 'ai', 'analytics', 'database']

const SECTIONS: Array<{ id: Section; label: string; icon: React.ComponentType<{ className?: string }>; description: string }> = [
  { id: 'pr', label: 'PR 模型与搜索', icon: Sparkles, description: 'PR 聊天、复盘用的模型，以及它能不能上网搜。' },
  ...CATEGORY_ORDER.map(id => ({ id, label: CATEGORY_META[id].label, icon: CATEGORY_ICONS[id], description: CATEGORY_META[id].description })),
]

/**
 * 配置管理。
 *
 * Reason: 配置分存在两处(本仓 app_settings、pr-agent)，以前各有一个保存按钮，看不出哪个管哪一块;
 * 而且「保存配置」会把当前分类整页提交，没改过的默认值、浏览器自动填的内容也一起入库。
 * 现在两边的改动都先记成草稿，只有一个保存条，只提交真正改过的项。
 */
export function SettingsPanel({ settings }: { settings: StoredSetting[] }) {
  const { success } = useToast()
  const [section, setSection] = useState<Section>('pr')
  const [drafts, setDrafts] = useState<Drafts>({})
  const [gatewayDrafts, setGatewayDrafts] = useState<Drafts>({})
  const [views, setViews] = useState<OverrideView[] | null>(null)
  const [gatewayError, setGatewayError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()

  const loadGateway = useCallback(async () => {
    try {
      const res = await fetch('/api/pr-agent-settings', { cache: 'no-store' })
      if (!res.ok) throw new Error(`PR 的配置没加载出来 (HTTP ${res.status})`)
      const json = await res.json()
      setViews(json.settings as OverrideView[])
      setGatewayError(null)
    } catch (e) {
      setGatewayError(e instanceof Error ? e.message : 'PR 的配置没加载出来')
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 挂载即拉外部状态
    void loadGateway()
  }, [loadGateway])

  const changedLabels = [
    ...Object.keys(gatewayDrafts).map(gatewayFieldLabel),
    ...Object.keys(drafts).map(key => SETTING_DEFINITIONS.find(def => def.key === key)?.label ?? key),
  ]
  const dirty = changedLabels.length > 0

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function save() {
    setSaveError(null)
    startSaving(async () => {
      const failures: string[] = []
      if (Object.keys(gatewayDrafts).length) {
        try {
          const res = await fetch('/api/pr-agent-settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(gatewayDrafts),
          })
          const json = await res.json().catch(() => null)
          if (!res.ok || !json?.settings) throw new Error(json?.error || `HTTP ${res.status}`)
          setViews(json.settings as OverrideView[])
          setGatewayDrafts({})
        } catch (e) {
          failures.push(`PR 模型与搜索没存上：${e instanceof Error ? e.message : '网络出错'}`)
        }
      }
      if (Object.keys(drafts).length) {
        try {
          const form = new FormData()
          for (const [key, value] of Object.entries(drafts)) form.set(`setting:${key}`, value)
          const result = await saveSettingsAction(null, form)
          if (!result.ok) throw new Error(result.message)
          setDrafts({})
        } catch (e) {
          failures.push(`其他配置没存上：${e instanceof Error ? e.message : '网络出错'}`)
        }
      }
      // Reason: 失败原因写在保存条里,不用 toast——toast 贴在右下角,正好盖住「保存」按钮。
      // 没存上的草稿还留在页面里，改完可以直接再点保存。
      if (failures.length) setSaveError(failures.join('；'))
      else success(`已保存：${changedLabels.join('、')}`)
    })
  }

  const meta = SECTIONS.find(item => item.id === section)!
  const isDirtySection = (id: Section) => id === 'pr'
    ? Object.keys(gatewayDrafts).length > 0
    : Object.keys(drafts).some(key => SETTING_DEFINITIONS.find(def => def.key === key)?.category === id)

  return (
    <div className="space-y-6 px-4 pt-6 sm:px-6 lg:px-8">
      <PanelHeader title="配置管理" description="改完点底部的「保存」，马上生效，不用重启。" />

      <nav aria-label="配置分类" className="pr-scroll flex gap-5 overflow-x-auto border-b pb-3">
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 whitespace-nowrap text-sm transition-colors',
              section === id ? 'font-medium text-foreground underline underline-offset-8' : 'text-muted-foreground hover:text-foreground',
            )}>
            <Icon className="h-3.5 w-3.5" />
            {label}
            {isDirtySection(id) && <span className="pr-status-dot" role="img" aria-label="有没保存的修改" />}
          </button>
        ))}
      </nav>

      <p className="text-muted-foreground text-sm">{meta.description}</p>

      {section === 'sync' && <SyncSourceProbe />}

      <form id="settings-form" autoComplete="off" onSubmit={e => { e.preventDefault(); if (dirty && !saving) save() }}>
        {section === 'pr' ? (
          <PrGatewaySection views={views} error={gatewayError} drafts={gatewayDrafts} disabled={saving}
            onDraft={(key, value) => setGatewayDrafts(prev => withDraft(prev, key, value))} onRetry={loadGateway} />
        ) : SETTING_DEFINITIONS.filter(def => def.category === section).map(def => (
          <SettingField key={def.key} id={def.key} spec={def}
            saved={toSaved(def, settings.find(item => item.key === def.key))}
            draft={drafts[def.key]} disabled={saving}
            onDraft={value => setDrafts(prev => withDraft(prev, def.key, value))} />
        ))}
      </form>

      <div className="pt-6">
        <CollapsibleSection title="导入 / 导出 .env" defaultOpen={false}><EnvTransfer /></CollapsibleSection>
        <SetupDiagnostic />
      </div>

      <div className={cn('sticky bottom-0 -mx-4 border-t px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8', dirty ? 'bg-background' : 'invisible')}
        aria-hidden={!dirty}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 text-sm">
            <p role="status">{dirty && `${changedLabels.length} 处修改还没保存：${changedLabels.join('、')}`}</p>
            {dirty && saveError && (
              <p role="alert" className="mt-1 flex items-center gap-2 text-xs">
                <span className="pr-status-dot pr-status-dot--warn" />{saveError}
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" disabled={!dirty || saving} className="pr-btn"
              onClick={() => { setDrafts({}); setGatewayDrafts({}); setSaveError(null) }}>全部撤销</button>
            <button type="submit" form="settings-form" disabled={!dirty || saving} className="pr-btn pr-btn-primary">
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function withDraft(prev: Drafts, key: string, value: string | undefined): Drafts {
  const next = { ...prev }
  if (value === undefined) delete next[key]
  else next[key] = value
  return next
}

function toSaved(def: SettingDefinition, setting: StoredSetting | undefined): SavedValue {
  const value = setting?.exists ? setting.value : ''
  if (def.kind === 'password') return { value: '', secretTail: value ? value.slice(-4) : undefined }
  // 下拉框没有「空」这个选项，没存过就停在默认值上
  return { value: value || (def.kind === 'select' ? def.defaultValue ?? '' : '') }
}
