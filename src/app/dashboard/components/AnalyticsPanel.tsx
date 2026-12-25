'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { pageText } from '@/lib/humanize'
import type { VisitStats } from '@/lib/visit-stats'
import { countryText, deviceTypeText, visitLead } from '@/lib/visit-text'

import { ExportMenu } from './ExportMenu'
import { Tabs, useActivityNames } from './panel-parts'
import { EmptyState, LoadingState, PanelHeader } from './shared'
import { VisitOverview } from './VisitOverview'
import { VisitPages } from './VisitPages'
import { VisitPeople } from './VisitPeople'
import { VisitSpeed } from './VisitSpeed'

const RANGES = [7, 14, 30, 90]
type Section = 'overview' | 'pages' | 'people' | 'speed'

/** 现在正在看的人,有才显示。 */
function OnlineNow({ online }: { online: VisitStats['online'] }) {
  const names = useActivityNames()
  if (!online.length) return null
  return (
    <p className="pr-note mt-2">
      <span className="pr-status-dot pr-status-dot--live mr-2" />
      现在有 {online.length} 个人在看：
      {online.slice(0, 3).map(visitor => {
        const who = [visitor.country && countryText(visitor.country), visitor.device && deviceTypeText(visitor.device)].filter(Boolean).join('，')
        return pageText(visitor.path, names) + (who ? `（${who}）` : '')
      }).join('、')}
      {online.length > 3 && '等'}
    </p>
  )
}

export function AnalyticsPanel() {
  const [stats, setStats] = useState<VisitStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [days, setDays] = useState(30)
  const [section, setSection] = useState<Section>('overview')
  const latest = useRef(0)

  const load = useCallback(async () => {
    // Reason: 连点几个范围时,先发的请求可能后到;只认最后一次,免得标着 90 天却显示 7 天的数。
    const ticket = ++latest.current
    try {
      const res = await fetch(`/api/analytics/visits?days=${days}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const next: VisitStats = await res.json()
      if (ticket !== latest.current) return
      setStats(next)
      setError(null)
    } catch (e) {
      if (ticket === latest.current) setError(e instanceof Error ? e.message : '网络错误')
    }
  }, [days])

  useEffect(() => {
    void Promise.resolve().then(load)
    const timer = setInterval(load, 60_000)
    return () => clearInterval(timer)
  }, [load])

  if (!stats) {
    if (!error) return <LoadingState />
    return (
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <PanelHeader title="访问分析" />
        <EmptyState line={`访问数据没读出来：${error}`} action={<button type="button" onClick={() => void load()} className="pr-btn">再试一次</button>} />
      </div>
    )
  }

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="访问分析" description="谁来看过主站，看了什么" action={<ExportMenu days={days} />} />
      <div className="pr-read">
        <p className="pr-lead">{visitLead(stats)}</p>
        <OnlineNow online={stats.online} />
        {error && <p className="pr-error mt-2">刚才没刷新成功：{error}。下面是之前的数据。</p>}
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="时间范围">
          {RANGES.map(range => (
            <button key={range} type="button" className="pr-choice" aria-pressed={days === range} onClick={() => setDays(range)}>
              {range} 天
            </button>
          ))}
        </div>
        <div className="mb-8 mt-6">
          <Tabs<Section>
            label="访问分析的分区"
            value={section}
            onChange={setSection}
            tabs={[
              { id: 'overview', label: '概况' },
              { id: 'pages', label: '看了什么' },
              { id: 'people', label: '谁在看' },
              { id: 'speed', label: '速度和报错', count: stats.errors.total },
            ]}
          />
        </div>
        {section === 'overview' && <VisitOverview stats={stats} onOpenSpeed={() => setSection('speed')} />}
        {section === 'pages' && <VisitPages stats={stats} />}
        {section === 'people' && <VisitPeople stats={stats} />}
        {section === 'speed' && <VisitSpeed stats={stats} />}
      </div>
    </div>
  )
}
