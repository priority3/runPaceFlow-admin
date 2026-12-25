'use client'

import { useCallback, useEffect, useState } from 'react'

import { cn } from '@/lib/utils'
import { dayKey, dayText, runStepText, runText, whenText } from '@/lib/humanize'

import { OpenRow, Reveal } from './panel-parts'
import { EmptyState, LoadingState } from './shared'

interface AgentRun {
  id: string
  trigger: string
  status: string
  model: string | null
  lastStep: string | null
  errorMessage: string | null
  createdAt: string | null
  startedAt: string | null
  completedAt: string | null
}

interface Metrics {
  agentRuns: { total: number; byStatus: Record<string, number> }
  reviews: { total: number; byKind: Record<string, number> }
  memories: { byStatus: Record<string, number> }
  facts: { subjectiveFeedback: number; healthDailyMetrics: number }
}

interface RunGroup { key: string; day: string; trigger: string; runs: AgentRun[] }

const FAILED = 'failed'

/** 同一天做的同一件事并成一行;失败的单独成行,不被成功的盖住。 */
function groupRuns(runs: AgentRun[]): RunGroup[] {
  const groups = new Map<string, RunGroup>()
  for (const run of runs) {
    const day = run.createdAt ? dayKey(run.createdAt) : ''
    const key = `${day}|${run.trigger}|${run.status === FAILED ? run.id : 'ok'}`
    const group = groups.get(key)
    if (group) group.runs.push(run)
    else groups.set(key, { key, day, trigger: run.trigger, runs: [run] })
  }
  return [...groups.values()]
}

function secondsTaken(run: AgentRun): string {
  if (!run.startedAt || !run.completedAt) return ''
  const seconds = Math.round((Date.parse(run.completedAt) - Date.parse(run.startedAt)) / 1000)
  return seconds < 1 ? '不到 1 秒' : `用了 ${seconds} 秒`
}

/**
 * 运行情况:先说有没有出错,再说最近忙了什么。
 * 原来的「飞轮」百分比不再展示:「上下文命中」算的其实是有没有身体数据和比赛目标,
 * 跟命中没有关系,摆出来只会误导。
 */
export function PrOpsPanel() {
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [runs, setRuns] = useState<AgentRun[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [metricsRes, runsRes] = await Promise.all([
        fetch('/api/pr/flywheel?days=30', { cache: 'no-store' }),
        fetch('/api/pr/agent-runs?limit=60', { cache: 'no-store' }),
      ])
      if (!runsRes.ok) throw new Error(`HTTP ${runsRes.status}`)
      setRuns((await runsRes.json()).runs ?? [])
      setMetrics(metricsRes.ok ? (await metricsRes.json()).flywheel?.source?.metrics ?? null : null)
      setLoadError(null)
    } catch (e) {
      setLoadError(`运行记录没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  if (loading) return <LoadingState />
  if (loadError) {
    return <EmptyState line={loadError} action={<button type="button" className="pr-btn" onClick={load}>再试一次</button>} />
  }
  if (!runs.length) return <EmptyState line="它还没干过活。同步到运动、收到身体数据或你跟它聊天之后，这里会有记录。" />

  const failed = metrics?.agentRuns.byStatus[FAILED] ?? runs.filter(run => run.status === FAILED).length
  const total = metrics?.agentRuns.total ?? runs.length
  const kinds = metrics?.reviews.byKind ?? {}

  return (
    <div className="pr-read space-y-10">
      <section>
        <p className="pr-lead">
          <span className={cn('pr-status-dot mr-2.5 align-middle', failed > 0 && 'pr-status-dot--warn')} />
          {metrics ? '近 30 天' : '最近'}忙了 {total} 次，{failed ? `${failed} 次没做成` : '都做成了'}。
        </p>
        {metrics && (
          <dl className="pr-facts mt-5">
            <dt>写过的话</dt>
            <dd>
              {metrics.reviews.total
                ? [
                    [kinds.pr_recovery_review, '条晨间反思'],
                    [kinds.pr_activity_review, '条跑后复盘'],
                    [kinds.pr_weekly_review, '份周总结'],
                  ].filter(([count]) => count).map(([count, text]) => `${count} ${text}`).join('，')
                : '还没有'}
            </dd>
            <dt>收到的身体数据</dt>
            <dd>{metrics.facts.healthDailyMetrics} 天</dd>
            <dt>你说过的体感</dt>
            <dd>
              {metrics.facts.subjectiveFeedback
                ? `${metrics.facts.subjectiveFeedback} 次`
                : '还没有。在「它说过的」里点「说说体感」，复盘会更贴近你'}
            </dd>
          </dl>
        )}
      </section>

      <section>
        <h3 className="pr-title mb-1">最近在忙什么</h3>
        {groupRuns(runs).slice(0, 14).map(group => {
          const latest = group.runs[0]
          const isFailed = latest.status === FAILED
          return (
            <OpenRow
              key={group.key}
              end={group.day ? dayText(`${group.day}T12:00:00+08:00`) : undefined}
              summary={(
                <span className="pr-body">
                  {isFailed && <span className="pr-status-dot pr-status-dot--warn mr-2 align-middle" />}
                  {runText(group.trigger)}
                  {group.runs.length > 1 && <span style={{ color: 'var(--pr-muted)' }}> · {group.runs.length} 次</span>}
                  {isFailed && ' · 没做成'}
                </span>
              )}
            >
              <div className="space-y-4">
                {group.runs.map(run => <RunDetail key={run.id} run={run} />)}
              </div>
            </OpenRow>
          )
        })}
      </section>
    </div>
  )
}

function RunDetail({ run }: { run: AgentRun }) {
  return (
    <div>
      <p className="pr-note">
        {[run.createdAt && whenText(run.createdAt), secondsTaken(run), run.model].filter(Boolean).join(' · ')}
      </p>
      {run.status === FAILED && (
        <p className="pr-error mt-1">停在「{runStepText(run.lastStep)}」：{run.errorMessage ?? '没有留下原因'}</p>
      )}
      <Reveal label="它当时看到的资料"><RunContext runId={run.id} /></Reveal>
    </div>
  )
}

/** 排查用的原始数据,点开才去取。 */
function RunContext({ runId }: { runId: string }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    fetch(`/api/pr/context/${runId}`, { cache: 'no-store' })
      .then(async res => {
        if (res.status === 404) return '这次没有存下资料（聊天不存，复盘和反思才存）。'
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        return JSON.stringify(data.context ?? data, null, 2)
      })
      .then(next => { if (alive) setText(next) })
      .catch(e => { if (alive) setText(`没读出来：${e instanceof Error ? e.message : '网络错误'}`) })
    return () => { alive = false }
  }, [runId])
  return <pre className="pr-note scrollbar-subtle max-h-80 overflow-auto whitespace-pre-wrap break-words">{text ?? '读取中…'}</pre>
}
