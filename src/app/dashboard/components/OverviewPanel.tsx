'use client'

import type { ActivityStats } from '@/lib/activity/dashboard-stats'
import { kmText } from '@/lib/humanize'

import { ActivityPulse } from './ActivityPulse'
import { LoadingState, PanelHeader } from './shared'

/** 概览只回答两件事:最近动了多少、这些天发生了什么。服务在不在线归「系统监控」。 */
export function OverviewPanel({ stats, loading }: { stats: ActivityStats | null; loading: boolean }) {
  if (loading) return <LoadingState />

  const cells = stats ? [
    { label: '这周', distance: stats.thisWeek.distance, count: stats.thisWeek.activities },
    { label: '上周', distance: stats.lastWeek.distance, count: stats.lastWeek.activities },
    { label: '这个月', distance: stats.thisMonth.distance, count: stats.thisMonth.activities },
    { label: '一共', distance: stats.total.distance, count: stats.total.activities },
  ] : []

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="概览" description="最近动了多少，这些天发生了什么" />
      <div className="pr-read mb-10 grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4">
        {cells.map(cell => (
          <div key={cell.label}>
            <p className="pr-kpi-label">{cell.label}</p>
            {cell.count > 0 ? (
              <>
                <p className="pr-kpi mt-1">{kmText(cell.distance).replace(' 公里', '')}<span className="ml-1 text-sm font-normal">公里</span></p>
                <p className="pr-note mt-1">{cell.count} 次</p>
              </>
            ) : <p className="pr-say mt-2" style={{ color: 'var(--pr-text-2)' }}>{cell.label === '上周' ? '没动' : '还没动'}</p>}
          </div>
        ))}
      </div>
      <ActivityPulse />
    </div>
  )
}
