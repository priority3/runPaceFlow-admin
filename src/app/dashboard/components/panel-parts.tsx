'use client'

import { Fragment, useEffect, useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'

import type { ActivityName } from '@/lib/humanize'

/** 页内分区:一页只摊开一块,其余收在标签后面。 */
export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: Array<{ id: T; label: string; count?: number }>
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="pr-tabs" role="tablist" aria-label={label}>
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          onClick={() => onChange(tab.id)}
          className="pr-tab"
        >
          {tab.label}
          {tab.count ? <span className="pr-tab-count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** 一行可以点开的内容:收起时只看结论,点开才看细节。 */
export function OpenRow({ summary, end, children }: {
  summary: React.ReactNode
  end?: React.ReactNode
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  return (
    <div className="pr-item">
      <button type="button" className="pr-open-row" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1">{summary}</span>
        {end && <span className="pr-meta shrink-0">{end}</span>}
        <ChevronRight aria-hidden />
      </button>
      <div id={bodyId} hidden={!open} className="pr-item-body">{open && children}</div>
    </div>
  )
}

/** 收着的次要内容:一个文字按钮 + 点开后的内容。 */
export function Reveal({ label, openLabel = '收起', children }: {
  label: string
  openLabel?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" className="pr-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? openLabel : label}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  )
}

/** PR 写的正文:只认空行分段和 **加粗**,其余原样显示(不当 HTML 处理)。 */
export function Prose({ text }: { text: string }) {
  return (
    <div className="pr-say space-y-3">
      {text.trim().split(/\n{2,}/).map((paragraph, i) => (
        <p key={i} className="whitespace-pre-wrap">
          {paragraph.split(/\*\*([^*]+)\*\*/).map((part, j) => (
            // 按加粗标记切开后,奇数段正是标记里的内容
            j % 2 ? <strong key={j} className="font-medium">{part}</strong> : <Fragment key={j}>{part}</Fragment>
          ))}
        </p>
      ))}
    </div>
  )
}

export function Switch({ checked, disabled, label, onChange }: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="pr-switch"
    />
  )
}

/** 小柱图。值为 null 的那天显示成一个点,和「数值是 0」分得开。 */
export function Columns({ label, height = 96, items }: {
  label: string
  height?: number
  items: Array<{ key: string; value: number | null; tip: string; axis?: string }>
}) {
  const max = Math.max(1, ...items.map(item => item.value ?? 0))
  return (
    <div className="pr-columns" role="group" aria-label={label}>
      {items.map(item => (
        <div key={item.key} className="pr-column" tabIndex={0} role="img" aria-label={item.tip}>
          <span className="pr-column-tip" aria-hidden>{item.tip}</span>
          <div className="pr-column-plot" style={{ height }}>
            {item.value
              ? <div className="pr-column-bar" style={{ height: `${Math.max(4, (item.value / max) * 100)}%` }} />
              : <span className="pr-column-none" />}
          </div>
          <span className="pr-column-label" aria-hidden>{item.axis || '\u00a0'}</span>
        </div>
      ))}
    </div>
  )
}

/** 名字 + 数字 + 一条细柱,按多少排好。默认只露前几项,其余点开看。 */
export function BarList({ items, top = 6, empty }: {
  items: Array<{ key: string; label: React.ReactNode; value: number; end: string }>
  top?: number
  empty: string
}) {
  const [all, setAll] = useState(false)
  if (!items.length) return <p className="pr-note">{empty}</p>
  const max = Math.max(1, ...items.map(item => item.value))
  return (
    <div>
      <ul className="pr-bars">
        {(all ? items : items.slice(0, top)).map(item => (
          <li key={item.key}>
            <span className="min-w-0 flex-1">{item.label}</span>
            <span className="pr-meta shrink-0">{item.end}</span>
            <i aria-hidden style={{ width: `${(item.value / max) * 100}%` }} />
          </li>
        ))}
      </ul>
      {items.length > top && (
        <button type="button" className="pr-link mt-2" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? '收起' : `还有 ${items.length - top} 项`}
        </button>
      )}
    </div>
  )
}

/** 活动编号 → 名字;拿不到时给空表,页面照样能用,只是少了活动名。 */
export function useActivityNames(): Record<string, ActivityName> {
  const [names, setNames] = useState<Record<string, ActivityName>>({})
  useEffect(() => {
    let alive = true
    fetch('/api/activities/names', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (alive && data?.activities) setNames(data.activities) })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  return names
}
