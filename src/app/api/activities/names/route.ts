import { desc } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { withAuth } from '@/lib/api-helpers'
import { getActivitiesDb } from '@/lib/db/activities-client'
import { activities } from '@/lib/db/activities-schema'
import type { ActivityName } from '@/lib/humanize'

export const dynamic = 'force-dynamic'

/**
 * 活动编号 → 名字、距离、时间。
 * 复盘列表和访问分析手里只有 act_ 编号,面板靠这张表显示「12 月 2 日 户外跑步 2.65 公里」。
 * 只取四列,不带轨迹(轨迹列很大,而且是位置信息)。
 */
export const GET = withAuth(async () => {
  const db = await getActivitiesDb()
  const rows = await db
    .select({ id: activities.id, title: activities.title, distance: activities.distance, startTime: activities.startTime })
    .from(activities)
    .orderBy(desc(activities.startTime))
  const names: Record<string, ActivityName> = {}
  for (const row of rows) {
    names[row.id] = { title: row.title, distance: row.distance, startTime: row.startTime.toISOString() }
  }
  return NextResponse.json({ activities: names }, { headers: { 'Cache-Control': 'no-store' } })
})
