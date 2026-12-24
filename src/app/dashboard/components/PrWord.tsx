'use client'

import { useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayText, kmText, type ActivityName } from '@/lib/humanize'
import { isTemplate, templateGist } from '@/lib/pr-text'

import { Prose, Reveal } from './panel-parts'

export interface Word {
  id: string
  kind: string
  activityId: string | null
  content: string
  model: string
  provider?: string | null
  createdAt: string
}

const KIND_TEXT: Record<string, string> = {
  pr_recovery_review: '晨间反思',
  pr_activity_review: '跑后复盘',
  pr_weekly_review: '周总结',
  diary: '老友日记',
}

/** RPE 是 1–10 的吃力程度;数字本身没人记得住,旁边配一句话。 */
const EFFORT_TEXT = ['', '几乎没感觉', '很轻松', '轻松', '有点吃力', '吃力', '比较累', '很累', '非常累', '快到极限', '拼尽全力']

/** 它说的一段话。固定句式的只摆一行重点,原文收起来。 */
export function PrWord({ word, activity, onChanged }: {
  word: Word
  activity?: ActivityName
  onChanged: () => Promise<void>
}) {
  const { success, error: toastError } = useToast()
  const [rewriting, setRewriting] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const template = isTemplate(word)
  const gist = template ? templateGist(word.content) : null
  // 复盘常比运动晚几天才写,所以带上运动自己的日期,不靠这一组的日期去猜
  const subject = word.activityId
    ? (activity ? `${dayText(activity.startTime)}的${activity.title} ${kmText(activity.distance)}` : '一次运动')
    : null

  async function rewrite() {
    setRewriting(true)
    try {
      const res = await fetch('/api/activities/reviews/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId: word.activityId }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const { review } = await res.json()
      // Reason: 模型还没恢复时接口照样返回成功,只是又写了一遍固定句式;说「重写好了」就是骗人。
      if (review && isTemplate(review)) toastError('模型还没连上，写出来的仍是固定句式')
      else success('重写好了')
      await onChanged()
    } catch (e) {
      toastError(`没重写成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setRewriting(false)
  }

  return (
    <article className="pr-item py-4">
      <p className="pr-meta mb-1.5">
        {KIND_TEXT[word.kind] ?? word.kind}
        {subject && <span style={{ color: 'var(--pr-text)' }}> · {subject}</span>}
        {template && ' · 固定句式'}
      </p>

      {gist ? <p className="pr-say" style={{ color: 'var(--pr-text-2)' }}>{gist}</p> : <Prose text={word.content} />}

      {(gist || word.activityId) && (
        <div className="mt-2 flex flex-wrap items-start gap-x-5 gap-y-1">
          {word.activityId && (
            <button type="button" onClick={() => void rewrite()} disabled={rewriting} className="pr-link">
              {rewriting ? '正在重写…' : template ? '让它认真写一遍' : '重写一遍'}
            </button>
          )}
          {word.activityId && (
            <button type="button" aria-expanded={feedbackOpen} onClick={() => setFeedbackOpen(!feedbackOpen)} className="pr-link">
              {feedbackOpen ? '先不说了' : '说说体感'}
            </button>
          )}
          {gist && <Reveal label="看原文" openLabel="收起原文"><Prose text={word.content} /></Reveal>}
        </div>
      )}

      {feedbackOpen && word.activityId && (
        <EffortForm activityId={word.activityId} onSaved={async () => { setFeedbackOpen(false); await onChanged() }} />
      )}
    </article>
  )
}

function EffortForm({ activityId, onSaved }: { activityId: string; onSaved: () => Promise<void> }) {
  const { success, error: toastError } = useToast()
  const [effort, setEffort] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/activities/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId, rpe: effort, note: note.trim() }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      success('记下了，PR 之后会参考')
      await onSaved()
    } catch (e) {
      toastError(`没记上：${e instanceof Error ? e.message : '网络错误'}`)
      setSaving(false)
    }
  }

  return (
    <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); void save() }}>
      <div>
        <p className="pr-note mb-2">这次有多累？{effort ? <span style={{ color: 'var(--pr-text)' }}>{EFFORT_TEXT[effort]}</span> : '1 最轻松，10 最累'}</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="吃力程度">
          {EFFORT_TEXT.slice(1).map((text, i) => (
            <button key={text} type="button" title={text} aria-label={`${i + 1}，${text}`} aria-pressed={effort === i + 1} onClick={() => setEffort(i + 1)} className="pr-choice">
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <input
        value={note}
        onChange={event => setNote(event.target.value)}
        placeholder="哪里疼、状态怎么样，随便写"
        aria-label="补充说明"
        className="pr-field h-9 w-full px-3 text-sm outline-none"
      />
      <button type="submit" disabled={saving || (!effort && !note.trim())} className="pr-btn pr-btn-primary">{saving ? '保存中' : '告诉 PR'}</button>
    </form>
  )
}
