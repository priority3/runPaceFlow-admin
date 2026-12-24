'use client'

import { useState } from 'react'

import { useToast } from '@/components/ui/toast'

const EMPTY = { hours: '', minutes: '', restingHr: '', hrv: '' }

/** 手表漏报时手工补一天。睡眠按几小时几分填,不用自己换算成分钟。 */
export function HealthBackfillForm({ today, onSaved }: { today: string; onSaved: () => Promise<void> }) {
  const { success, error: toastError } = useToast()
  const [date, setDate] = useState(today)
  const [draft, setDraft] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const filled = Object.values(draft).some(value => value !== '')

  async function save() {
    setSaving(true)
    const hasSleep = draft.hours !== '' || draft.minutes !== ''
    try {
      const res = await fetch('/api/health/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 只带填了的项:没填的不传,接口会保留那天已有的数
        body: JSON.stringify({
          date,
          source: 'dashboard',
          ...(hasSleep ? { sleepMinutes: Number(draft.hours || 0) * 60 + Number(draft.minutes || 0) } : {}),
          ...(draft.restingHr ? { restingHr: Number(draft.restingHr) } : {}),
          ...(draft.hrv ? { hrv: Number(draft.hrv) } : {}),
        }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null
        throw new Error(data?.message ?? `HTTP ${res.status}`)
      }
      success('补上了')
      setDraft(EMPTY)
      await onSaved()
    } catch (e) {
      toastError(`没补上：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setSaving(false)
  }

  const number = (key: keyof typeof EMPTY, label: string, max: number) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={max}
      aria-label={label}
      value={draft[key]}
      onChange={event => setDraft(prev => ({ ...prev, [key]: event.target.value }))}
      className="pr-field h-9 w-20 px-3 text-sm outline-none"
    />
  )

  return (
    <form className="space-y-3 text-sm" onSubmit={event => { event.preventDefault(); void save() }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="pr-note w-16">哪一天</span>
        <input type="date" max={today} required aria-label="哪一天" value={date} onChange={event => setDate(event.target.value)} className="pr-field h-9 px-3 text-sm outline-none" />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="pr-note w-16">睡了</span>
        {number('hours', '睡眠小时', 23)} 小时 {number('minutes', '睡眠分钟', 59)} 分
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="pr-note w-16">静息心率</span>
        {number('restingHr', '静息心率', 200)} 次/分
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="pr-note w-16">心率变异</span>
        {number('hrv', '心率变异', 300)} 毫秒
      </div>
      <button type="submit" disabled={saving || !filled} className="pr-btn pr-btn-primary">{saving ? '保存中' : '补上'}</button>
    </form>
  )
}
