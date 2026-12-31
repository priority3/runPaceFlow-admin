'use client'

import { useCallback, useEffect, useState } from 'react'

import { spaced, whenText } from '@/lib/humanize'
import { certaintyText, isPastGoal, memoryLabel, memoryText, MEMORY_TYPE_TEXT } from '@/lib/pr-text'

import { PersonaCompanion, type CompanionMood } from './PersonaCompanion'
import { PersonaFigure } from './PersonaFigure'
import { PersonaHistory } from './PersonaHistory'
import { DEFAULT_LOOK, TAG_SLOTS, buildChips, monthText, type PersonaLive, type PersonaPayload, type PersonaTag } from './persona-shared'
import { Reveal } from './panel-parts'
import { PanelHeader } from './shared'

/**
 * 数字分身面板:3D 小人的动作、衣服、身材都由数据决定,能翻看以前各月的样子;
 * 周围浮动「已生效记忆」tag 气泡,PR 小跟班以 2D 精灵陪同。
 * 类型契约与展示 helper 在 persona-shared.ts,3D 部分在 ../figure/。
 * 数据源:/api/persona*(转发 pr-agent;本面板零业务判断)。
 */

export function PersonaPanel({ onOpenPr }: { onOpenPr?: () => void }) {
  const [data, setData] = useState<PersonaPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<PersonaTag | null>(null)
  /** 在看哪个月的样子;null 是现在 */
  const [month, setMonth] = useState<string | null>(null)
  const [reprojecting, setReprojecting] = useState(false)
  const [live, setLive] = useState<PersonaLive | null>(null)

  const fetchPersona = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/persona', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData((json.persona as PersonaPayload) ?? null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    }
    setLoading(false)
  }, [])

  // 手动重投影:经本仓 /api/persona/reproject 转发 pr-agent,完成后刷新展示。
  const reproject = useCallback(async () => {
    setReprojecting(true)
    try {
      const res = await fetch('/api/persona/reproject', { method: 'POST' })
      if (!res.ok) throw new Error(`没更新成（HTTP ${res.status}）`)
      await fetchPersona()
    } catch (e) {
      setError(e instanceof Error ? e.message : '没更新成')
    }
    setReprojecting(false)
  }, [fetchPersona])

  useEffect(() => {
    // Reason: 挂载即取数是 effect 的正当用法(向外部系统拉状态)。规则报 error 是因为
    // 静态分析看不穿 async 回调 —— 真正同步执行的只有 setLoading(true),而 loading
    // 初值本就是 true,这一次并不会多触发一轮渲染。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchPersona()
  }, [fetchPersona])

  // 实时状态(P3):60s 轮询(pr-agent 侧还有 30s 缓存,再快没有信息增量);失败静默,状态条消失即可。
  useEffect(() => {
    const pull = () =>
      fetch('/api/persona/live', { cache: 'no-store' })
        .then(res => res.json())
        .then(json => setLive(json as PersonaLive))
        .catch(() => setLive(null))
    void pull()
    const interval = setInterval(pull, 60_000)
    return () => clearInterval(interval)
  }, [])

  const manifest = data?.renderManifest
  // 旧版 pr-agent 还没有 look / pastLooks 时,先画个站着的
  const months = [...(manifest?.pastLooks ?? [])].reverse()
  const look = months.find(past => past.month === month)?.look ?? (manifest ? manifest.look ?? DEFAULT_LOOK : null)
  // Reason: 记忆、跟班、身体状态说的都是现在;翻看以前的月份时收起来,免得张冠李戴。
  const now = month === null
  const companionMood: CompanionMood = manifest?.companion.sprite ?? 'neutral'
  const chips = data && now ? buildChips(data.traits) : []
  // 日子已经过了的比赛不再飘在旁边;「PR 伙伴 · 它记住的」里当成经历列着
  const tags = now ? (manifest?.tags ?? []).filter(tag => !isPastGoal(tag.type, tag.content)) : []

  const goTo = (next: string | null) => {
    setMonth(next)
    setSelected(null)
  }

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PanelHeader
        title="数字分身"
        description={`PR 眼里的你，运动、季节和身体数据变了它就跟着变${data ? spaced(` · ${whenText(data.updatedAt)}更新`) : ''}`}
        action={(
          <button type="button" onClick={reproject} disabled={reprojecting || loading} className="pr-btn">
            {reprojecting ? '更新中' : '现在更新'}
          </button>
        )}
      />

      {error && (
        <p className="pr-error">分身没读出来：{error} <button type="button" onClick={fetchPersona} className="pr-link ml-2">再试一次</button></p>
      )}
      {!loading && !error && !data && <p className="pr-note">还没有生成过，点右上角「现在更新」。</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <div
            className="bg-card relative overflow-hidden rounded-lg border shadow-sm"
            // Reason: 固定 560px 在宽屏下比例失衡(横向巨宽纵向局促);跟随视口高度,
            // 上限防超宽显示器上过高,下限保住小窗可用性。
            style={{ height: 'clamp(480px, 70vh, 760px)' }}
          >
            <PersonaFigure look={look} />

            {now && live?.enabled && live.online && live.doing && (
              <div
                className="bg-background/95 text-muted-foreground pointer-events-none absolute top-3 left-1/2 z-10 flex max-w-[80%] -translate-x-1/2 items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-sm"
                title={live.app ?? undefined}
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                正在{live.doing}
                {live.listening ? ` · ${live.listening}` : ''}
              </div>
            )}

            {tags.map((tag, index) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => setSelected(selected?.id === tag.id ? null : tag)}
                style={TAG_SLOTS[index] ?? TAG_SLOTS[TAG_SLOTS.length - 1]}
                aria-pressed={selected?.id === tag.id}
                className="pr-choice pr-choice--solid absolute"
              >
                {memoryLabel(tag.content)}
              </button>
            ))}

            {manifest && now && (
              <div className="pointer-events-none absolute right-3 bottom-3 flex items-end gap-2">
                {manifest.companion.bubble && (
                  // Reason: pr-surface 保住边框。统一样式会把大圆角的框去掉,只剩一块白底,像是把人物的影子切掉了一角。
                  <div className="pr-surface bg-background text-muted-foreground max-w-[180px] rounded-lg rounded-br-sm border px-3 py-2 text-xs leading-relaxed">
                    {manifest.companion.bubble}
                  </div>
                )}
                <div className="shrink-0" title="PR 小跟班">
                  <PersonaCompanion mood={companionMood} />
                </div>
              </div>
            )}

            {chips.length > 0 && (
              <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[70%] flex-wrap gap-1.5">
                {chips.map(chip => (
                  <span key={chip} className="bg-background/95 text-muted-foreground rounded-full border px-2.5 py-1 text-xs shadow-sm">
                    {chip}
                  </span>
                ))}
              </div>
            )}
          </div>

          {months.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="看哪个月的样子">
              <button type="button" onClick={() => goTo(null)} aria-pressed={now} className="pr-choice shrink-0">现在</button>
              {months.map(past => (
                <button key={past.month} type="button" onClick={() => goTo(past.month)} aria-pressed={month === past.month} className="pr-choice shrink-0">
                  {monthText(past.month)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="py-4">
          {selected ? (
            <div className="space-y-3">
              <p className="pr-label">{MEMORY_TYPE_TEXT[selected.type] ?? selected.type}</p>
              <p className="pr-lead">{memoryText(selected.content)}</p>
              <p className="pr-note">{certaintyText(selected.confidence)}。</p>
              <button type="button" onClick={onOpenPr} className="pr-link">不对？去 PR 伙伴里改</button>
            </div>
          ) : look && look.why.length > 0 ? (
            <div className="space-y-3">
              <p className="pr-label">{now ? '为什么是这个样子' : `${monthText(month ?? '')}的样子`}</p>
              <dl className="space-y-2.5">
                {look.why.map(({ part, text }) => (
                  <div key={part}>
                    <dt className="pr-meta">{part}</dt>
                    <dd className="text-sm leading-relaxed">{spaced(text)}</dd>
                  </div>
                ))}
              </dl>
              {tags.length > 0 && <p className="pr-note">点人物旁边的标签，能看它记住的是什么。</p>}
              {now && <p className="pr-note">想换鞋、衣服或发型，在聊天里跟 PR 说一声就行。</p>}
            </div>
          ) : (
            <p className="pr-note">{tags.length ? '点一下人物旁边的标签，看它记住的是什么。' : error ? '' : '它记住你的习惯和目标后，会飘在人物旁边。'}</p>
          )}
        </div>
      </div>

      <Reveal label="变化记录" openLabel="收起变化记录">
        <PersonaHistory />
      </Reveal>
    </div>
  )
}
