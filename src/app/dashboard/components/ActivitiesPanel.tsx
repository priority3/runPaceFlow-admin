'use client'

import type { ActivityStats } from '@/lib/activity/dashboard-stats'
import { kmText, minutesText } from '@/lib/humanize'

import { LifeNotesSection } from './LifeNotesSection'
import { RaceGoalsSection } from './RaceGoalsSection'
import { EmptyState, LoadingState, PanelHeader } from './shared'

const amount = (data: { activities: number; distance: number }, none = '还没动') =>
  data.activities ? `${data.activities} 次，${kmText(data.distance)}` : none

/**
 * 运动数据只管「运动」:动了多少、想参加的比赛、随手记。
 * PR 的记忆、复盘、恢复都在「PR 伙伴」。
 * 不再显示总的平均配速:跑步和骑行混在一起平均,算出来的数没有意义。
 */
export function ActivitiesPanel({ stats, loading, onOpenPr }: {
  stats: ActivityStats | null
  loading: boolean
  onOpenPr: () => void
}) {
  if (loading) return <LoadingState />

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="运动数据" description="动了多少，接下来想参加什么" />
      <div className="pr-read space-y-12">
        {stats ? (
          <section>
            <p className="pr-lead">
              一共运动 {stats.total.activities} 次，{kmText(stats.total.distance)}，花了 {minutesText(Math.round(stats.total.duration / 3600) * 60)}。
            </p>
            <dl className="pr-facts mt-5">
              <dt>这周</dt><dd>{amount(stats.thisWeek)}</dd>
              <dt>上周</dt><dd>{amount(stats.lastWeek, '没动')}</dd>
              <dt>这个月</dt><dd>{amount(stats.thisMonth)}</dd>
              <dt>一共跑步</dt><dd>{amount(stats.byType.running.total)}</dd>
              <dt>一共骑行</dt><dd>{amount(stats.byType.cycling.total)}</dd>
            </dl>
          </section>
        ) : <EmptyState line="运动统计没读出来，稍后会自动再试。" />}

        <RaceGoalsSection />
        <LifeNotesSection />

        <p className="pr-note">
          每次运动的复盘、睡眠和恢复在 PR 伙伴里。
          <button type="button" onClick={onOpenPr} className="pr-link ml-2">去看看</button>
        </p>
      </div>
    </div>
  )
}
