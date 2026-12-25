'use client'

import { dayText } from '@/lib/humanize'
import type { VisitStats } from '@/lib/visit-stats'
import { depthLines, loadText } from '@/lib/visit-text'

import { Columns } from './panel-parts'

/** 日期标签只标大约五个,多了挤在一起。 */
function axisLabels(dates: string[]): (index: number) => string {
  const step = Math.ceil(dates.length / 5)
  return index => {
    if (index === dates.length - 1) return '今天'
    const fromEnd = dates.length - 1 - index
    return fromEnd % step === 0 ? dates[index].slice(5).replace('-', '/') : ''
  }
}

/** 概况:每天来了多少、看得深不深、有没有要处理的事。 */
export function VisitOverview({ stats, onOpenSpeed }: { stats: VisitStats; onOpenSpeed: () => void }) {
  const axis = axisLabels(stats.daily.map(day => day.date))
  const slow = stats.load && stats.load.slowMs > 3000 ? stats.load : null
  return (
    <div className="space-y-10">
      <section>
        <h3 className="pr-title mb-4">每天看了多少次</h3>
        <Columns
          label={`近 ${stats.days} 天每天的访问次数`}
          items={stats.daily.map((day, i) => ({
            key: day.date,
            value: day.views,
            tip: `${dayText(`${day.date}T12:00:00+08:00`)}：${day.views ? `${day.people} 个人，看了 ${day.views} 次` : '没有人来'}`,
            axis: axis(i),
          }))}
        />
      </section>

      {stats.visits > 0 && (
        <section>
          <h3 className="pr-title mb-2">看得深不深</h3>
          <p className="pr-say">{depthLines(stats).join('')}</p>
        </section>
      )}

      {(stats.errors.total > 0 || slow) && (
        <section>
          <h3 className="pr-title mb-2">要留意的</h3>
          {stats.errors.total > 0 && <p className="pr-say">主站报过 {stats.errors.total} 次错。</p>}
          {slow && <p className="pr-say">最慢的那几次，页面要等 {loadText(slow.slowMs)}以上才打开。</p>}
          <button type="button" className="pr-link mt-1" onClick={onOpenSpeed}>看详情</button>
        </section>
      )}

      <p className="pr-note">
        人数按浏览器算，同一个人换一台设备会算成两个。
        {stats.botViews > 0 && `搜索引擎之类的爬虫来过 ${stats.botViews} 次，没有算进来。`}
      </p>
    </div>
  )
}
