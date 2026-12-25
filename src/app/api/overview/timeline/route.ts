import { NextResponse } from 'next/server'

import { withAuth } from '@/lib/api-helpers'
import { ensureSchema, getDb } from '@/lib/db'
import { getActivitiesClient } from '@/lib/db/activities-client'
import { buildOverview } from '@/lib/overview-days'

export const dynamic = 'force-dynamic'

/** 概览页的近 14 天:每天几句话 + 最近一次运动/聊天/同步。汇总逻辑在 lib/overview-days.ts。 */
export const GET = withAuth(async () => {
  await ensureSchema()
  const overview = await buildOverview(getDb(), await getActivitiesClient())
  return NextResponse.json(overview, { headers: { 'Cache-Control': 'no-store' } })
})
