/**
 * 访问分析页的文案:把统计数字和浏览器标识翻成人话。纯函数,认不出的原样返回。
 */
import { spaced, whenText } from './humanize'
import type { VisitStats } from './visit-stats'

/** 毫秒 → 「1.5 秒」。 */
export function loadText(ms: number): string {
  return `${Number((ms / 1000).toFixed(1))} 秒`
}

/** 秒 → 「40 秒」「3 分钟」。 */
export function stayText(seconds: number): string {
  return seconds < 90 ? `${Math.round(seconds)} 秒` : `${Math.round(seconds / 60)} 分钟`
}

const DEVICE: Record<string, string> = { desktop: '电脑', mobile: '手机', tablet: '平板' }
export function deviceTypeText(type: string): string {
  return DEVICE[type] ?? type
}

const SOURCE: Array<[RegExp, string]> = [
  [/(^|\.)baidu\.com$/, '百度'],
  [/(^|\.)google\./, 'Google'],
  [/(^|\.)bing\.com$/, '必应'],
  [/(^|\.)(weixin|wx)\.qq\.com$/, '微信'],
  [/(^|\.)github\.com$/, 'GitHub'],
]
export function sourceText(host: string): string {
  if (host === 'direct') return '直接打开'
  return SOURCE.find(([pattern]) => pattern.test(host))?.[1] ?? host
}

let regionCodes: Map<string, string> | null = null
/** 英文国家名 → 中文;库里存的是英文名,先反查地区代码再取中文名。 */
export function countryText(name: string): string {
  if (!regionCodes) {
    regionCodes = new Map()
    const long = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
    const short = new Intl.DisplayNames('en', { type: 'region', style: 'short', fallback: 'none' })
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b)
        for (const label of [long.of(code), short.of(code)]) {
          // 旧代码(如 BU)会译成现名,先到先得,保住现行代码
          if (label && !regionCodes.has(label)) regionCodes.set(label, code)
        }
      }
    }
  }
  const code = regionCodes.get(name)
  return (code && new Intl.DisplayNames('zh-Hans', { type: 'region', style: 'short' }).of(code)) || name
}

/** 「en-US」→「英语（美国）」。 */
export function languageText(tag: string): string {
  try {
    return new Intl.DisplayNames('zh-Hans', { type: 'language', languageDisplay: 'standard' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

/** 页头那句结论:来了几个人、比之前多还是少、今天怎么样。 */
export function visitLead(stats: VisitStats, now: number = Date.now()): string {
  if (stats.people === 0) {
    const last = stats.lastVisitAt ? spaced(`上次有人来是${whenText(stats.lastVisitAt, now)}。`) : '还没有人来过。'
    return `最近 ${stats.days} 天没有人来看主站。${last}`
  }
  const diff = stats.previousPeople === null ? null : stats.people - stats.previousPeople
  const compare = diff === null ? '' : diff === 0 ? '，和之前一样多' : `，比之前 ${stats.days} 天${diff > 0 ? '多' : '少'} ${Math.abs(diff)} 个`
  const today = stats.todayViews ? `今天来了 ${stats.todayPeople} 个，看了 ${stats.todayViews} 次。` : '今天还没有人来。'
  return `最近 ${stats.days} 天有 ${stats.people} 个人来看主站${compare}。${today}`
}

/** 看得深不深:一两句话,数字太少时不硬凑比例。 */
export function depthLines(stats: VisitStats): string[] {
  if (stats.visits === 0) return []
  const lines = [`一共来了 ${stats.visits} 趟，看了 ${stats.views} 次页面。`]
  if (stats.singlePageVisits === stats.visits) lines.push(stats.visits === 1 ? '只看了一页就走了。' : '每趟都只看一页就走了。')
  else if (stats.singlePageVisits > 0) lines.push(`有 ${stats.singlePageVisits} 趟只看一页就走了。`)
  if (stats.multiPageSeconds !== null) lines.push(`看了不止一页的，平均待了 ${stayText(stats.multiPageSeconds)}。`)
  lines.push(stats.activityPeople === 0 ? '没有人点开过活动页。' : stats.activityPeople === stats.people ? '每个人都点开过活动页。' : `有 ${stats.activityPeople} 个人点开过活动页。`)
  return lines
}
