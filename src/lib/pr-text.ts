/**
 * PR 写进库里的文字(记忆、复盘、日记)→ 面板上能直接读的话。
 *
 * 记忆原文是给模型看的:夹着 running/cycling、「可作为…个人基线」这类套话。
 * 这里只改显示,不改库;PR 用的仍是原文。
 */
import { dayKey, dayText, kmText, spaced, sportText, type ActivityName } from './humanize'

export interface MemoryEvidence {
  source?: string
  refId?: string
  quote?: string
  createdAt?: string
}

/** 记忆按「你会怎么称呼它」归组,顺序即页面顺序。 */
export const MEMORY_GROUPS: Array<{ title: string; types: string[] }> = [
  { title: '你想做到的', types: ['goal'] },
  { title: '要小心的', types: ['injury', 'risk_pattern'] },
  { title: '你纠正过它的', types: ['correction'] },
  { title: '你的习惯', types: ['habit'] },
  { title: '你的喜好', types: ['preference'] },
  { title: '你们之间', types: ['relationship_note'] },
]

export const MEMORY_TYPE_TEXT: Record<string, string> = {
  goal: '目标', injury: '伤病', risk_pattern: '风险', correction: '纠正',
  habit: '习惯', preference: '喜好', relationship_note: '你们之间',
}

const PERIOD_TEXT: Record<string, string> = {
  清晨: '清早', 早晨: '早上', 上午: '上午', 午间: '中午', 下午: '下午', 傍晚: '傍晚', 晚间: '晚上', 夜间: '夜里', 深夜: '深夜',
}
const SPORT_VERB: Record<string, string> = { running: '跑', cycling: '骑', walking: '走', swimming: '游' }

const HABIT_TIME = /^近 \d+ 天 (\w+) 活动多集中在([^，]+)，是一个可持续观察的训练时间习惯。$/
const HABIT_DISTANCE = /^近 \d+ 天 (\w+) 活动的常见距离约 ([\d.]+) km，可作为判断本次训练长短的个人基线。$/
// 赛事记忆的三种开头,来自 pr-agent 的 race-plans.ts
const RACE = /^用户(计划参加|提到待确认赛事|赛事计划已结束或取消)：([^；]+)；日期：([^；]+)；地点：([^；]+)；距离：([^。]+?)。赛事官方资料另存，用户陈述不等于官方核验。$/
const ISO_DATE = /(\d{4})-(\d{2})-(\d{2})/g

const isUnknown = (value: string) => /待确认|未知/.test(value)

function readableDates(text: string, now: number): string {
  const nowYear = new Date(now + 8 * 3_600_000).getUTCFullYear()
  return text.replace(/(\d{4})-(\d{2})-(\d{2}) ?/g, (_, y: string, m: string, d: string) =>
    `${Number(y) === nowYear ? '' : `${y} 年 `}${Number(m)} 月 ${Number(d)} 日`)
}

interface RaceMemory { name: string; ended: boolean; facts: string[] }

/** 赛事记忆拆成「比赛名 + 已知信息」;不是这种记忆返回 null。 */
export function raceMemory(content: string, now: number = Date.now()): RaceMemory | null {
  const match = RACE.exec(content)
  if (!match) return null
  const [, state, name, date, place, distance] = match
  const km = /^([\d.]+) 公里$/.exec(distance)
  return {
    name,
    ended: state === '赛事计划已结束或取消',
    facts: [
      isUnknown(date) ? '日期还没定' : readableDates(date, now),
      isUnknown(place) ? '' : `在${place}`,
      isUnknown(distance) ? '' : km ? kmText(Number(km[1]) * 1000) : distance,
    ].filter(Boolean),
  }
}

/** 一条记忆 → 一句对你说的话。 */
export function memoryText(content: string, now: number = Date.now()): string {
  const time = HABIT_TIME.exec(content)
  if (time) return `${sportText(time[1])}多在${PERIOD_TEXT[time[2]] ?? time[2]}`
  const distance = HABIT_DISTANCE.exec(content)
  if (distance) return `每次通常${SPORT_VERB[distance[1]] ?? '运动'} ${Number(distance[2])} 公里`
  const race = raceMemory(content, now)
  if (race) return race.ended ? `${race.name}已经结束或取消了` : `你要参加${race.name}，${race.facts.join('，')}`
  return readableDates(content, now)
    .replace(/用户/g, '你')
    .replace(/ ?\brunning\b ?/g, '跑步')
    .replace(/ ?\bcycling\b ?/g, '骑行')
    .trim()
}

/** 待确认的记忆 → 一个能用「对 / 不对」回答的问题。 */
export function memoryQuestion(content: string, now: number = Date.now()): { question: string; facts: string[] } {
  const race = raceMemory(content, now)
  if (race && !race.ended) return { question: `你要参加${race.name}，对吗？`, facts: race.facts }
  return { question: `${memoryText(content, now).replace(/[。.]$/, '')}，对吗？`, facts: [] }
}

/** 分身气泡用的短标签:习惯本身就短,其余取第一个分句。 */
export function memoryLabel(content: string, now: number = Date.now()): string {
  const race = raceMemory(content, now)
  if (race) return race.name
  const first = memoryText(content, now).split(/[，。；：:,]/)[0]
  return first.length > 14 ? `${first.slice(0, 13)}…` : first
}

/** 目标里写到的日期是不是全都过了(没写日期不算过)。 */
export function isPastGoal(type: string, content: string, now: number = Date.now()): boolean {
  if (type !== 'goal') return false
  if (raceMemory(content, now)?.ended) return true
  const dates = [...content.matchAll(ISO_DATE)].map(m => m[0])
  if (!dates.length) return false
  const today = new Date(now + 8 * 3_600_000).toISOString().slice(0, 10)
  return dates.every(date => date < today)
}

/**
 * 过了的目标 → 那几天实际做了什么:「10 月 18 日 户外跑步 21.5 公里」。
 * 一天有好几次运动时取最长的一次。活动表还没读到时返回空,不能说成「没有记录」。
 */
export function pastGoalResults(
  content: string,
  activities: Record<string, ActivityName>,
  now: number = Date.now(),
): string[] {
  const all = Object.values(activities)
  if (!all.length) return []
  const dates = [...new Set([...content.matchAll(ISO_DATE)].map(m => m[0]))].sort()
  return dates.map(date => {
    const [longest] = all
      .filter(activity => dayKey(activity.startTime) === date)
      .sort((a, b) => b.distance - a.distance)
    return `${readableDates(date, now)} ${longest ? `${longest.title} ${kmText(longest.distance)}` : '没有运动记录'}`
  })
}

export function certaintyText(confidence: number): string {
  if (confidence >= 0.85) return '它很确定'
  if (confidence >= 0.7) return '它比较确定'
  return '它还不太确定'
}

/** 证据 → 「哪天、什么事」。同一句话说过几遍只留最近一次,新的在前。 */
export function evidenceLines(evidence: MemoryEvidence[], now: number = Date.now()): Array<{ when: string; text: string }> {
  const seen = new Set<string>()
  return [...evidence]
    .filter(item => item.quote)
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .flatMap(item => {
      const quote = item.quote as string
      const activity = item.source === 'activity' ? /^([^｜]+)｜([\d.]+) km｜(\S+)$/.exec(quote) : null
      const text = activity ? `${activity[1]} ${kmText(Number(activity[2]) * 1000)}`
        : item.source === 'conversation_message' ? `你说「${quote}」` : quote
      const key = activity ? quote : text
      if (seen.has(key)) return []
      seen.add(key)
      const at = activity?.[3] ?? item.createdAt
      return [{ when: at ? dayText(at, now) : '日期未知', text }]
    })
}

// ─── 复盘与日记 ───────────────────────────────────────────────────────────────

/** 没连上模型时按固定句式拼出来的内容,不算 PR 真说的话。 */
export function isTemplate(item: { provider?: string | null; model: string }): boolean {
  return item.provider === 'local-rule' || item.model.startsWith('rule-based')
}

/** 固定句式的复盘 / 周总结 / 日记 → 一行重点;认不出返回 null,由页面直接显示原文。 */
export function templateGist(content: string): string | null {
  const activity = /完成了 \*\*([\d.]+) km\*\*，用时 \*\*([^*]+)\*\*，平均配速 \*\*([^*]+)\*\*，整体看是一次([^。]+?)的训练/.exec(content)
  if (activity) return `用时 ${spaced(activity[2])}，配速 ${activity[3].replace('/km', '')}，${activity[4]}`
  const week = /(?:记录 \*\*|本周 )(\d+) 次(?:\*\*)?活动，(?:累计 \*\*)?([\d.]+) km/.exec(content)
  if (week) return Number(week[1]) === 0 ? '这周没有运动' : `这周运动 ${week[1]} 次，共 ${kmText(Number(week[2]) * 1000)}`
  return null
}
