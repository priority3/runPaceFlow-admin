/**
 * 主站访问统计:一次读出所选时间范围,所有数字同一个口径。
 *
 * 旧版二十来个查询各算各的:切换时间范围只对一半数字生效,爬虫也被算成访客。
 * 这里统一成:只看所选范围、只算人(爬虫另外报个数)、按东八区分天。
 */
import type { Client } from '@libsql/client'

import { cnDayStartSec, dayKey } from './humanize'

const DAY_SEC = 86_400
/** 中间停了半小时以上,算又来了一趟。 */
const VISIT_GAP_SEC = 1800
const ONLINE_SEC = 300

export interface Share { name: string; people: number }

export interface PageStat {
  path: string
  views: number
  people: number
  /** 看到这里就离开的次数。 */
  exits: number
  clicks: number
}

export interface VisitError { message: string; path: string; file: string | null; count: number; lastAt: string }

export interface VisitStats {
  days: number
  views: number
  people: number
  visits: number
  /** 前一段同样长的时间;那时还没开始记录就是 null,免得把「没记」说成「没人来」。 */
  previousPeople: number | null
  todayViews: number
  todayPeople: number
  /** 上一次有人来的时间,不受范围限制。 */
  lastVisitAt: string | null
  botViews: number
  /** 只看一页就走的到访次数。 */
  singlePageVisits: number
  /** 看了不止一页的到访,从第一页到最后一页平均隔了多久。 */
  multiPageSeconds: number | null
  /** 点开过活动页的人数。 */
  activityPeople: number
  online: Array<{ path: string; country: string | null; city: string | null; device: string | null }>
  daily: Array<{ date: string; views: number; people: number; loadMs: number | null }>
  hours: number[]
  pages: PageStat[]
  moves: Array<{ from: string; to: string; count: number }>
  sources: Share[]
  countries: Share[]
  cities: Share[]
  devices: Share[]
  systems: Share[]
  browsers: Share[]
  languages: Share[]
  timezones: Share[]
  /** 打开速度;slowMs = 最慢的那 5% 从多少毫秒起。 */
  load: { averageMs: number; slowMs: number; samples: number } | null
  errors: { total: number; items: VisitError[] }
}

interface VisitRow {
  at: number
  path: string
  referrer: string | null
  visitor: string
  session: string
  browser: string | null
  os: string | null
  device: string | null
  country: string | null
  city: string | null
  language: string | null
  timezone: string | null
  loadMs: number | null
}

// Reason: 早期记录可能没有访客编号,退到 IP 摘要,再不行就一行算一个人。
const VISITOR = "COALESCE(NULLIF(visitor_id, ''), ip_hash, 'row-' || id)"
const HUMAN = "COALESCE(device_type, '') != 'bot'"

/** 来源只留域名;没有来源是直接打开。 */
function sourceHost(referrer: string | null): string {
  if (!referrer) return 'direct'
  try {
    return new URL(referrer).hostname
  } catch {
    return referrer
  }
}

/** 按人数排;同一个人用过两种设备,两边各算一次。没记到的不列。 */
function shares(rows: VisitRow[], pick: (row: VisitRow) => string | null): Share[] {
  const people = new Map<string, Set<string>>()
  for (const row of rows) {
    const name = pick(row)
    if (!name || name === 'Unknown') continue
    const set = people.get(name)
    if (set) set.add(row.visitor)
    else people.set(name, new Set([row.visitor]))
  }
  return [...people].map(([name, set]) => ({ name, people: set.size })).sort((a, b) => b.people - a.people)
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const countPeople = (rows: VisitRow[]) => new Set(rows.map(row => row.visitor)).size

/**
 * 把页面按到访分组,每组按时间排好。
 * Reason: 会话编号跟着浏览器标签页走,标签页开一整夜还是同一个编号;不按间隔切开,会算成「待了十小时」。
 */
function groupVisits(rows: VisitRow[]): VisitRow[][] {
  const visits: VisitRow[][] = []
  const open = new Map<string, VisitRow[]>()
  for (const row of rows) {
    const current = open.get(row.session)
    if (current && row.at - current[current.length - 1].at < VISIT_GAP_SEC) {
      current.push(row)
      continue
    }
    const visit = [row]
    open.set(row.session, visit)
    visits.push(visit)
  }
  return visits
}

function pageStats(rows: VisitRow[], visits: VisitRow[][], clicks: Map<string, number>): PageStat[] {
  const exits = new Map<string, number>()
  for (const visit of visits) {
    const last = visit[visit.length - 1].path
    exits.set(last, (exits.get(last) ?? 0) + 1)
  }
  const byPath = new Map<string, VisitRow[]>()
  for (const row of rows) byPath.set(row.path, [...(byPath.get(row.path) ?? []), row])
  return [...byPath].map(([path, list]) => ({
    path, views: list.length, people: countPeople(list), exits: exits.get(path) ?? 0, clicks: clicks.get(path) ?? 0,
  })).sort((a, b) => b.views - a.views)
}

function pageMoves(visits: VisitRow[][]): VisitStats['moves'] {
  const moves = new Map<string, { from: string; to: string; count: number }>()
  for (const visit of visits) {
    for (let i = 1; i < visit.length; i++) {
      const [prev, next] = [visit[i - 1], visit[i]]
      if (prev.path === next.path) continue
      const key = `${prev.path}\n${next.path}`
      const move = moves.get(key)
      if (move) move.count++
      else moves.set(key, { from: prev.path, to: next.path, count: 1 })
    }
  }
  return [...moves.values()].sort((a, b) => b.count - a.count)
}

function loadSpeed(rows: VisitRow[]): VisitStats['load'] {
  const times = rows.map(row => row.loadMs).filter((ms): ms is number => ms !== null && ms > 0).sort((a, b) => a - b)
  if (!times.length) return null
  return {
    averageMs: average(times),
    slowMs: times[Math.min(times.length - 1, Math.floor(times.length * 0.95))],
    samples: times.length,
  }
}

export async function loadVisitStats(client: Client, days: number, nowMs: number = Date.now()): Promise<VisitStats> {
  const start = cnDayStartSec(nowMs, days - 1)
  const previousStart = start - days * DAY_SEC
  const todayStart = cnDayStartSec(nowMs)

  const [views, previous, edges, bots, clicks, errors] = await Promise.all([
    client.execute({
      sql: `SELECT created_at AS at, path, referrer, ${VISITOR} AS visitor,
              COALESCE(NULLIF(session_id, ''), ${VISITOR}) AS session, browser, os, device_type AS device,
              country, city, language, timezone, load_time AS load_ms
            FROM page_views WHERE created_at >= ? AND ${HUMAN} ORDER BY created_at, id`,
      args: [start],
    }),
    client.execute({
      sql: `SELECT COUNT(DISTINCT ${VISITOR}) AS people FROM page_views WHERE created_at >= ? AND created_at < ? AND ${HUMAN}`,
      args: [previousStart, start],
    }),
    // 最早一条连爬虫一起看:它说明那时已经在记录了
    client.execute(`SELECT MIN(created_at) AS first, MAX(CASE WHEN ${HUMAN} THEN created_at END) AS last FROM page_views`),
    client.execute({ sql: "SELECT COUNT(*) AS n FROM page_views WHERE created_at >= ? AND device_type = 'bot'", args: [start] }),
    client.execute({ sql: 'SELECT path, COUNT(*) AS n FROM click_events WHERE created_at >= ? GROUP BY path', args: [start] }),
    client.execute({
      sql: `SELECT message, path, filename, COUNT(*) AS n, MAX(created_at) AS last FROM error_events
            WHERE created_at >= ? GROUP BY message, path, filename ORDER BY last DESC`,
      args: [start],
    }),
  ])

  const str = (value: unknown) => (value == null || value === '' ? null : String(value))
  const rows: VisitRow[] = views.rows.map(r => ({
    at: Number(r.at), path: String(r.path), referrer: str(r.referrer), visitor: String(r.visitor), session: String(r.session),
    browser: str(r.browser), os: str(r.os), device: str(r.device), country: str(r.country), city: str(r.city),
    language: str(r.language), timezone: str(r.timezone), loadMs: r.load_ms == null ? null : Number(r.load_ms),
  }))

  const visits = groupVisits(rows)
  const multi = visits.filter(visit => visit.length > 1)
  const today = rows.filter(row => row.at >= todayStart)
  // 同一个人只留最后看的那一页
  const online = new Map(rows.filter(row => row.at >= nowMs / 1000 - ONLINE_SEC).map(row => [row.visitor, row]))
  const edge = edges.rows[0]
  const byDate = new Map<string, VisitRow[]>()
  for (const row of rows) {
    const date = dayKey(row.at * 1000)
    byDate.set(date, [...(byDate.get(date) ?? []), row])
  }

  return {
    days,
    views: rows.length,
    people: countPeople(rows),
    visits: visits.length,
    previousPeople: edge?.first != null && Number(edge.first) <= previousStart ? Number(previous.rows[0]?.people ?? 0) : null,
    todayViews: today.length,
    todayPeople: countPeople(today),
    lastVisitAt: edge?.last != null ? new Date(Number(edge.last) * 1000).toISOString() : null,
    botViews: Number(bots.rows[0]?.n ?? 0),
    singlePageVisits: visits.length - multi.length,
    multiPageSeconds: multi.length ? average(multi.map(visit => visit[visit.length - 1].at - visit[0].at)) : null,
    activityPeople: countPeople(rows.filter(row => row.path.startsWith('/activity/'))),
    online: [...online.values()].map(({ path, country, city, device }) => ({ path, country, city, device })),
    daily: Array.from({ length: days }, (_, i) => {
      const date = dayKey((start + i * DAY_SEC) * 1000)
      const list = byDate.get(date) ?? []
      return { date, views: list.length, people: countPeople(list), loadMs: loadSpeed(list)?.averageMs ?? null }
    }),
    hours: Array.from({ length: 24 }, (_, hour) => rows.filter(row => new Date((row.at + 8 * 3600) * 1000).getUTCHours() === hour).length),
    pages: pageStats(rows, visits, new Map(clicks.rows.map(r => [String(r.path), Number(r.n)]))),
    moves: pageMoves(visits),
    // Reason: 主站是单页应用,站内跳转时 referrer 不变,取每次到访的第一页就够了。
    sources: shares(visits.map(visit => visit[0]), row => sourceHost(row.referrer)),
    countries: shares(rows, row => row.country),
    cities: shares(rows, row => row.city),
    devices: shares(rows, row => row.device),
    systems: shares(rows, row => row.os),
    browsers: shares(rows, row => row.browser),
    languages: shares(rows, row => row.language),
    timezones: shares(rows, row => row.timezone),
    load: loadSpeed(rows),
    errors: {
      total: errors.rows.reduce((sum, r) => sum + Number(r.n), 0),
      items: errors.rows.map(r => ({
        message: String(r.message), path: String(r.path), file: str(r.filename),
        count: Number(r.n), lastAt: new Date(Number(r.last) * 1000).toISOString(),
      })),
    },
  }
}
