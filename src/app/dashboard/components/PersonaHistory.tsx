'use client'

import { useCallback, useEffect, useState } from 'react'

import { dayText } from '@/lib/humanize'

import { personaStory, type PersonaEvent } from './persona-shared'
import { LoadingState } from './shared'

/** 它眼里的你怎么变的:每天一行,展开「变化记录」才拉取。 */
export function PersonaHistory() {
  const [events, setEvents] = useState<PersonaEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/persona/history?limit=100', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setEvents(Array.isArray(json.events) ? json.events : [])
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '网络错误')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  if (error) return <p className="pr-error">没读出来：{error} <button type="button" onClick={() => void load()} className="pr-link ml-2">再试一次</button></p>
  if (!events) return <LoadingState />
  const days = personaStory(events)
  if (!days.length) return <p className="pr-note">还没有变化。</p>

  return (
    <div className="pr-read">
      {days.map(({ day, lines }) => (
        <div key={day} className="pr-item grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[8.5rem_1fr]">
          <span className="pr-note pt-0.5">{dayText(`${day}T12:00:00+08:00`)}</span>
          <div>{lines.map(line => <p key={line} className="pr-body">{line}</p>)}</div>
        </div>
      ))}
    </div>
  )
}
