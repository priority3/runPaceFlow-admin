'use client'

import { dayText, pageText, whenText } from '@/lib/humanize'
import type { VisitStats } from '@/lib/visit-stats'
import { loadText } from '@/lib/visit-text'

import { Columns, OpenRow, useActivityNames } from './panel-parts'

/** 速度和报错:多久能打开、出过什么错。 */
export function VisitSpeed({ stats }: { stats: VisitStats }) {
  const names = useActivityNames()
  const { load, errors } = stats
  const measured = stats.daily.filter(day => day.loadMs !== null)
  return (
    <div className="space-y-10">
      <section>
        <h3 className="pr-title mb-2">多久能打开</h3>
        {load ? (
          <p className="pr-say">
            平均 {loadText(load.averageMs)}
            {load.samples >= 20 ? `，最慢的那 5% 要等 ${loadText(load.slowMs)}以上` : load.samples > 1 ? `，最慢的一次 ${loadText(load.slowMs)}` : ''}
            。一共量到 {load.samples} 次。
          </p>
        ) : <p className="pr-say">这段时间没有量到打开速度。</p>}
        {measured.length > 1 && (
          <div className="mt-6">
            <Columns
              label="每天的平均打开时间"
              items={measured.map((day, i) => ({
                key: day.date,
                value: day.loadMs,
                tip: `${dayText(`${day.date}T12:00:00+08:00`)}：平均 ${loadText(day.loadMs ?? 0)}`,
                axis: measured.length <= 8 || i % Math.ceil(measured.length / 5) === 0 ? day.date.slice(5).replace('-', '/') : '',
              }))}
            />
            <p className="pr-note mt-2">只列有人来的日子。</p>
          </div>
        )}
      </section>
      <section>
        <h3 className="pr-title mb-1">出过什么错</h3>
        {errors.items.length === 0 && <p className="pr-say mt-1">这段时间没有报错。</p>}
        {errors.items.map(item => (
          <OpenRow
            key={`${item.message}\n${item.path}\n${item.file}`}
            summary={<>在{pageText(item.path, names)}报错{item.count > 1 && ` ${item.count} 次`}</>}
            end={whenText(item.lastAt)}
          >
            <p className="pr-say">{item.message}</p>
            {item.file && <p className="pr-note mt-1 break-all">出错的文件：{item.file}</p>}
          </OpenRow>
        ))}
      </section>
    </div>
  )
}
