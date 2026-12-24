/**
 * cron 表达式 ↔ 人能读的执行时间。
 *
 * 面板上只出现「每天 12:00」「每周日 20:00」这类说法;cron 原文只在自定义时露出来。
 * 认不出来的写法一律归为 custom,原样保留,绝不猜。
 */

export type Schedule =
  | { kind: 'minutes'; every: number }
  | { kind: 'hourly'; minute: number }
  | { kind: 'daily'; hour: number; minute: number }
  | { kind: 'weekly'; weekday: number; hour: number; minute: number }
  | { kind: 'custom'; expression: string }

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const pad = (n: number) => String(n).padStart(2, '0')
const isNumber = (s: string) => /^\d{1,2}$/.test(s)

function inRange(value: string, max: number): boolean {
  return isNumber(value) && Number(value) <= max
}

export function parseSchedule(cron: string): Schedule {
  const custom: Schedule = { kind: 'custom', expression: cron.trim() }
  const fields = cron.trim().split(/\s+/)
  if (fields.length !== 5) return custom
  const [minute, hour, dayOfMonth, month, weekday] = fields
  if (dayOfMonth !== '*' || month !== '*') return custom

  const step = /^\*\/(\d{1,2})$/.exec(minute)
  if (step && hour === '*' && weekday === '*') {
    const every = Number(step[1])
    // Reason: 分钟步长不能整除 60 时(如 */7),整点前后的间隔并不均匀,说「每 7 分钟」是错的。
    return every > 0 && 60 % every === 0 ? { kind: 'minutes', every } : custom
  }
  if (!inRange(minute, 59)) return custom
  if (hour === '*' && weekday === '*') return { kind: 'hourly', minute: Number(minute) }
  if (!inRange(hour, 23)) return custom
  if (weekday === '*') return { kind: 'daily', hour: Number(hour), minute: Number(minute) }
  // cron 里 0 和 7 都是周日
  if (/^[0-7]$/.test(weekday)) {
    return { kind: 'weekly', weekday: Number(weekday) % 7, hour: Number(hour), minute: Number(minute) }
  }
  return custom
}

export function buildCron(schedule: Schedule): string {
  switch (schedule.kind) {
    case 'minutes': return `*/${schedule.every} * * * *`
    case 'hourly': return `${schedule.minute} * * * *`
    case 'daily': return `${schedule.minute} ${schedule.hour} * * *`
    case 'weekly': return `${schedule.minute} ${schedule.hour} * * ${schedule.weekday}`
    case 'custom': return schedule.expression.trim()
  }
}

/** 一天里固定几个钟点、分钟相同的写法,如 `17 9,15,21 * * *`。 */
function severalTimesADay(expression: string): string | null {
  const match = /^(\d{1,2}) (\d{1,2}(?:,\d{1,2})+) \* \* \*$/.exec(expression)
  if (!match) return null
  const hours = match[2].split(',')
  if (Number(match[1]) > 59 || hours.some(h => Number(h) > 23)) return null
  return `每天 ${hours.map(h => `${Number(h)}:${pad(Number(match[1]))}`).join('、')}`
}

export function describeSchedule(cron: string): string {
  const schedule = parseSchedule(cron)
  switch (schedule.kind) {
    case 'minutes': return `每 ${schedule.every} 分钟`
    case 'hourly': return schedule.minute === 0 ? '每小时整点' : `每小时第 ${schedule.minute} 分钟`
    case 'daily': return `每天 ${schedule.hour}:${pad(schedule.minute)}`
    case 'weekly': return `每${WEEKDAYS[schedule.weekday]} ${schedule.hour}:${pad(schedule.minute)}`
    case 'custom': return severalTimesADay(schedule.expression) ?? `自定义时间（${schedule.expression}）`
  }
}
