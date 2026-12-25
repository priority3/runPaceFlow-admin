'use client'

import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayText } from '@/lib/humanize'
import {
  certaintyText, evidenceLines, isPastGoal, MEMORY_GROUPS, memoryQuestion, memoryText, pastGoalResults,
  type MemoryEvidence,
} from '@/lib/pr-text'

import { MemoryEditor } from './MemoryEditor'
import { OpenRow, useActivityNames } from './panel-parts'
import { EmptyState, LoadingState } from './shared'

interface MemoryItem {
  id: string
  type: string
  status: string
  content: string
  confidence: number
  evidence: MemoryEvidence[] | null
  lastSeenAt: string
}

/** 证据最多摆几条;习惯类记忆常有十几条运动,全列出来又成了日志。 */
const EVIDENCE_SHOWN = 3

/**
 * 它记住的:先问拿不准的,再列已经当真的,日子过了的比赛放最后,当成经历看。
 * 每条平时只有一句话;依据、把握和改动入口点开才出现。
 */
export function MemoryPanel({ onPendingChange }: { onPendingChange: (count: number) => void }) {
  const { success, error: toastError } = useToast()
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const activities = useActivityNames()

  const fetchMemories = useCallback(async () => {
    try {
      const res = await fetch('/api/pr/memories?status=candidate,active', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      const list: MemoryItem[] = data.memories ?? []
      setMemories(list)
      onPendingChange(list.filter(m => m.status === 'candidate').length)
      setLoadError(null)
    } catch (e) {
      setLoadError(`记忆没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setLoading(false)
  }, [onPendingChange])

  useEffect(() => {
    void Promise.resolve().then(fetchMemories)
  }, [fetchMemories])

  /** 所有写操作走同一个出口:成功才提示并重新读一遍,失败说清哪一步没成。 */
  async function write(id: string, action: string, done: string, request: () => Promise<Response>): Promise<boolean> {
    setBusyId(id)
    let ok = false
    try {
      const res = await request()
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      ok = true
      success(done)
      await fetchMemories()
    } catch (e) {
      toastError(`${action}没成功：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setBusyId(null)
    return ok
  }

  const confirmMemory = (id: string) =>
    write(id, '确认', '记住了', () => fetch(`/api/pr/memories/${id}/confirm`, { method: 'POST' }))
  const forget = (id: string) =>
    write(id, '忘掉', '已经忘掉，PR 不会再提', () => fetch(`/api/pr/memories/${id}/archive`, { method: 'POST' }))

  async function saveEdit(memory: MemoryItem, content: string, type: string) {
    const saved = await write(memory.id, '修改', '改好了', () => fetch(`/api/pr/memories/${memory.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // Reason: 输入框里是翻译过的话。没动过文字就把原文写回去,免得只改个分类却把给模型看的原文换掉。
        content: content === memoryText(memory.content) ? memory.content : content,
        type,
        reason: '用户在面板编辑记忆。',
      }),
    }))
    if (saved) setEditing(null)
  }

  if (loading) return <LoadingState />
  if (loadError && !memories.length) {
    return <EmptyState line={loadError} action={<button type="button" className="pr-btn" onClick={fetchMemories}>再试一次</button>} />
  }

  const pending = memories.filter(m => m.status === 'candidate')
  const active = memories.filter(m => m.status === 'active')
  const past = active.filter(m => isPastGoal(m.type, m.content))
  const current = active.filter(m => !past.includes(m))
  // 认不出的类型也要露面,不能因为没有对应分组就从页面上消失
  const knownTypes = MEMORY_GROUPS.flatMap(group => group.types)
  const groups = [
    ...MEMORY_GROUPS.map(group => ({ title: group.title, items: current.filter(m => group.types.includes(m.type)) })),
    { title: '其他', items: current.filter(m => !knownTypes.includes(m.type)) },
  ].filter(group => group.items.length)

  const editor = (memory: MemoryItem) => (
    <MemoryEditor
      initialText={memoryText(memory.content)}
      initialType={memory.type}
      busy={busyId === memory.id}
      onSave={(content, type) => void saveEdit(memory, content, type)}
      onCancel={() => setEditing(null)}
    />
  )

  const detail = (memory: MemoryItem) => (editing === memory.id ? editor(memory) : (
    <MemoryDetail
      memory={memory}
      busy={busyId === memory.id}
      onEdit={() => setEditing(memory.id)}
      onForget={() => void forget(memory.id)}
    />
  ))

  if (!memories.length) {
    return <EmptyState line="它还没记住什么。跟它聊聊你的比赛、伤病和习惯，它会先来这里跟你确认。" />
  }

  return (
    <div className="pr-read space-y-10">
      {loadError && <p className="pr-error">{loadError}</p>}

      {pending.length > 0 && (
        <section>
          <h3 className="pr-title">有 {pending.length} 件事想跟你确认</h3>
          <p className="pr-note mt-1">你点了头，它才会当真。</p>
          {pending.map(memory => {
            const { question, facts } = memoryQuestion(memory.content)
            const reason = evidenceLines(memory.evidence ?? [])[0]
            const busy = busyId === memory.id
            return (
              <div key={memory.id} className="pr-item py-5">
                <p className="pr-lead">{question}</p>
                {facts.length > 0 && <p className="pr-note mt-1">{facts.join(' · ')}</p>}
                {reason && <p className="pr-note mt-1">{reason.when}{reason.text}</p>}
                {editing === memory.id ? <div className="mt-4">{editor(memory)}</div> : (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button type="button" disabled={busy} onClick={() => void confirmMemory(memory.id)} className="pr-btn pr-btn-primary">对，记住</button>
                    <button type="button" disabled={busy} onClick={() => void forget(memory.id)} className="pr-btn">不对</button>
                    <button type="button" disabled={busy} onClick={() => setEditing(memory.id)} className="pr-btn">改一下</button>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}

      {groups.map(group => (
        <section key={group.title}>
          <h3 className="pr-label mb-1">{group.title}</h3>
          {group.items.map(memory => (
            <OpenRow key={memory.id} summary={<span className="pr-say">{memoryText(memory.content)}</span>}>
              {detail(memory)}
            </OpenRow>
          ))}
        </section>
      ))}

      {past.length > 0 && (
        <section>
          <h3 className="pr-label">已经过去的</h3>
          <p className="pr-note mt-1">PR 知道这些日子过了，只当成你的经历，不会再提醒你去准备。</p>
          {past.map(memory => {
            const results = pastGoalResults(memory.content, activities)
            return (
              <OpenRow
                key={memory.id}
                summary={(
                  <>
                    <span className="pr-say">{memoryText(memory.content)}</span>
                    {results.length > 0 && <span className="pr-note mt-1 block">那天：{results.join('；')}</span>}
                  </>
                )}
              >
                {detail(memory)}
              </OpenRow>
            )
          })}
        </section>
      )}
    </div>
  )
}

function MemoryDetail({ memory, busy, onEdit, onForget }: {
  memory: MemoryItem
  busy: boolean
  onEdit: () => void
  onForget: () => void
}) {
  const lines = evidenceLines(memory.evidence ?? [])
  return (
    <div className="space-y-3">
      <dl className="pr-facts">
        <dt>怎么知道的</dt>
        <dd>
          {lines.length === 0 && '没有留下依据'}
          {lines.slice(0, EVIDENCE_SHOWN).map((line, i) => <span key={i} className="block">{line.when} · {line.text}</span>)}
          {lines.length > EVIDENCE_SHOWN && <span className="block" style={{ color: 'var(--pr-muted)' }}>还有 {lines.length - EVIDENCE_SHOWN} 条类似的</span>}
        </dd>
        <dt>有多确定</dt>
        <dd>{certaintyText(memory.confidence)}，{dayText(memory.lastSeenAt)}更新</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-5">
        <button type="button" disabled={busy} onClick={onEdit} className="pr-link">改一下</button>
        <ForgetButton busy={busy} onForget={onForget} />
      </div>
    </div>
  )
}

/** 忘掉要点两次:面板上没有撤销入口,手滑一下就找不回来。 */
function ForgetButton({ busy, onForget }: { busy: boolean; onForget: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return <button type="button" disabled={busy} onClick={() => setAsking(true)} className="pr-link">忘掉</button>
  }
  return (
    <span className="inline-flex items-center gap-4">
      <button type="button" disabled={busy} onClick={onForget} className="pr-link pr-link--danger">确定忘掉</button>
      <button type="button" disabled={busy} onClick={() => setAsking(false)} className="pr-link">留着</button>
    </span>
  )
}
