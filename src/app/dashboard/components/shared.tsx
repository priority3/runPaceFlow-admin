'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

/**
 * 页面标题。不吸顶、不加灰底、不加毛玻璃 —— 侧栏已经是唯一一层导航,
 * 再叠一条吸顶栏就变成两层。层级只靠字号和留白。
 */
export function PanelHeader({ title, description, action }: {
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <header className="flex items-start justify-between gap-4 pb-8 pt-2">
      <div>
        <h2 className="pr-h1">{title}</h2>
        {description && <p className="pr-meta mt-1">{description}</p>}
      </div>
      {action}
    </header>
  )
}

/** 空态:一句话 + 一个动作。不写"暂无数据"(那是在描述数据库)。 */
export function EmptyState({ line, action }: { line: string; action?: React.ReactNode }) {
  return (
    <div className="pr-empty">
      <span className="pr-empty-line">{line}</span>
      {action}
    </div>
  )
}

/** 骨架屏:形状跟真实内容一致(标题 + 4 个 KPI + 若干行),不写"加载中…"。 */
export function LoadingState() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8" role="status" aria-label="内容加载中">
      <div className="pr-skeleton h-6 w-24" />
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="space-y-3 border-b pb-5" style={{ borderColor: 'var(--pr-line)' }}>
            <div className="pr-skeleton h-2.5 w-16" />
            <div className="pr-skeleton h-7 w-24" />
          </div>
        ))}
      </div>
      <div className="mt-8 space-y-3">
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} className="pr-skeleton h-3 w-full" />
        ))}
      </div>
    </div>
  )
}

/** 折叠面板:标题 + 1px 线,内容裸排,不套卡片。 */
export function CollapsibleSection({ title, defaultOpen = true, children }: {
  title: string; defaultOpen?: boolean; children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="border-b" style={{ borderColor: 'var(--pr-line)' }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-3 text-left transition-colors hover:opacity-70"
      >
        <span className="pr-title">{title}</span>
        <svg className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="pb-6">{children}</div>}
    </section>
  )
}
