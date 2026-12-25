'use client'

import { useCallback, useEffect, useState } from 'react'

import { dayKey, dayText, minutesText } from '@/lib/humanize'

import { HealthBackfillForm } from './HealthBackfillForm'
import { Columns, Reveal } from './panel-parts'
import { EmptyState, LoadingState } from './shared'

type RecoveryLabel = 'good' | 'okay' | 'poor' | 'unknown'

interface HealthMetric {
  date: string
  sleepMinutes: number | null
  deepSleepMinutes: number | null
  hrv: number | null
  restingHr: number | null
  steps: number | null
  recoveryLabel: RecoveryLabel
}

const RECOVERY_TEXT: Record<RecoveryLabel, string> = { good: '不错', okay: '一般', poor: '偏弱', unknown: '看不出来' }
const DAYS = 14
const DAY_MS = 86_400_000

/** 近 14 天的日期,最后一个是今天。 */
function recentDays(now: number): string[] {
  return Array.from({ length: DAYS }, (_, i) => dayKey(now - (DAYS - 1 - i) * DAY_MS))
}

/** 同一天可能有手表上报和手工补录两条;逐项取第一个有数的。 */
function mergeByDate(metrics: HealthMetric[]): Map<string, HealthMetric> {
  const merged = new Map<string, HealthMetric>()
  for (const metric of metrics) {
    const known = merged.get(metric.date)
    merged.set(metric.date, known ? {
      date: metric.date,
      sleepMinutes: known.sleepMinutes ?? metric.sleepMinutes,
      deepSleepMinutes: known.deepSleepMinutes ?? metric.deepSleepMinutes,
      hrv: known.hrv ?? metric.hrv,
      restingHr: known.restingHr ?? metric.restingHr,
      steps: known.steps ?? metric.steps,
      recoveryLabel: known.recoveryLabel === 'unknown' ? metric.recoveryLabel : known.recoveryLabel,
    } : metric)
  }
  return merged
}

function hasReading(metric: HealthMetric): boolean {
  return [metric.sleepMinutes, metric.hrv, metric.restingHr, metric.steps].some(value => value != null)
}

/** 开头那句话:今天(或最近一次)睡得怎么样、恢复得怎么样。 */
function headline(latest: HealthMetric | undefined, today: string): string {
  if (!latest) return '近 14 天没有收到身体数据。'
  const isToday = latest.date === today
  const day = dayText(`${latest.date}T12:00:00+08:00`)
  const prefix = isToday ? '' : `今天还没收到身体数据，最近一次是${day}：`
  if (latest.sleepMinutes == null) return `${prefix || '今天收到数据了，'}没有睡眠记录，看不出恢复得怎么样。`
  const sleep = `${isToday ? '昨晚' : '那晚'}睡了 ${minutesText(latest.sleepMinutes)}`
  return latest.recoveryLabel === 'unknown' ? `${prefix}${sleep}。` : `${prefix}${sleep}，恢复${RECOVERY_TEXT[latest.recoveryLabel]}。`
}

export function HealthRecoveryPanel() {
  const [metrics, setMetrics] = useState<HealthMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now, setNow] = useState(0)

  const fetchMetrics = useCallback(async () => {
    try {
      const res = await fetch('/api/health/daily?limit=30', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setMetrics((await res.json()).metrics ?? [])
      setLoadError(null)
    } catch (e) {
      setLoadError(`身体数据没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setNow(Date.now())
    setLoading(false)
  }, [])

  useEffect(() => {
    void Promise.resolve().then(fetchMetrics)
  }, [fetchMetrics])

  if (loading) return <LoadingState />
  if (loadError && !metrics.length) {
    return <EmptyState line={loadError} action={<button type="button" className="pr-btn" onClick={fetchMetrics}>再试一次</button>} />
  }

  const days = recentDays(now)
  const byDate = mergeByDate(metrics)
  const recorded = days.map(date => byDate.get(date)).filter((m): m is HealthMetric => !!m && hasReading(m)).reverse()
  const latest = recorded[0]
  const sleeps = recorded.flatMap(m => (m.sleepMinutes == null ? [] : [m.sleepMinutes]))
  const averageSleep = sleeps.length ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null

  return (
    <div className="pr-read">
      {loadError && <p className="pr-error mb-4">{loadError}</p>}
      <p className="pr-lead">{headline(latest, days[DAYS - 1])}</p>

      {latest && (
        <dl className="pr-facts mt-5">
          {latest.restingHr != null && <><dt>静息心率</dt><dd>{latest.restingHr} 次/分</dd></>}
          {latest.hrv != null && <><dt>心率变异</dt><dd>{latest.hrv} 毫秒 <span className="pr-note">跟自己平时比，越高通常恢复得越好</span></dd></>}
          {latest.steps != null && <><dt>步数</dt><dd>{latest.steps.toLocaleString('zh-CN')}</dd></>}
        </dl>
      )}

      <section className="mt-10">
        <h3 className="pr-title">近 14 天的睡眠</h3>
        <p className="pr-note mb-8 mt-1">
          {averageSleep == null
            ? '这两周没有睡眠记录。戴着手表睡觉，第二天就会出现在这里。'
            : `有 ${sleeps.length} 天戴了手表睡觉，平均每晚 ${minutesText(averageSleep)}。圆点是没有记录的日子。`}
        </p>
        <Columns
          label="近 14 天每晚睡眠时长"
          items={days.map((date, i) => {
            const minutes = byDate.get(date)?.sleepMinutes ?? null
            const [, month, day] = date.split('-').map(Number)
            return {
              key: date,
              value: minutes,
              tip: `${dayText(`${date}T12:00:00+08:00`, now)}：${minutes == null ? '没有记录' : minutesText(minutes)}`,
              axis: i === DAYS - 1 ? '今天' : i === 0 || day === 1 ? `${month}/${day}` : String(day),
            }
          })}
        />
      </section>

      <div className="mt-8 flex flex-col items-start gap-2">
        {recorded.length > 0 && (
          <Reveal label="看每天的数字" openLabel="收起每天的数字">
            <div className="overflow-x-auto">
              <table className="min-w-[520px]">
                <thead>
                  <tr>{['日期', '睡眠', '其中深睡', '静息心率', '心率变异', '步数', '恢复'].map(text => <th key={text} className="py-1.5 pr-5 whitespace-nowrap">{text}</th>)}</tr>
                </thead>
                <tbody>
                  {recorded.map(m => (
                    <tr key={m.date}>
                      <td className="py-2 pr-5 whitespace-nowrap">{dayText(`${m.date}T12:00:00+08:00`, now)}</td>
                      <td className="py-2 pr-5 whitespace-nowrap">{m.sleepMinutes == null ? '' : minutesText(m.sleepMinutes)}</td>
                      <td className="py-2 pr-5 whitespace-nowrap">{m.deepSleepMinutes == null ? '' : minutesText(m.deepSleepMinutes)}</td>
                      <td className="py-2 pr-5">{m.restingHr ?? ''}</td>
                      <td className="py-2 pr-5">{m.hrv ?? ''}</td>
                      <td className="py-2 pr-5">{m.steps?.toLocaleString('zh-CN') ?? ''}</td>
                      <td className="py-2 whitespace-nowrap">{m.recoveryLabel === 'unknown' ? '' : RECOVERY_TEXT[m.recoveryLabel]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        )}
        <Reveal label="手工补一天" openLabel="不补了">
          <HealthBackfillForm today={days[DAYS - 1]} onSaved={fetchMetrics} />
        </Reveal>
      </div>
    </div>
  )
}
