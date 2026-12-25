'use client'

import type { MonitorData } from '@/lib/monitor'

import { MonitorOverview } from './MonitorOverview'
import { EmptyState, LoadingState, PanelHeader } from './shared'

export function MonitorPanel({ monitor, loading, onRetry }: {
  monitor: MonitorData | null
  loading: boolean
  onRetry: () => void
}) {
  if (!monitor && loading) return <LoadingState />

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="系统监控" description="网站和后台还好不好，每 30 秒看一次" />
      {monitor
        ? <MonitorOverview data={monitor} />
        : <EmptyState line="监控数据没读出来。" action={<button type="button" onClick={onRetry} className="pr-btn">再试一次</button>} />}
    </div>
  )
}
