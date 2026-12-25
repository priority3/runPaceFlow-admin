'use client'

import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayKey, dayText } from '@/lib/humanize'
import { isTemplate } from '@/lib/pr-text'

import { useActivityNames } from './panel-parts'
import { PrWord, type Word } from './PrWord'
import { EmptyState, LoadingState } from './shared'

type Filter = 'all' | 'pr_recovery_review' | 'pr_activity_review' | 'weekly'

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'pr_recovery_review', label: '晨间反思' },
  { id: 'pr_activity_review', label: '跑后复盘' },
  { id: 'weekly', label: '每周' },
]

const PAGE = 20
/** 接口单次最多给 50 条。 */
const MAX = 50

function inFilter(word: Word, filter: Filter): boolean {
  if (filter === 'all') return true
  if (filter === 'weekly') return word.kind === 'pr_weekly_review' || word.kind === 'diary'
  return word.kind === filter
}

/**
 * 它说过的:复盘和日记并成一条时间线,按天归组。
 *
 * 模型没连上时,PR 会用固定句式顶上。那些不是它真说的话,默认收起来只报个数;
 * 跑后复盘例外 —— 那是找到「重写」和「说说体感」的唯一入口,压成一行留着。
 */
export function PrReviewsPanel() {
  const { success, error: toastError } = useToast()
  const names = useActivityNames()
  const [words, setWords] = useState<Word[]>([])
  const [limit, setLimit] = useState(PAGE)
  const [reachedEnd, setReachedEnd] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [showTemplates, setShowTemplates] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [writingWeekly, setWritingWeekly] = useState(false)

  const fetchWords = useCallback(async () => {
    try {
      const [reviewsRes, diaryRes] = await Promise.all([
        fetch(`/api/activities/reviews?limit=${limit}`, { cache: 'no-store' }),
        fetch('/api/pr/diary?limit=12', { cache: 'no-store' }),
      ])
      if (!reviewsRes.ok) throw new Error(`HTTP ${reviewsRes.status}`)
      const reviews: Word[] = (await reviewsRes.json()).reviews ?? []
      // 日记读不到不该拖垮整页,少了它复盘照样能看
      const diary: Word[] = diaryRes.ok
        ? ((await diaryRes.json()).entries ?? []).map((entry: Word) => ({ ...entry, kind: 'diary', activityId: null }))
        : []
      const ended = reviews.length < limit
      const oldest = reviews.at(-1)?.createdAt ?? ''
      setReachedEnd(ended)
      setWords([...reviews, ...diary.filter(entry => ended || entry.createdAt >= oldest)]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
      setLoadError(null)
    } catch (e) {
      setLoadError(`没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setLoading(false)
  }, [limit])

  useEffect(() => {
    void Promise.resolve().then(fetchWords)
  }, [fetchWords])

  async function writeWeekly() {
    setWritingWeekly(true)
    try {
      const res = await fetch('/api/pr/weekly-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      success('这周的总结写好了')
      await fetchWords()
    } catch (e) {
      toastError(`周总结没写成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setWritingWeekly(false)
  }

  if (loading) return <LoadingState />
  if (loadError && !words.length) {
    return <EmptyState line={loadError} action={<button type="button" className="pr-btn" onClick={fetchWords}>再试一次</button>} />
  }

  const matched = words.filter(word => inFilter(word, filter))
  const isFiller = (word: Word) => word.kind !== 'pr_activity_review' && isTemplate(word)
  const fillerCount = matched.filter(isFiller).length
  const visible = showTemplates ? matched : matched.filter(word => !isFiller(word))

  const days: Array<{ key: string; words: Word[] }> = []
  for (const word of visible) {
    const key = dayKey(word.createdAt)
    if (days.at(-1)?.key === key) days.at(-1)?.words.push(word)
    else days.push({ key, words: [word] })
  }

  return (
    <div className="pr-read">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="看哪一类">
          {FILTERS.map(item => (
            <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)} className="pr-choice">
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void writeWeekly()} disabled={writingWeekly} className="pr-link">
          {writingWeekly ? '正在写…' : '现在写一份周总结'}
        </button>
      </div>

      {visible.some(isTemplate) && (
        <p className="pr-note mt-4">标着「固定句式」的，是当时模型没连上，按模板拼出来的。</p>
      )}
      {loadError && <p className="pr-error mt-4">{loadError}</p>}

      {days.length === 0 && <EmptyState line={filter === 'all' ? '它还没说过什么。同步到运动或收到身体数据后，它就会开口。' : '这一类它还没说过什么。'} />}
      {days.map(day => (
        <section key={day.key} className="mt-8">
          <h3 className="pr-label">{dayText(`${day.key}T12:00:00+08:00`)}</h3>
          {day.words.map(word => (
            <PrWord
              key={word.id}
              word={word}
              activity={word.activityId ? names[word.activityId] : undefined}
              onChanged={fetchWords}
            />
          ))}
        </section>
      ))}

      <div className="mt-8 flex flex-wrap items-center gap-6">
        {!reachedEnd && limit < MAX && (
          <button type="button" onClick={() => setLimit(MAX)} className="pr-btn">看更早的</button>
        )}
        {fillerCount > 0 && (
          <button type="button" onClick={() => setShowTemplates(!showTemplates)} className="pr-link">
            {showTemplates ? '收起固定句式的内容' : `还有 ${fillerCount} 条固定句式的反思和总结，看看`}
          </button>
        )}
      </div>
    </div>
  )
}
