'use client'

import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayText, daysUntil, kmText, minutesText } from '@/lib/humanize'

import { Reveal } from './panel-parts'

interface RaceGoal {
  id: string
  name: string
  raceDate: string
  distanceMeters: number
  targetTimeSec: number | null
  notes: string | null
}

const DISTANCES = [
  { label: '5 公里', meters: 5000 },
  { label: '10 公里', meters: 10_000 },
  { label: '半马', meters: 21_097.5 },
  { label: '全马', meters: 42_195 },
]

function countdown(raceDate: string): string {
  const days = daysUntil(raceDate)
  if (days == null) return '日期未知'
  if (days < 0) return '已经比完了'
  if (days === 0) return '就是今天'
  return `还有 ${days} 天`
}

const distanceText = (meters: number) => DISTANCES.find(item => Math.abs(item.meters - meters) < 1)?.label ?? kmText(meters)

/** 想参加的比赛。PR 排计划、提醒恢复时都会看这里。 */
export function RaceGoalsSection() {
  const { success, error: toastError } = useToast()
  const [goals, setGoals] = useState<RaceGoal[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/race-goals?status=active', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setGoals((await res.json()).goals ?? [])
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '网络错误')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  async function remove(goal: RaceGoal) {
    try {
      const res = await fetch(`/api/race-goals/${goal.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      success(`「${goal.name}」去掉了`)
      await load()
    } catch (e) {
      toastError(`没去掉：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setRemoving(null)
  }

  return (
    <section>
      <h3 className="pr-title">想参加的比赛</h3>
      {loadError && <p className="pr-error mt-2">比赛没读出来：{loadError} <button type="button" onClick={() => void load()} className="pr-link ml-2">再试一次</button></p>}
      {goals?.length === 0 && !loadError && <p className="pr-note mt-2">还没有。加上之后，PR 会按比赛日期安排训练，也会提醒你休息。</p>}
      {goals?.map(goal => (
        <div key={goal.id} className="pr-item flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
          <div className="min-w-0 flex-1 basis-64">
            <p className="pr-say">{goal.name}</p>
            <p className="pr-note">
              {[dayText(goal.raceDate), distanceText(goal.distanceMeters), goal.targetTimeSec ? `想跑进 ${minutesText(goal.targetTimeSec / 60)}` : '完赛就好'].join(' · ')}
            </p>
            {goal.notes && <p className="pr-note">{goal.notes}</p>}
          </div>
          <span className="pr-note" style={{ color: 'var(--pr-text)' }}>{countdown(goal.raceDate)}</span>
          {removing === goal.id ? (
            <span className="inline-flex gap-4">
              <button type="button" onClick={() => void remove(goal)} className="pr-link pr-link--danger">确定去掉</button>
              <button type="button" onClick={() => setRemoving(null)} className="pr-link">留着</button>
            </span>
          ) : <button type="button" onClick={() => setRemoving(goal.id)} className="pr-link">去掉</button>}
        </div>
      ))}
      <div className="mt-3">
        {/* 换 key 让表单在保存后收起并清空 */}
        <Reveal key={formKey} label="加一场比赛" openLabel="先不加">
          <RaceGoalForm onSaved={async () => { setFormKey(key => key + 1); await load() }} />
        </Reveal>
      </div>
    </section>
  )
}

function RaceGoalForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { success, error: toastError } = useToast()
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [meters, setMeters] = useState<number | 'other'>(DISTANCES[2].meters)
  const [otherKm, setOtherKm] = useState('')
  const [timed, setTimed] = useState(false)
  const [hours, setHours] = useState('')
  const [minutes, setMinutes] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const distance = meters === 'other' ? Number(otherKm) * 1000 : meters
  const targetSec = timed ? Number(hours || 0) * 3600 + Number(minutes || 0) * 60 : 0
  const ready = Boolean(name.trim() && date && distance > 0 && (!timed || targetSec > 0))

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/race-goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          raceDate: date,
          distanceMeters: distance,
          // participate 是 pr-agent 建比赛时用的写法,表示完赛就好
          targetType: timed ? 'time' : 'participate',
          targetTimeSec: timed ? targetSec : null,
          notes: notes.trim() || null,
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      success(`「${name.trim()}」加上了`)
      await onSaved()
    } catch (e) {
      toastError(`没加上：${e instanceof Error ? e.message : '网络错误'}`)
      setSaving(false)
    }
  }

  return (
    <form className="space-y-3 text-sm" onSubmit={event => { event.preventDefault(); if (ready) void save() }}>
      <div className="flex flex-wrap gap-2">
        <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="比赛名字" aria-label="比赛名字" className="pr-field h-9 min-w-0 flex-1 basis-56 px-3 outline-none" />
        <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="比赛日期" className="pr-field h-9 px-3 outline-none" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="距离">
        {DISTANCES.map(item => (
          <button key={item.label} type="button" aria-pressed={meters === item.meters} onClick={() => setMeters(item.meters)} className="pr-choice">{item.label}</button>
        ))}
        <button type="button" aria-pressed={meters === 'other'} onClick={() => setMeters('other')} className="pr-choice">其他</button>
        {meters === 'other' && (
          <span className="flex items-center gap-2 pl-1">
            <input type="number" min={0.1} step="any" value={otherKm} onChange={e => setOtherKm(e.target.value)} aria-label="多少公里" className="pr-field h-9 w-24 px-3 outline-none" /> 公里
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="目标">
        <button type="button" aria-pressed={!timed} onClick={() => setTimed(false)} className="pr-choice">完赛就好</button>
        <button type="button" aria-pressed={timed} onClick={() => setTimed(true)} className="pr-choice">想跑进某个时间</button>
        {timed && (
          <span className="flex items-center gap-2 pl-1">
            <input type="number" min={0} max={99} value={hours} onChange={e => setHours(e.target.value)} aria-label="目标小时" className="pr-field h-9 w-16 px-3 outline-none" /> 小时
            <input type="number" min={0} max={59} value={minutes} onChange={e => setMinutes(e.target.value)} aria-label="目标分钟" className="pr-field h-9 w-16 px-3 outline-none" /> 分
          </span>
        )}
      </div>
      <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="备注（可以不填）" aria-label="备注" className="pr-field h-9 w-full px-3 outline-none" />
      <button type="submit" disabled={saving || !ready} className="pr-btn pr-btn-primary">{saving ? '保存中' : '加上'}</button>
    </form>
  )
}
