'use client'

import { useState } from 'react'

import { spaced, whenText } from '@/lib/humanize'
import { describeSchedule } from '@/lib/schedule-text'

import { Reveal, Switch } from './panel-parts'
import { ScheduleEditor } from './ScheduleEditor'

export interface Task {
  /** `admin:sync` / `pr:weekly_review`:两个服务的任务 id 有重名,前缀区分归谁。 */
  key: string
  title: string
  what?: string
  cron: string
  enabled: boolean
  nextAt?: string
  /** 改过时间才有:默认的 cron,用来「改回默认」。 */
  resetTo?: string
  /** 新的在前。 */
  history: Array<{ at: string; ok: boolean; text: string }>
}

/** 一项任务:做什么、什么时候、上次怎么样。改时间和历史点开才出现。 */
export function TaskRow({ task, paused, saving, runLabel, runDisabled, runResult, onRun, onToggle, onReschedule }: {
  task: Task
  /** 开关开着也不会跑(PR 的总开关关了)。 */
  paused: boolean
  saving: boolean
  runLabel?: string
  runDisabled: boolean
  runResult?: { ok: boolean; text: string }
  onRun: () => void
  onToggle: (enabled: boolean) => void
  onReschedule: (cron: string | null) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const last = task.history[0]

  return (
    <div className="pr-item flex gap-4 py-4">
      <div className="pt-0.5">
        <Switch checked={task.enabled} disabled={saving} label={`${task.title}：${task.enabled ? '开着' : '停着'}`} onChange={onToggle} />
      </div>
      <div className="min-w-0 flex-1" style={paused ? { color: 'var(--pr-text-2)' } : undefined}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <p className="pr-say">{task.title}</p>
          <p className="pr-note" style={{ color: 'var(--pr-text)' }}>{!task.enabled ? '停着' : paused ? '总开关关着，不会跑' : describeSchedule(task.cron)}</p>
        </div>
        {task.what && <p className="pr-note">{task.what}</p>}

        <p className={last && !last.ok ? 'pr-error mt-1' : 'pr-note mt-1'}>
          {last ? `${spaced(`上次${whenText(last.at)}`)}，${last.text}` : '还没跑过'}
        </p>
        {runResult && <p className={runResult.ok ? 'pr-note mt-1' : 'pr-error mt-1'} role="status">刚才手动：{runResult.text}</p>}

        <div className="mt-1.5 flex flex-wrap items-start gap-x-5 gap-y-1">
          {runLabel && <button type="button" onClick={onRun} disabled={runDisabled} className="pr-link">{runLabel}</button>}
          <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className="pr-link">{editing ? '不改了' : '改时间'}</button>
          {task.history.length > 1 && (
            <Reveal label="以前几次" openLabel="收起以前几次">
              <ul className="pr-note space-y-1">
                {task.history.map(run => (
                  <li key={run.at} style={run.ok ? undefined : { color: 'var(--pr-danger)' }}>{whenText(run.at)}，{run.text}</li>
                ))}
              </ul>
            </Reveal>
          )}
        </div>

        {editing && (
          <div className="mt-3">
            <ScheduleEditor
              cron={task.cron}
              saving={saving}
              resetTo={task.resetTo}
              onSave={async cron => { if (await onReschedule(cron)) setEditing(false) }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
