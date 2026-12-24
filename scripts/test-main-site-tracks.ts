/**
 * 主站接口的轨迹坐标回归测试:Keep 的转成 WGS-84,Strava 的不动,其余字段原样。
 * 用法:bun run scripts/test-main-site-tracks.ts
 * 使用临时库,不联网;坐标是公开的转换样例,不是真实轨迹。
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from 'drizzle-orm'

// 先指到临时库再加载业务模块(它们在加载期就读环境变量)
const directory = await mkdtemp(path.join(tmpdir(), 'admin-tracks-test-'))
// Reason: 活动库只认 ACTIVITIES_DATABASE_URL,没设就落到 ./data/shared.db——在日常目录里跑会写进本机真实的活动库
process.env.ACTIVITIES_DATABASE_URL = `file:${directory}/activities.db`
process.env.CONFIG_DATABASE_URL = `file:${directory}/config.db`
delete process.env.ACTIVITIES_DATABASE_AUTH_TOKEN
delete process.env.CONFIG_DATABASE_AUTH_TOKEN

const { getActivitiesDb } = await import('../src/lib/db/activities-client')
const { activities } = await import('../src/lib/db/activities-schema')
const { gcj02ToWgs84 } = await import('../src/lib/gcj02')
const { executeMainSiteQuery } = await import('../src/lib/main-site/queries')

let checks = 0
async function check(name: string, fn: () => void | Promise<void>) {
  await fn()
  checks++
  console.log(`PASS ${name}`)
}

/** 公开的转换样例(上海、深圳、北京),来自 eviltransform 的测试数据。 */
const SAMPLES = [
  { wgs: [31.1774276, 121.5272106], gcj: [31.17530398364597, 121.531541859215] },
  { wgs: [22.543847, 113.912316], gcj: [22.540796131694766, 113.9171764808363] },
  { wgs: [39.911954, 116.377817], gcj: [39.91334545536069, 116.38404722455657] },
]
/** 两点间的近似距离(米),几百米内够准。 */
const meters = ([lat1, lng1]: number[], [lat2, lng2]: number[]) =>
  Math.hypot((lat1 - lat2) * 111_320, (lng1 - lng2) * 111_320 * Math.cos((lat1 * Math.PI) / 180))

const track = SAMPLES[2].gcj.map(Number)
const stored = JSON.stringify([track, [track[0] + 0.001, track[1]]])
const point = (lat: number, lng: number) =>
  `<trkpt lat="${lat}" lon="${lng}"><ele>50.5</ele><time>2026-01-01T00:00:00.000Z</time><extensions><gpxtpx:hr>150</gpxtpx:hr></extensions></trkpt>`
const gpx = `<gpx><trk><name>户外跑步</name><trkseg>${point(track[0], track[1])}${point(track[0] + 0.001, track[1])}</trkseg></trk></gpx>`
const row = (id: string, source: string, extra: object = {}) => ({
  id, title: '户外跑步', type: 'running', source, sourceId: id, startTime: new Date('2026-01-01T00:00:00Z'), endTime: new Date('2026-01-01T00:20:00Z'),
  duration: 1200, distance: 3000, gpxData: gpx, routeCoordinates: stored, ...extra,
})
const firstPoint = (text: string) => /<trkpt lat="([^"]+)" lon="([^"]+)"/.exec(text)!.slice(1, 3).map(Number)

try {
  const db = await getActivitiesDb()
  // 写之前核对连的确实是临时库
  const [opened] = await db.all<{ file: string }>(sql`PRAGMA database_list`)
  assert(opened.file.endsWith(path.join(path.basename(directory), 'activities.db')), `连到了别的库:${opened.file}`)
  await db.insert(activities).values([row('keep', 'keep'), row('strava', 'strava'), row('broken', 'keep', { routeCoordinates: '{' }), row('empty', 'keep', { gpxData: null, routeCoordinates: null })])

  await check('转换公式和公开样例差不到 1 米;境外原样返回', () => {
    for (const { wgs, gcj } of SAMPLES) {
      const { lat, lng } = gcj02ToWgs84({ lat: gcj[0], lng: gcj[1] })
      assert(meters([lat, lng], wgs) < 1)
      assert(meters(gcj, wgs) > 300, '不转会偏几百米')
    }
    assert.deepEqual(gcj02ToWgs84({ lat: 48.8584, lng: 2.2945 }), { lat: 48.8584, lng: 2.2945 })
  })

  await check('首页总览:Keep 转、Strava 不动,坏数据跳过不影响别的', async () => {
    const routes = await executeMainSiteQuery('activities.getMapRoutes', {}) as Array<{ id: string; coordinates: Array<{ lat: number; lng: number }> }>
    assert.deepEqual(routes.map(route => route.id).sort(), ['keep', 'strava'])
    const start = (id: string) => { const { lat, lng } = routes.find(route => route.id === id)!.coordinates[0]; return [lat, lng] }
    assert(meters(start('keep'), SAMPLES[2].wgs) < 1)
    assert.deepEqual(start('strava'), track)
    assert.deepEqual(Object.keys(routes[0]).sort(), ['averagePace', 'coordinates', 'id', 'type'])
  })

  await check('单次轨迹:只换经纬度,时间、海拔、心率和点数不变', async () => {
    const keep = await executeMainSiteQuery('activities.getGpxData', { id: 'keep' }) as string
    assert(meters(firstPoint(keep), SAMPLES[2].wgs) < 1)
    const strip = (text: string) => text.replace(/lat="[^"]+" lon="[^"]+"/g, '')
    assert.equal(strip(keep), strip(gpx))
    assert.equal(await executeMainSiteQuery('activities.getGpxData', { id: 'strava' }), gpx)
    assert.equal(await executeMainSiteQuery('activities.getGpxData', { id: 'empty' }), null)
  })

  await check('整条活动:轨迹和 GPX 都转;坏数据原样返回;库里的值没动', async () => {
    const keep = await executeMainSiteQuery('activities.getById', { id: 'keep' }) as typeof activities.$inferSelect
    assert(meters(JSON.parse(keep.routeCoordinates!)[0], SAMPLES[2].wgs) < 1)
    assert(meters(firstPoint(keep.gpxData!), SAMPLES[2].wgs) < 1)
    assert.equal((await executeMainSiteQuery('activities.getById', { id: 'broken' }) as typeof keep).routeCoordinates, '{')
    const saved = (await db.select().from(activities)).find(item => item.id === 'keep')!
    assert.equal(saved.routeCoordinates, stored)
    assert.equal(saved.gpxData, gpx)
  })

  console.log(`\n全部通过:${checks} 项`)
} finally {
  await rm(directory, { recursive: true, force: true })
}
process.exit(0)
