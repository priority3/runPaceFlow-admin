/**
 * GET /api/analytics/visits?days=30
 * 主站访问分析页的全部数据,一次给齐,口径见 visit-stats.ts。
 */
import { NextResponse } from 'next/server'

import { withAuth } from '@/lib/api-helpers'
import { ensureSchema, getDb } from '@/lib/db'
import { loadVisitStats } from '@/lib/visit-stats'

export const dynamic = 'force-dynamic'

export const GET = withAuth(async (request) => {
  await ensureSchema()
  const asked = Number(new URL(request.url).searchParams.get('days') || '30')
  // 不是数字时退回 30,免得把 NaN 带进 SQL
  const days = Number.isFinite(asked) ? Math.min(Math.max(Math.round(asked), 1), 90) : 30
  return NextResponse.json(await loadVisitStats(getDb(), days), { headers: { 'Cache-Control': 'no-store' } })
})
