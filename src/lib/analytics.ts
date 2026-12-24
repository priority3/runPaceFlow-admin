/**
 * 主站访问记录的写入。读取和统计在 visit-stats.ts。
 */

import { ensureSchema, getDb } from './db'

// ─── Track Page View ─────────────────────────────────────────────────────────

export interface TrackPageViewInput {
  path: string
  referrer?: string
  userAgent?: string
  ip?: string
  visitorId?: string
  sessionId?: string
  browser?: string
  os?: string
  deviceType?: string
  country?: string | null
  city?: string | null
  region?: string | null
  language?: string
  timezone?: string
  loadTime?: number | null
  scrollDepth?: number | null
  abTests?: Record<string, string> | null
}

function hashIp(ip: string): string {
  let hash = 0
  for (let i = 0; i < ip.length; i++) {
    const char = ip.charCodeAt(i)
    hash = ((hash << 5) - hash + char) | 0
  }
  return `h_${Math.abs(hash).toString(36)}`
}

export async function trackPageView(input: TrackPageViewInput): Promise<void> {
  await ensureSchema()
  const db = getDb()

  await db.execute({
    sql: `INSERT INTO page_views (path, referrer, user_agent, ip_hash, visitor_id, session_id, browser, os, device_type, country, city, region, language, timezone, load_time, scroll_depth, ab_tests, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())`,
    args: [
      input.path,
      input.referrer ?? null,
      input.userAgent ?? null,
      input.ip ? hashIp(input.ip) : null,
      input.visitorId ?? null,
      input.sessionId ?? null,
      input.browser ?? null,
      input.os ?? null,
      input.deviceType ?? null,
      input.country ?? null,
      input.city ?? null,
      input.region ?? null,
      input.language ?? null,
      input.timezone ?? null,
      input.loadTime ?? null,
      input.scrollDepth ?? null,
      input.abTests ? JSON.stringify(input.abTests) : null,
    ],
  })
}
