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
export interface PersonaPayload {
  traits: PersonaTrait[]
  renderManifest: {
    user: { model: string; scale: number; expression: 'neutral' | 'happy' | 'tired'; props: string[] }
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

/**
 * 模型变体 → 静态资源;变体文件缺失时回落 base。
 * 都是 scripts/compress-avatar.ts 压过的。该目录是 immutable 长缓存,换模型必须换文件名。
 */
const MODEL_FILES: Record<string, string> = {
  base: '/persona/avatar-c.2.vrm',
  'body-slim': '/persona/avatar-c-slim.vrm',
  'body-strong': '/persona/avatar-c-strong.vrm',
}

/** 模型没下完时垫着的静态图:用面板同一个机位渲染,高度铺满时和 3D 画面重合。 */
export const MODEL_POSTER = '/persona/avatar-c.2.webp'

/** 下载模型文件。变体还没制作时退回 base(renderManifest 契约允许前端降级)。 */
export async function fetchModelFile(model: string): Promise<ArrayBuffer> {
  const url = MODEL_FILES[model] ?? MODEL_FILES.base
  const res = await fetch(url)
  if (res.ok) return res.arrayBuffer()
  if (url !== MODEL_FILES.base) return fetchModelFile('base')
  throw new Error(`HTTP ${res.status}`)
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

/** 第一条赛事目标名(号码布道具的文案);无目标返回 null。 */
export function raceGoalName(traits: PersonaTrait[]): string | null {
  const goal = traits.find(t => t.key.startsWith('goal.race.'))?.value as { name?: string } | undefined
  return goal?.name ?? null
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
