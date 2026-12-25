'use client'

import { pageText } from '@/lib/humanize'
import type { VisitStats } from '@/lib/visit-stats'

import { BarList, useActivityNames } from './panel-parts'

/** 看了什么:每个页面的热度,以及看完接着去了哪。 */
export function VisitPages({ stats }: { stats: VisitStats }) {
  const names = useActivityNames()
  return (
    <div className="space-y-10">
      <section>
        <h3 className="pr-title mb-2">哪些页面有人看</h3>
        <BarList
          empty="这段时间没有人看过页面。"
          top={10}
          items={stats.pages.map(page => ({
            key: page.path,
            value: page.views,
            end: `${page.people} 个人，${page.views} 次`,
            label: (
              <>
                {pageText(page.path, names)}
                <span className="pr-note block">
                  {[
                    page.exits ? `${page.exits} 次看到这里就离开了` : '',
                    page.clicks ? `页面上点了 ${page.clicks} 下` : '',
                  ].filter(Boolean).join('，') || '看完都去了别的页面'}
                </span>
              </>
            ),
          }))}
        />
      </section>
      {stats.moves.length > 0 && (
        <section>
          <h3 className="pr-title mb-2">看完接着去了哪</h3>
          <BarList
            empty=""
            items={stats.moves.map(move => ({
              key: `${move.from}\n${move.to}`,
              value: move.count,
              end: `${move.count} 次`,
              label: `${pageText(move.from, names)} → ${pageText(move.to, names)}`,
            }))}
          />
        </section>
      )}
    </div>
  )
}
