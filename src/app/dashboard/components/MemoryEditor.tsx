'use client'

import { useState } from 'react'

import { MEMORY_TYPE_TEXT } from '@/lib/pr-text'

/** 改一条记忆:文字 + 归到哪一类。 */
export function MemoryEditor({ initialText, initialType, busy, onSave, onCancel }: {
  initialText: string
  initialType: string
  busy: boolean
  onSave: (text: string, type: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initialText)
  const [type, setType] = useState(initialType)

  return (
    <form
      className="space-y-3"
      onSubmit={event => { event.preventDefault(); if (text.trim()) onSave(text.trim(), type) }}
    >
      <textarea
        value={text}
        onChange={event => setText(event.target.value)}
        rows={3}
        aria-label="记忆内容"
        className="pr-field w-full px-3 py-2 text-sm outline-none"
      />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="归到哪一类">
        <span className="pr-note mr-1.5">归到</span>
        {Object.entries(MEMORY_TYPE_TEXT).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)} className="pr-choice">
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy || !text.trim()} className="pr-btn pr-btn-primary">{busy ? '保存中' : '保存'}</button>
        <button type="button" onClick={onCancel} className="pr-btn">取消</button>
      </div>
    </form>
  )
}
