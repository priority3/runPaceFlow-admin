'use client'

import { useCallback, useEffect, useState } from 'react'

import { dayText, daysUntil, kmText, spaced, whenText } from '@/lib/humanize'
import type { OverviewDay, OverviewTimeline } from '@/lib/overview-days'

import { EmptyState } from './shared'

const SERIES: Array<{ key: 'activities' | 'chats' | 'words' | 'visits'; label: string; unit: string }> = [
  { key: 'activities', label: '运动', unit: '次运动' },
  { key: 'chats', label: '聊天', unit: '句话' },
  { key: 'words', label: 'PR 写的', unit: '条内容' },
  { key: 'visits', label: '主站访问', unit: '次访问' },
]

const noon = (date: string) => `${date}T12:00:00+08:00`

function lastActivityText(activity: OverviewTimeline['latestActivity']): string {
  if (!activity) return '还没有运动记录。'
  const what = `${activity.title} ${kmText(activity.distance)}`
  const ago = -(daysUntil(activity.startTime) ?? 0)
  if (ago === 0) return `今天运动了：${what}。`
  if (ago === 1) return `昨天运动了：${what}。`
  return `上次运动是 ${ago} 天前，${dayText(activity.startTime)}的${what}。`
}

/** 每行按自己的最大值分深浅:访问次数多,不会把「运动」压成看不见。 */
function HeatGrid({ days }: { days: OverviewDay[] }) {
  return (
    <div>
      {SERIES.map(series => {
        const values = days.map(day => day[series.key])
        const max = Math.max(1, ...values)
        const total = values.reduce((a, b) => a + b, 0)
        return (
          <div key={series.key} className="pr-pulse-row mb-2" role="img" aria-label={`近 14 天${series.label}共 ${total} ${series.unit}`}>
            <span className="pr-pulse-label">{series.label}</span>
            <div className="pr-pulse-cells">
              {values.map((value, i) => (
                <span
                  key={days[i].date}
                  className="pr-pulse-cell"
                  title={`${dayText(noon(days[i].date))}：${value ? `${value} ${series.unit}` : '没有'}`}
                  style={{ background: value ? 'var(--pr-text)' : 'var(--pr-line)', opacity: value ? 0.2 + 0.62 * (value / max) : 1 }}
                />
              ))}
            </div>
            <span className="pr-pulse-total">{total}</span>
          </div>
        )
      })}
      {/* 挨着「今天」的那个日期不标,手机上会叠在一起 */}
      <div className="pr-pulse-axis" aria-hidden>
        {days.map((day, i) => <span key={day.date}>{i === days.length - 1 ? '今天' : i % 4 === 0 && i < days.length - 3 ? day.date.slice(5).replace('-', '/') : ''}</span>)}
      </div>
    </div>
  )
}

/** 概览的下半页:最近一次运动、14 天的疏密、每天几句话。 */
export function ActivityPulse() {
  const [data, setData] = useState<OverviewTimeline | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/overview/timeline', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setData(await res.json())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '网络错误')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
    const timer = setInterval(load, 60_000)
    return () => clearInterval(timer)
  }, [load])

  if (!data) {
    if (error) return <EmptyState line={`最近的记录没读出来：${error}`} action={<button type="button" onClick={() => void load()} className="pr-btn">再试一次</button>} />
    return (
      <div className="space-y-3" role="status" aria-label="最近的记录加载中">
        <div className="pr-skeleton h-5 w-72 max-w-full" />
        {[0, 1, 2, 3].map(i => <div key={i} className="pr-skeleton h-3 w-full max-w-xl" />)}
      </div>
    )
  }

  const busyDays = data.days.filter(day => day.lines.length > 0).reverse()

  return (
    <div className="pr-read space-y-10">
      <section>
        <p className="pr-lead">{lastActivityText(data.latestActivity)}</p>
        <p className="pr-note mt-1">
          {data.latestSyncAt ? spaced(`数据${whenText(data.latestSyncAt)}同步过`) : '数据还没同步过'}
          {data.latestChatAt && spaced(`，上次跟 PR 聊天是${whenText(data.latestChatAt)}`)}。
        </p>
        {data.syncError && <p className="pr-error mt-1">最近一次同步没成功：{data.syncError}</p>}
        {data.missing.length > 0 && <p className="pr-error mt-1">{data.missing.join('、')}没读出来，下面会少这部分。</p>}
      </section>

      <section>
        <h3 className="pr-title mb-4">近 14 天</h3>
        <HeatGrid days={data.days} />
        <p className="pr-note mt-3">颜色越深，那天越多。</p>
      </section>

      <section>
        <h3 className="pr-title mb-1">每天发生了什么</h3>
        {busyDays.length === 0 && <p className="pr-note mt-2">这两周还没有记录。</p>}
        {busyDays.map(day => (
          <div key={day.date} className="pr-item grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[8.5rem_1fr]">
            <span className="pr-note pt-0.5">{dayText(noon(day.date))}</span>
            <div>
              {day.lines.map((line, i) => (
                // 运动排在最前,用正文字号;其余是背景信息
                <p key={i} className={i < day.activities ? 'pr-say' : 'pr-body'} style={i < day.activities ? undefined : { color: 'var(--pr-text-2)' }}>{line}</p>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}
