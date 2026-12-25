'use client'

import { useEffect, useRef, useState } from 'react'

const FORMATS = [
  { format: 'csv', label: '表格（CSV）' },
  { format: 'tsv', label: 'Excel 用（TSV）' },
  { format: 'json', label: '全部明细（JSON）' },
  { format: 'summary', label: '汇总（JSON）' },
]

/**
 * 导出菜单。
 * Reason: 点击打开而不是悬停打开 —— 触屏没有悬停,键盘也够不着;点外面或按 Esc 关闭。
 */
export function ExportMenu({ days }: { days: number }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} className="pr-link">导出</button>
      {open && (
        <div role="menu" className="pr-menu">
          {FORMATS.map(({ format, label }) => (
            <a key={format} role="menuitem" href={`/api/analytics/export?days=${days}&format=${format}`} onClick={() => setOpen(false)}>{label}</a>
          ))}
        </div>
      )}
    </div>
  )
}
