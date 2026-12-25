'use client'

import type { Share, VisitStats } from '@/lib/visit-stats'
import { countryText, deviceTypeText, languageText, sourceText } from '@/lib/visit-text'

import { BarList, Columns, Reveal } from './panel-parts'

function ShareList({ title, shares, name = value => value, empty = '没有记到。' }: {
  title: string
  shares: Share[]
  name?: (value: string) => string
  empty?: string
}) {
  // 百度的手机站和电脑站是两个域名,翻译后同名的并成一项
  const merged = new Map<string, number>()
  for (const share of shares) merged.set(name(share.name), (merged.get(name(share.name)) ?? 0) + share.people)
  return (
    <section>
      <h3 className="pr-title mb-1">{title}</h3>
      <BarList
        empty={empty}
        top={5}
        items={[...merged].map(([label, people]) => ({ key: label, label, value: people, end: `${people} 个人` }))}
      />
    </section>
  )
}

/** 谁在看:从哪来、在哪、用什么、几点来。 */
export function VisitPeople({ stats }: { stats: VisitStats }) {
  if (stats.people === 0) return <p className="pr-say">这段时间没有人来过，换个更长的范围看看。</p>
  return (
    <div className="space-y-10">
      <div className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
        <ShareList title="从哪来的" shares={stats.sources} name={sourceText} />
        <ShareList title="用什么设备" shares={stats.devices} name={deviceTypeText} />
        <ShareList title="在哪个国家或地区" shares={stats.countries} name={countryText} empty="没有查到位置。" />
        <ShareList title="在哪个城市" shares={stats.cities} empty="没有查到位置。" />
      </div>
      <p className="pr-note">位置是按网络地址猜的，开着代理的人会显示成代理所在的地方。</p>
      <section>
        <h3 className="pr-title mb-4">一般几点来</h3>
        <Columns
          label="一天里每个小时的访问次数"
          items={stats.hours.map((views, hour) => ({
            key: String(hour),
            value: views,
            tip: `${hour} 点到 ${hour + 1} 点：${views ? `${views} 次` : '没有人来'}`,
            axis: hour % 6 === 0 || hour === 23 ? `${hour} 点` : '',
          }))}
        />
      </section>
      <Reveal label="浏览器、系统、语言和时区">
        <div className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
          <ShareList title="浏览器" shares={stats.browsers} />
          <ShareList title="系统" shares={stats.systems} />
          <ShareList title="语言" shares={stats.languages} name={languageText} />
          <ShareList title="时区" shares={stats.timezones} />
        </div>
      </Reveal>
    </div>
  )
}
