/**
 * 概览页「最近每天发生了什么」:把八张表的流水,归成每天几句话。
 *
 * 原先逐条列事件,每小时的同步、每次任务执行、每个访问路径都占一行,
 * 真正想看的运动和聊天被淹没。这里按天汇总,只说有内容的部分。
 */
import type { Client } from '@libsql/client'

import { cnDayStartSec, dayKey, kmText } from './humanize'

const DAYS = 14
const DAY_SEC = 86_400

export interface OverviewDay {
  date: string
  /** 按重要程度排好的几句话,运动在最前。 */
  lines: string[]
  activities: number
  chats: number
  words: number
  visits: number
}

export interface OverviewTimeline {
  generatedAt: string
  /** 由远及近的 14 天。 */
  days: OverviewDay[]
  latestActivity: { title: string; distance: number; startTime: string } | null
  latestSyncAt: string | null
  latestChatAt: string | null
  /** 最近一次同步是不是失败的。 */
  syncError: string | null
  /** 没读出来的来源;页面据此说明「少了哪些」,不把读失败当成没发生。 */
  missing: string[]
}

const REVIEW_TEXT: Record<string, string> = {
  pr_recovery_review: '晨间反思', pr_activity_review: '跑后复盘', pr_weekly_review: '周总结',
}

type Row = Record<string, unknown>
const text = (value: unknown) => (value == null ? '' : String(value))
const iso = (seconds: unknown) => new Date(Number(seconds) * 1000).toISOString()

/** 近 14 天的日期键,由远及近,最后一个是今天。 */
export function recentDates(nowMs: number): string[] {
  return Array.from({ length: DAYS }, (_, i) => dayKey(nowMs - (DAYS - 1 - i) * DAY_SEC * 1000))
}

/** 这 14 天从哪一秒开始(东八区零点)。 */
export function windowStart(nowMs: number): number {
  return cnDayStartSec(nowMs, DAYS - 1)
}

export async function buildOverview(admin: Client, shared: Client, nowMs: number = Date.now()): Promise<OverviewTimeline> {
  const start = windowStart(nowMs)
  const missing = new Set<string>()

  // 单张表读失败只少这一项,其余照常
  async function read(label: string, client: Client, sql: string, args: Array<string | number> = [start]): Promise<Row[]> {
    try {
      return (await client.execute({ sql, args })).rows as unknown as Row[]
    } catch (error) {
      console.warn(`[overview] ${label}读取失败:`, error)
      missing.add(label)
      return []
    }
  }

  // Reason: activities 有轨迹列(整张表几十 MB),只点名要用的列,别用 SELECT *。
  const [activities, latestActivity, chats, latestChat, reviews, syncs, latestSync, visits, configs] = await Promise.all([
    read('运动', shared, 'SELECT title, distance, start_time AS at FROM activities WHERE start_time >= ? ORDER BY start_time DESC'),
    read('运动', shared, 'SELECT title, distance, start_time AS at FROM activities ORDER BY start_time DESC LIMIT 1', []),
    read('聊天', shared, "SELECT created_at AS at FROM conversation_messages WHERE role = 'user' AND created_at >= ?"),
    read('聊天', shared, "SELECT MAX(created_at) AS at FROM conversation_messages WHERE role = 'user'", []),
    read('PR 写的内容', shared, 'SELECT kind, created_at AS at FROM activity_reviews WHERE created_at >= ?'),
    read('同步记录', shared, "SELECT activities_count AS n, started_at AS at FROM sync_logs WHERE started_at >= ? AND status = 'failed'"),
    read('同步记录', shared, 'SELECT status, error_message AS error, started_at AS at FROM sync_logs ORDER BY started_at DESC LIMIT 1', []),
    // 爬虫也会留下访问记录,不算「人」
    read('主站访问', admin, "SELECT created_at AS at, visitor_id AS visitor FROM page_views WHERE created_at >= ? AND COALESCE(device_type, '') != 'bot'"),
    read('配置改动', admin, 'SELECT key, created_at AS at FROM app_setting_audit_logs WHERE created_at >= ?'),
  ])

  const byDay = (rows: Row[]) => {
    const map = new Map<string, Row[]>()
    for (const row of rows) {
      const key = dayKey(Number(row.at) * 1000)
      const list = map.get(key)
      if (list) list.push(row)
      else map.set(key, [row])
    }
    return (date: string) => map.get(date) ?? []
  }
  const on = {
    activities: byDay(activities), chats: byDay(chats), reviews: byDay(reviews),
    syncs: byDay(syncs), visits: byDay(visits), configs: byDay(configs),
  }

  const days = recentDates(nowMs).map((date): OverviewDay => {
    const dayActivities = on.activities(date)
    const dayReviews = on.reviews(date)
    const dayVisits = on.visits(date)
    const kinds = [...new Set(dayReviews.map(row => REVIEW_TEXT[text(row.kind)] ?? text(row.kind)))]
    const settings = new Set(on.configs(date).map(row => text(row.key))).size
    const visitors = new Set(dayVisits.map(row => text(row.visitor))).size
    return {
      date,
      activities: dayActivities.length,
      chats: on.chats(date).length,
      words: dayReviews.length,
      visits: dayVisits.length,
      lines: [
        ...dayActivities.map(row => `${text(row.title)} ${kmText(Number(row.distance))}`),
        on.chats(date).length ? `跟 PR 说了 ${on.chats(date).length} 句话` : '',
        kinds.length ? `PR 写了${kinds.join('、')}` : '',
        on.syncs(date).length ? `有 ${on.syncs(date).length} 次同步没成功` : '',
        dayVisits.length ? `${visitors} 个人看了主站，共 ${dayVisits.length} 次` : '',
        settings ? `改了 ${settings} 项配置` : '',
      ].filter(Boolean),
    }
  })

  const last = latestActivity[0]
  const sync = latestSync[0]
  return {
    generatedAt: new Date(nowMs).toISOString(),
    days,
    latestActivity: last ? { title: text(last.title), distance: Number(last.distance), startTime: iso(last.at) } : null,
    latestSyncAt: sync?.at ? iso(sync.at) : null,
    latestChatAt: latestChat[0]?.at ? iso(latestChat[0].at) : null,
    syncError: sync && text(sync.status) === 'failed' ? text(sync.error) || '没有留下原因' : null,
    missing: [...missing],
  }
}
