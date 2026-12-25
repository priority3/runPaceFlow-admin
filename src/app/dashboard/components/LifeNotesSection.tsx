'use client'

import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayText } from '@/lib/humanize'

import { Reveal } from './panel-parts'

interface LifeEvent {
  id: string
  type: string
  occurredAt: string
  mediaUrl: string | null
  rawText: string | null
  observation: Record<string, unknown> | null
}

const TYPE_TEXT: Record<string, string> = {
  manual_note: '随便记记', morning_photo: '早起', meal_photo: '吃的', gear_photo: '装备', injury_photo: '伤痛',
}

/** 随手记:跟跑步有关但手表记不到的事,PR 写日记时会用上。 */
export function LifeNotesSection() {
  const { success, error: toastError } = useToast()
  const [events, setEvents] = useState<LifeEvent[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [type, setType] = useState('manual_note')
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState('')
  const [saving, setSaving] = useState(false)
  const [formKey, setFormKey] = useState(0)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/life-events?limit=5', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setEvents((await res.json()).events ?? [])
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '网络错误')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/life-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, rawText: text.trim() || null, mediaUrl: photo.trim() || null }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      success('记下了')
      setText('')
      setPhoto('')
      setFormKey(key => key + 1)
      await load()
    } catch (e) {
      toastError(`没记上：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setSaving(false)
  }

  return (
    <section>
      <h3 className="pr-title">随手记</h3>
      {loadError && <p className="pr-error mt-2">没读出来：{loadError} <button type="button" onClick={() => void load()} className="pr-link ml-2">再试一次</button></p>}
      {events?.length === 0 && !loadError && <p className="pr-note mt-2">还没记过。换了双鞋、膝盖有点酸、早饭没吃，都可以写，PR 写日记时会用上。</p>}
      {events?.map(event => (
        <div key={event.id} className="pr-item py-3">
          <p className="pr-say">{String(event.observation?.summary ?? event.rawText ?? '一张照片')}</p>
          <p className="pr-note">
            {dayText(event.occurredAt)} · {TYPE_TEXT[event.type] ?? event.type}
            {event.mediaUrl && ' · 有照片'}
          </p>
        </div>
      ))}
      <div className="mt-3">
        {/* 换 key 让表单在保存后收起 */}
        <Reveal key={formKey} label="记一条" openLabel="先不记">
          <form className="space-y-3 text-sm" onSubmit={event => { event.preventDefault(); void save() }}>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="关于什么">
              {Object.entries(TYPE_TEXT).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)} className="pr-choice">{label}</button>
              ))}
            </div>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="发生了什么" aria-label="内容" className="pr-field w-full px-3 py-2 outline-none" />
            <input type="url" value={photo} onChange={e => setPhoto(e.target.value)} placeholder="照片链接（可以不填）" aria-label="照片链接" className="pr-field h-9 w-full px-3 outline-none" />
            <button type="submit" disabled={saving || (!text.trim() && !photo.trim())} className="pr-btn pr-btn-primary">{saving ? '保存中' : '记下'}</button>
          </form>
        </Reveal>
      </div>
    </section>
  )
}
