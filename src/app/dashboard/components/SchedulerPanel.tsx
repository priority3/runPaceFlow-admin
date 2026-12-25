'use client'

import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { ADMIN_JOBS, jobOutcome, manualRunText, PR_JOBS } from '@/lib/humanize'
import { cn } from '@/lib/utils'

import { LoadingState, PanelHeader } from './shared'
import { TaskRow, type Task } from './TaskRow'

/** 本服务的任务(/api/scheduler)。 */
interface AdminJob {
  id: string
  name: string
  cronExpression: string
  enabled: boolean
  lastRunAt: string | null
  lastResult: string | null
}

/** PR 的任务由 pr-agent 执行和保存,这里只经 /api/pr/jobs 读写。 */
interface PrJob {
  id: string
  name: string
  cronExpression: string
  cronSource: 'db' | 'env' | 'default'
  defaultCron: string
  enabled: boolean
  nextRunAt: number | null
  runs: Array<{ startedAt: number; ok: boolean; message: string | null }>
}

/** 这些和你的运动、聊天直接相关,放前面;其余是维护性质的,放后面。 */
const ABOUT_YOU = ['admin:sync', 'admin:insights', 'pr:pr_daily_review', 'pr:review_catch_up', 'pr:weekly_review', 'pr:friend_diary']

/** 能手动跑一次的任务 → /api/cron 的 action。 */
const RUN_NOW: Record<string, { action: string; label: string; busy: string }> = {
  'admin:sync': { action: 'sync', label: '现在同步', busy: '同步中…' },
  'admin:insights': { action: 'insights', label: '现在写', busy: '正在写…' },
}

const isoFromSeconds = (seconds: number) => new Date(seconds * 1000).toISOString()

function fromAdmin(job: AdminJob): Task {
  const copy = ADMIN_JOBS[job.id]
  const outcome = jobOutcome(job.lastResult)
  return {
    key: `admin:${job.id}`,
    title: copy?.title ?? job.name,
    what: copy?.what,
    cron: job.cronExpression,
    enabled: job.enabled,
    history: job.lastRunAt ? [{ at: job.lastRunAt, ok: outcome?.ok ?? true, text: outcome?.text ?? '跑过了' }] : [],
  }
}

function fromPr(job: PrJob): Task {
  const copy = PR_JOBS[job.id]
  return {
    key: `pr:${job.id}`,
    title: copy?.title ?? job.name,
    what: copy?.what,
    cron: job.cronExpression,
    enabled: job.enabled,
    nextAt: job.nextRunAt ? isoFromSeconds(job.nextRunAt) : undefined,
    resetTo: job.cronSource === 'db' ? job.defaultCron : undefined,
    history: job.runs.map(run => ({
      at: isoFromSeconds(run.startedAt),
      ok: run.ok,
      text: run.ok ? (run.message && run.message !== 'ok' ? run.message : '成功') : `失败：${run.message ?? '没有留下原因'}`,
    })),
  }
}

/**
 * 任务调度:先说有没有哪项没跑成,再列每项「做什么、什么时候做、上次怎么样」。
 * 本服务和 pr-agent 的任务并成一张表 —— 谁来执行是实现细节,看的人不需要先分清。
 */
export function SchedulerPanel() {
  const { success, error: toastError, info } = useToast()
  const [tasks, setTasks] = useState<Task[]>([])
  const [prStopped, setPrStopped] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string }>>({})

  const load = useCallback(async () => {
    const [admin, pr] = await Promise.allSettled([readJson('/api/scheduler'), readJson('/api/pr/jobs')])
    // 两边各自失败各自说,一边读不到不影响另一边
    setTasks([
      ...(admin.status === 'fulfilled' ? (admin.value.jobs as AdminJob[]).map(fromAdmin) : []),
      ...(pr.status === 'fulfilled' ? (pr.value.jobs as PrJob[]).map(fromPr) : []),
    ])
    setPrStopped(pr.status === 'fulfilled' && Boolean(pr.value.schedulerDisabled))
    setProblems([
      ...(admin.status === 'rejected' ? [`数据同步这边的任务没读出来：${String(admin.reason?.message ?? admin.reason)}`] : []),
      ...(pr.status === 'rejected' ? [`PR 的任务没读出来：${String(pr.reason?.message ?? pr.reason)}。只是这里看不到，不代表没在跑。`] : []),
    ])
    setLoading(false)
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  async function change(task: Task, patch: { cronExpression?: string | null; enabled?: boolean }, done: string): Promise<boolean> {
    setSaving(task.key)
    const [owner, id] = task.key.split(':')
    let ok = false
    try {
      const res = await fetch(owner === 'pr' ? `/api/pr/jobs/${id}` : '/api/scheduler', {
        method: owner === 'pr' ? 'PATCH' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(owner === 'pr' ? patch : { id, ...patch }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(data?.error ?? `HTTP ${res.status}`)
      }
      ok = true
      success(`${task.title}：${done}`)
      await load()
    } catch (e) {
      toastError(`${task.title}：没改成，${e instanceof Error ? e.message : '网络错误'}`)
    }
    setSaving(null)
    return ok
  }

  /**
   * 手动跑一次。接口要等任务做完才返回:Keep 同步要拉详情、再逐条写复盘,实测能跑 40 秒以上。
   * 所以点下去立刻变成进行中并锁住按钮,免得以为没反应又点一次、同时跑两份。
   */
  async function runNow(task: Task) {
    const run = RUN_NOW[task.key]
    if (running || !run) return
    setRunning(task.key)
    setResults(({ [task.key]: _, ...rest }) => rest)
    try {
      const res = await fetch('/api/cron', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: run.action }),
        // Reason: 反向代理约 100 秒会掐断空闲连接;150 秒还没回就提示「仍在跑」,断开不会中止服务端的任务。
        signal: AbortSignal.timeout(150_000),
      })
      const data = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; error?: string }
      const ok = res.ok && data.success !== false
      const text = manualRunText(data.error || data.message || (res.ok ? '做完了' : `HTTP ${res.status}`))
      setResults(prev => ({ ...prev, [task.key]: { ok, text } }))
      if (ok) success(text)
      else toastError(`${task.title}没做成：${text}`)
      await load()
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
      const text = timedOut ? '时间有点长，还在后台继续跑，过会儿刷新看结果' : `没发出去：${e instanceof Error ? e.message : '网络错误'}`
      setResults(prev => ({ ...prev, [task.key]: { ok: timedOut, text } }))
      if (timedOut) info(text)
      else toastError(text)
    }
    setRunning(null)
  }

  if (loading) return <LoadingState />

  const isRunning = (task: Task) => task.enabled && !(prStopped && task.key.startsWith('pr:'))
  const failed = tasks.filter(task => isRunning(task) && task.history[0] && !task.history[0].ok)
  const stopped = tasks.filter(task => !task.enabled).length
  const aboutYou = ABOUT_YOU.flatMap(key => tasks.find(task => task.key === key) ?? [])
  const upkeep = tasks.filter(task => !ABOUT_YOU.includes(task.key))

  const list = (title: string, items: Task[]) => items.length > 0 && (
    <section>
      <h3 className="pr-label mb-1">{title}</h3>
      {items.map(task => (
        <TaskRow
          key={task.key}
          task={task}
          paused={!isRunning(task)}
          saving={saving === task.key}
          runLabel={RUN_NOW[task.key] && (running === task.key ? RUN_NOW[task.key].busy : RUN_NOW[task.key].label)}
          runDisabled={running !== null}
          runResult={results[task.key]}
          onRun={() => void runNow(task)}
          onToggle={enabled => void change(task, { enabled }, enabled ? '开了' : '停了')}
          onReschedule={cron => change(task, { cronExpression: cron }, '时间改好了，马上生效')}
        />
      ))}
    </section>
  )

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="任务调度" description="到点自动做的事，时间都按北京时间" />
      <div className="pr-read space-y-10">
        <div>
          {tasks.length > 0 && (
            <p className="pr-lead">
              <span className={cn('pr-status-dot mr-2.5 align-middle', (failed.length > 0 || prStopped) && 'pr-status-dot--warn')} />
              {failed.length > 0
                ? `「${failed.map(task => task.title).join('」「')}」上次没做成。`
                : `${tasks.filter(isRunning).length} 项在按时跑${stopped ? `，${stopped} 项停着` : ''}。`}
            </p>
          )}
          {prStopped && <p className="pr-note mt-2">PR 的定时总开关关着（PR_SCHEDULER=off），它的几项到点也不会做，改时间也没用。</p>}
          {problems.map(problem => <p key={problem} className="pr-error mt-2">{problem}</p>)}
          {problems.length > 0 && <button type="button" onClick={() => void load()} className="pr-btn mt-3">再试一次</button>}
        </div>
        {list('跟你有关的', aboutYou)}
        {list('后台自己打理的', upkeep)}
      </div>
    </div>
  )
}

async function readJson(url: string) {
  const res = await fetch(url, { cache: 'no-store' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}
