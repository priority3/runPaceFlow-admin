/**
 * 把库里的内部值翻成面板上能直接读的话:时间、距离、运动类型、页面、任务结果。
 *
 * 全是纯函数,前后端共用。认不出来的值原样返回 —— 宁可露出一个生词,也不瞎猜。
 * PR 的记忆和复盘原文另见 pr-text.ts。
 */

const DAY_MS = 86_400_000
// Reason: 数据、定时任务和 PR 都按东八区算日子;跟着浏览器时区走,「今天」会和任务页对不上。
const CN_OFFSET_MS = 8 * 3_600_000

type TimeInput = string | number | Date

interface CnParts { year: number; month: number; day: number; hour: number; minute: number; weekday: number; dayIndex: number }

/** 东八区没有夏令时,平移 8 小时后按 UTC 取各部分即可。 */
function cnParts(value: TimeInput): CnParts | null {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  if (!Number.isFinite(ms)) return null
  const shifted = new Date(ms + CN_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
    dayIndex: Math.floor((ms + CN_OFFSET_MS) / DAY_MS),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 东八区的日期键,如 2026-12-24;用来把记录按天归组。 */
export function dayKey(value: TimeInput): string {
  const p = cnParts(value)
  return p ? `${p.year}-${pad(p.month)}-${pad(p.day)}` : ''
}

function monthDay(p: CnParts, nowYear: number): string {
  return `${p.year === nowYear ? '' : `${p.year} 年 `}${p.month} 月 ${p.day} 日`
}

/** 「今天」「昨天」「12 月 22 日 周二」。 */
export function dayText(value: TimeInput, now: TimeInput = Date.now()): string {
  const p = cnParts(value)
  const n = cnParts(now)
  if (!p || !n) return '日期未知'
  const diff = n.dayIndex - p.dayIndex
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff === -1) return '明天'
  return `${monthDay(p, n.year)} ${WEEKDAY[p.weekday]}`
}

/** 「3 分钟前」「今天 14:05」「昨天 22:18」「12 月 2 日 22:18」。 */
export function whenText(value: TimeInput | null | undefined, now: TimeInput = Date.now()): string {
  if (value == null || value === '') return '还没有过'
  const p = cnParts(value)
  const n = cnParts(now)
  if (!p || !n) return '时间未知'
  const diffMs = new Date(now).getTime() - new Date(value).getTime()
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚'
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`
  const time = `${p.hour}:${pad(p.minute)}`
  const dayDiff = n.dayIndex - p.dayIndex
  if (dayDiff === 0) return `今天 ${time}`
  if (dayDiff === 1) return `昨天 ${time}`
  if (dayDiff === -1) return `明天 ${time}`
  return `${monthDay(p, n.year)} ${time}`
}

/**
 * 东八区某天零点的秒级时间戳;daysBack = 1 是昨天零点。
 * Reason: 以前各处用 `now - now % 86400 - 8 小时`,东八区 0 点到 8 点之间会算成前一天的零点。
 */
export function cnDayStartSec(nowMs: number, daysBack = 0): number {
  return Math.floor((nowMs + CN_OFFSET_MS) / DAY_MS - daysBack) * (DAY_MS / 1000) - CN_OFFSET_MS / 1000
}

/** 东八区某周一零点的秒级时间戳;weeksBack = 1 是上周一。一周从周一算起。 */
export function cnWeekStartSec(nowMs: number, weeksBack = 0): number {
  const weekday = cnParts(nowMs)?.weekday ?? 1
  return cnDayStartSec(nowMs, (weekday + 6) % 7 + weeksBack * 7)
}

/** 东八区这个月 1 号零点的秒级时间戳。 */
export function cnMonthStartSec(nowMs: number): number {
  return cnDayStartSec(nowMs, (cnParts(nowMs)?.day ?? 1) - 1)
}

/** 汉字和数字挨着时补一个空格:「数据28 分钟前」→「数据 28 分钟前」。只用在自己拼的句子上,别用在活动名上。 */
export function spaced(text: string): string {
  return text.replace(/([\u4e00-\u9fff])(?=\d)/g, '$1 ').replace(/(\d)(?=[\u4e00-\u9fff])/g, '$1 ')
}

/** 相隔几天(按东八区日历日);将来为正。 */
export function daysUntil(value: TimeInput, now: TimeInput = Date.now()): number | null {
  const p = cnParts(value)
  const n = cnParts(now)
  return p && n ? p.dayIndex - n.dayIndex : null
}

/** 米 → 「2.65 公里」「21.1 公里」,去掉没用的尾零。 */
export function kmText(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return '距离未知'
  const km = meters / 1000
  return `${Number(km.toFixed(km < 10 ? 2 : 1))} 公里`
}

/** 分钟 → 「8 小时 6 分」。 */
export function minutesText(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '没有记录'
  const total = Math.round(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} 分钟`
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`
}

/** 秒/公里 → 「6'56"」。先取整再拆,免得出现 6'60"。 */
export function paceText(secondsPerKm: number | null | undefined): string {
  if (!secondsPerKm || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '—'
  const total = Math.round(secondsPerKm)
  return `${Math.floor(total / 60)}'${pad(total % 60)}"`
}

const SPORT: Record<string, string> = {
  running: '跑步', cycling: '骑行', walking: '步行', hiking: '徒步', swimming: '游泳',
}
export function sportText(type: string): string {
  return SPORT[type] ?? type
}

// ─── 主站页面 ─────────────────────────────────────────────────────────────────

export interface ActivityName {
  title: string
  distance: number
  startTime: string
}

/** 主站路径 → 页面名;活动页用活动名和日期,查不到活动才退回「某次运动」。 */
export function pageText(path: string, activities: Record<string, ActivityName> = {}, now: TimeInput = Date.now()): string {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  if (clean === '/') return '首页'
  const match = /^\/activity\/([^/]+)$/.exec(clean)
  if (!match) return clean
  const activity = activities[match[1]]
  if (!activity) return '某次运动（记录已删除）'
  const p = cnParts(activity.startTime)
  const n = cnParts(now)
  const date = p && n ? monthDay(p, n.year) : ''
  return `${date} ${activity.title} ${kmText(activity.distance)}`.trim()
}

// ─── 定时任务 ─────────────────────────────────────────────────────────────────

interface JobCopy { title: string; what: string }

/** 任务 id → 名字和它到底干什么;两个服务的任务 id 有重名,所以分两张表。 */
export const ADMIN_JOBS: Record<string, JobCopy> = {
  sync: { title: '同步运动数据', what: '从 Keep 拉新的运动，拉到后 PR 会写复盘' },
  insights: { title: '给运动写 AI 点评', what: '补上还没有点评的运动，显示在主站活动页' },
  strava_event_drain: { title: '处理 Strava 通知', what: '现在的数据来自 Keep，这项基本不会有事做' },
  retention_cleanup: { title: '清理旧的访问记录', what: '超过保留天数的主站访问数据会被删掉' },
  admin_db_mirror: { title: '异地备份后台数据', what: '把配置和访问数据备份到另一处' },
}
export const PR_JOBS: Record<string, JobCopy> = {
  pr_daily_review: { title: '补写晨间反思', what: '早上收到身体数据时就会写；到点还没有，就在这时补一条' },
  review_catch_up: { title: '补写跑后复盘', what: '检查有没有漏掉复盘的运动' },
  weekly_review: { title: '写周总结', what: '回顾这一周的运动' },
  friend_diary: { title: '写老友日记', what: '用朋友的口吻记下这一周' },
  memory_maintenance: { title: '整理记忆', what: '很久没再出现的事慢慢淡忘，重复的合并' },
  persona_projection: { title: '更新数字分身', what: '记忆或身体数据变了会随时更新，这里每天再核对一次' },
  retention_cleanup: { title: '清理旧的运行记录', what: '超过保留天数的内部记录会被删掉' },
}

export interface JobOutcome { ok: boolean; text: string }

/** 任务写进库里的结果(英文短语)→ 一句话。 */
export function jobOutcome(raw: string | null | undefined): JobOutcome | null {
  if (!raw) return null
  if (raw === 'ok') return { ok: true, text: '成功' }
  const body = raw.replace(/\s*(?:in|\()\s*[\d.]+s\)?$/, '')
  const failed = /^error:\s*([\s\S]*)$/.exec(body)
  if (failed) return { ok: false, text: `失败：${failed[1]}` }
  const skipped = /^skipped:\s*([\s\S]*)$/.exec(body)
  if (skipped) {
    return { ok: true, text: /ADMIN_MIRROR_DATABASE_URL/.test(skipped[1]) ? '没有设置备份位置，跳过了' : `跳过：${skipped[1]}` }
  }
  const count = (pattern: RegExp) => {
    const match = pattern.exec(body)
    return match ? Number(match[1]) : null
  }
  const activities = count(/(\d+) activities/)
  if (activities !== null) return { ok: true, text: activities ? `新增 ${activities} 次运动` : '没有新运动' }
  const insights = count(/(\d+) insights/)
  if (insights !== null) return { ok: true, text: insights ? `写了 ${insights} 条点评` : '没有要写的' }
  const deleted = count(/(\d+) rows deleted/)
  if (deleted !== null) return { ok: true, text: deleted ? `清理了 ${deleted} 条` : '没有要清理的' }
  const events = /(\d+) processed, (\d+) synced, (\d+) failed/.exec(body)
  if (events) {
    if (Number(events[3]) > 0) return { ok: false, text: `处理了 ${events[1]} 条，${events[3]} 条失败` }
    return { ok: true, text: Number(events[1]) ? `处理了 ${events[1]} 条` : '没有新通知' }
  }
  const mirrored = /(\d+) tables, (\d+) rows/.exec(body)
  if (mirrored) return { ok: true, text: `备份了 ${mirrored[2]} 条` }
  return { ok: true, text: body.replace(/^success:\s*/, '') }
}

/** 手动触发接口返回的英文结果 → 一句话。 */
export function manualRunText(message: string): string {
  const synced = /^Synced (\d+) activities$/.exec(message)
  if (synced) return Number(synced[1]) ? `同步好了，新增 ${synced[1]} 次运动` : '同步好了，没有新的运动'
  const generated = /^Generated (\d+) insights$/.exec(message)
  if (generated) return Number(generated[1]) ? `写好了 ${generated[1]} 条点评` : '每次运动都已经有点评了'
  return message
}

// ─── PR 的运行记录 ────────────────────────────────────────────────────────────

const RUN_TRIGGER: Record<string, string> = {
  user_question: '回答你的问题',
  activity_synced: '给一次运动写复盘',
  manual_review: '按你的要求重写复盘',
  daily_review: '写晨间反思',
  weekly_review: '写周总结',
  friend_diary: '写老友日记',
}
export function runText(trigger: string): string {
  return RUN_TRIGGER[trigger] ?? trigger
}

const RUN_STEP: Record<string, string> = {
  load_facts: '读取数据',
  build_context: '整理资料',
  draft_response: '让模型写内容',
  persist_output: '保存结果',
}
export function runStepText(step: string | null): string {
  return step ? RUN_STEP[step] ?? step : '开始之前'
}

// ─── 设备 ─────────────────────────────────────────────────────────────────────

/** 浏览器标识(User-Agent)→ 「iPhone · 微信」。认不出就说未知,不把整串标识摆出来。 */
export function deviceText(userAgent: string | null | undefined): string {
  if (!userAgent) return '未知设备'
  const device = /iPhone/.test(userAgent) ? 'iPhone'
    : /iPad/.test(userAgent) ? 'iPad'
      : /Android/.test(userAgent) ? '安卓手机'
        : /Macintosh|Mac OS X/.test(userAgent) ? 'Mac 电脑'
          : /Windows/.test(userAgent) ? 'Windows 电脑'
            : /Linux/.test(userAgent) ? 'Linux 电脑' : '未知设备'
  // Reason: 顺序不能换 —— Edge 的标识里也带 Chrome,Chrome 的标识里也带 Safari。
  const browser = /MicroMessenger/.test(userAgent) ? '微信'
    : /Edg/.test(userAgent) ? 'Edge'
      : /Chrome|CriOS/.test(userAgent) ? 'Chrome'
        : /Firefox|FxiOS/.test(userAgent) ? 'Firefox'
          : /Safari/.test(userAgent) ? 'Safari' : ''
  return browser ? `${device} · ${browser}` : device
}
