/**
 * 数字分身面板的类型契约与纯展示 helper(无状态、无副作用)。
 * 从 PersonaPanel 抽出以守住单文件 500 行约束;类型对应 pr-agent 的 persona.v1 payload。
 */
import type React from 'react'

import { dayKey } from '@/lib/humanize'

export interface PersonaTrait {
  key: string
  value: unknown
  confidence: number
  source: { kind: string; refId?: string }
}
export interface PersonaTag {
  id: string
  type: string
  label: string
  content: string
  confidence: number
}
/** 他亲口说过的打扮;没说的那几样按季节来。颜色是 #rrggbb。 */
export interface PersonaWear {
  top?: { kind?: 'tee' | 'long' | 'jacket'; color?: string }
  bottom?: { kind?: 'shorts' | 'tights' | 'pants'; color?: string }
  shoes?: { color?: string }
  hair?: { kind?: 'fringe' | 'buzz' | 'parted' | 'long' | 'curly'; color?: string }
  glasses?: boolean
}
/** 分身长什么样,字段含义见 pr-agent 的 persona-look.ts。 */
export interface PersonaLook {
  pose: 'rest' | 'tired' | 'stand' | 'run' | 'ride'
  mood: 'neutral' | 'happy' | 'tired'
  outfit: 'summer' | 'mild' | 'winter'
  /** 身材:-1 很瘦,0 标准,1 很壮 */
  girth: number
  /** 腿部线条:0 没怎么练,1 是一年里练得最多的时候 */
  tone: number
  bib: { name: string; distanceKm: number | null; daysLeft: number | null } | null
  medals: number
  wear?: PersonaWear
  why: Array<{ part: string; text: string }>
}
export interface PersonaPayload {
  traits: PersonaTrait[]
  renderManifest: {
    /** 今天的样子;旧版 pr-agent 没有这两项 */
    look?: PersonaLook
    /** 最近一年每个有运动的月份,从早到晚 */
    pastLooks?: Array<{ month: string; look: PersonaLook }>
    companion: { sprite: 'happy' | 'worried' | 'cheering' | 'neutral'; bubble: string | null }
    tags: PersonaTag[]
  }
  updatedAt: string
}
/** 实时状态(P3,pr-agent 已做词表映射;enabled=false 表示上游未配置,整条隐藏)。 */
export interface PersonaLive {
  enabled: boolean
  online: boolean
  doing: string | null
  app: string | null
  listening: string | null
}

/** 数据还没说清楚时的样子:站着、标准身材。 */
export const DEFAULT_LOOK: PersonaLook = { pose: 'stand', mood: 'neutral', outfit: 'mild', girth: 0, tone: 0, bib: null, medals: 0, why: [] }

/** 'YYYY-MM' → 「10 月」;不是今年的带上年份。 */
export function monthText(month: string, now = new Date()): string {
  const [year, number] = month.split('-').map(Number)
  return year === now.getFullYear() ? `${number} 月` : `${year} 年 ${number} 月`
}

/** 气泡槽位:左右交替、错落分布,最多 10 个(与投影端 tags 上限一致)。 */
export const TAG_SLOTS: Array<React.CSSProperties> = [
  { top: '6%', left: '2%' },
  { top: '12%', right: '2%' },
  { top: '28%', left: '1%' },
  { top: '34%', right: '1%' },
  { top: '50%', left: '2%' },
  { top: '56%', right: '2%' },
  { top: '70%', left: '4%' },
  { top: '74%', right: '4%' },
  { top: '86%', left: '8%' },
  { top: '88%', right: '8%' },
]

export function traitValue(traits: PersonaTrait[], key: string): unknown {
  return traits.find(t => t.key === key)?.value
}

/** 底部身体档案 chips:只显示已有的特征,缺省不占位。 */
export function buildChips(traits: PersonaTrait[]): string[] {
  const chips: string[] = []
  const height = Number(traitValue(traits, 'body.height_cm'))
  if (Number.isFinite(height) && height > 0) chips.push(`身高 ${height}cm`)
  const weight = Number(traitValue(traits, 'body.weight_kg'))
  if (Number.isFinite(weight) && weight > 0) chips.push(`体重 ${weight}kg`)
  const build = String(traitValue(traits, 'body.build') ?? '')
  if (build) chips.push(`体型${TRAIT_VALUES[build] ?? build}`)
  const recovery = String(traitValue(traits, 'state.recovery') ?? '')
  if (recovery && recovery !== 'unknown') chips.push(`恢复${TRAIT_VALUES[recovery] ?? recovery}`)
  const load = String(traitValue(traits, 'state.training_load') ?? '')
  if (load) chips.push(`最近${TRAIT_VALUES[load] ?? load}`)
  return chips
}

// ─── 变化记录 ─────────────────────────────────────────────────────────────────

export interface PersonaEvent {
  id: string
  kind: 'trait_added' | 'trait_changed' | 'trait_removed' | string
  traitKey: string
  before: unknown
  after: unknown
  createdAt: string
}

/** 特征键 → 怎么称呼它。带编号后缀的一族(goal.race.* / injury.watch.*)按前缀认。 */
const TRAIT_LABELS: Array<[RegExp, string]> = [
  [/^identity\.nickname$/, '称呼'],
  [/^goal\.race\./, '备赛'],
  [/^state\.recovery$/, '恢复'],
  [/^state\.training_load$/, '训练'],
  [/^injury\.watch\./, '要留意的伤'],
  [/^body\.height_cm$/, '身高'],
  [/^body\.weight_kg$/, '体重'],
  [/^body\.build$/, '体型'],
  [/^hobby\./, '爱好'],
]
const TRAIT_VALUES: Record<string, string> = {
  good: '不错', okay: '一般', poor: '偏弱', unknown: '看不出来',
  idle: '在休整', recovering: '在恢复', steady: '平稳', high: '练得多',
  slim: '偏瘦', standard: '标准', strong: '健壮',
}

function traitText(value: unknown): string {
  if (value == null) return ''
  const name = typeof value === 'object' ? (value as { name?: unknown }).name : value
  const raw = typeof name === 'string' || typeof name === 'number' ? String(name) : JSON.stringify(value)
  return TRAIT_VALUES[raw] ?? raw
}

/**
 * 变化记录 → 按天几句话,新的在前。
 * Reason: 投影会被连着触发,同一天同一项能记下好几条来回(如「骑行」加了又去掉四次);
 * 只看当天的头和尾,来回之后没变的不提。
 */
export function personaStory(events: PersonaEvent[]): Array<{ day: string; lines: string[] }> {
  const days = new Map<string, Map<string, { first: unknown; last: unknown }>>()
  for (const event of [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const day = dayKey(event.createdAt)
    const traits = days.get(day) ?? new Map<string, { first: unknown; last: unknown }>()
    days.set(day, traits)
    const known = traits.get(event.traitKey)
    traits.set(event.traitKey, { first: known ? known.first : event.before, last: event.after })
  }
  return [...days.entries()].reverse().flatMap(([day, traits]) => {
    const lines = [...traits.entries()].flatMap(([key, { first, last }]) => {
      const label = TRAIT_LABELS.find(([pattern]) => pattern.test(key))?.[1] ?? key
      const from = traitText(first)
      const to = traitText(last)
      if (from === to) return []
      if (!from) return [`${label}：${to}`]
      return [to ? `${label}从${from}变成${to}` : `不再提${label}「${from}」`]
    })
    return lines.length ? [{ day, lines }] : []
  })
}
