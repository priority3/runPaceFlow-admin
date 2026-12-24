'use client'

import { useState } from 'react'

import { buildCron, describeSchedule, parseSchedule, WEEKDAYS, type Schedule } from '@/lib/schedule-text'

const KINDS: Array<{ id: Schedule['kind']; label: string }> = [
  { id: 'daily', label: '每天' },
  { id: 'weekly', label: '每周' },
  { id: 'hourly', label: '每小时' },
  { id: 'minutes', label: '每隔几分钟' },
  { id: 'custom', label: '自定义' },
]
/** 只给能整除一小时的间隔,别的写法在整点前后不均匀。 */
const MINUTE_STEPS = [5, 10, 15, 20, 30]

const pad = (n: number) => String(n).padStart(2, '0')

/** 换一种周期时,尽量沿用已经选好的钟点。 */
function switchKind(from: Schedule, kind: Schedule['kind'], cron: string): Schedule {
  const hour = 'hour' in from ? from.hour : 9
  const minute = 'minute' in from ? from.minute : 0
  switch (kind) {
    case 'daily': return { kind, hour, minute }
    case 'weekly': return { kind, weekday: 0, hour, minute }
    case 'hourly': return { kind, minute }
    case 'minutes': return { kind, every: 30 }
    case 'custom': return { kind, expression: cron }
  }
}

/** 选「每天几点」来改执行时间;选不出来的才写 cron。 */
export function ScheduleEditor({ cron, saving, resetTo, onSave }: {
  cron: string
  saving: boolean
  resetTo?: string
  onSave: (cron: string | null) => void
}) {
  const [schedule, setSchedule] = useState<Schedule>(() => parseSchedule(cron))
  const next = buildCron(schedule)

  const clock = (value: { hour: number; minute: number }) => (
    <input
      type="time"
      required
      aria-label="几点"
      value={`${pad(value.hour)}:${pad(value.minute)}`}
      onChange={event => {
        const [hour, minute] = event.target.value.split(':').map(Number)
        // 清空输入框时浏览器给的是空串,此时保持原值
        if (Number.isInteger(hour) && Number.isInteger(minute)) setSchedule(prev => ({ ...prev, hour, minute } as Schedule))
      }}
      className="pr-field h-9 px-3 text-sm outline-none"
    />
  )

  return (
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); onSave(next) }}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="多久一次">
        {KINDS.map(item => (
          <button key={item.id} type="button" aria-pressed={schedule.kind === item.id} onClick={() => setSchedule(switchKind(schedule, item.id, next))} className="pr-choice">
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {schedule.kind === 'daily' && clock(schedule)}
        {schedule.kind === 'weekly' && (
          <>
            <select
              aria-label="周几"
              value={schedule.weekday}
              onChange={event => setSchedule({ ...schedule, weekday: Number(event.target.value) })}
              className="pr-field h-9 px-3 text-sm outline-none"
            >
              {WEEKDAYS.map((label, i) => <option key={label} value={i}>{label}</option>)}
            </select>
            {clock(schedule)}
          </>
        )}
        {schedule.kind === 'hourly' && (
          <>
            每小时第
            <input
              type="number" min={0} max={59} required aria-label="第几分钟" value={schedule.minute}
              onChange={event => setSchedule({ kind: 'hourly', minute: Math.min(59, Math.max(0, Math.trunc(Number(event.target.value)) || 0)) })}
              className="pr-field h-9 w-20 px-3 text-sm outline-none"
            />
            分钟，0 就是整点
          </>
        )}
        {schedule.kind === 'minutes' && MINUTE_STEPS.map(every => (
          <button key={every} type="button" aria-pressed={schedule.every === every} onClick={() => setSchedule({ kind: 'minutes', every })} className="pr-choice">
            {every} 分钟
          </button>
        ))}
        {schedule.kind === 'custom' && (
          <input
            value={schedule.expression}
            onChange={event => setSchedule({ kind: 'custom', expression: event.target.value })}
            spellCheck={false}
            required
            aria-label="cron 表达式"
            placeholder="分 时 日 月 周，如 0 9 * * 1"
            className="pr-field h-9 w-64 max-w-full px-3 font-mono text-xs outline-none"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={saving || !next || next === cron} className="pr-btn pr-btn-primary">
          {saving ? '保存中' : next && next !== cron ? `改成${describeSchedule(next)}` : '改时间'}
        </button>
        {resetTo && (
          <button type="button" disabled={saving} onClick={() => onSave(null)} className="pr-link">改回默认的{describeSchedule(resetTo)}</button>
        )}
      </div>
    </form>
  )
}
