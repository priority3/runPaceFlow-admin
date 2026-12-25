/**
 * 概览和访问分析的统计测试:日子有没有分对、爬虫有没有混进来、切范围是不是全都跟着变。
 * 用法:bun run scripts/test-panel-stats.ts
 * 只用内存库,数据全是编的。
 */
import assert from 'node:assert/strict'

import { createClient } from '@libsql/client'

import { personaStory, type PersonaEvent } from '../src/app/dashboard/components/persona-shared'
import { cnDayStartSec, cnMonthStartSec, cnWeekStartSec, spaced } from '../src/lib/humanize'
import { buildOverview } from '../src/lib/overview-days'
import { loadVisitStats } from '../src/lib/visit-stats'
import { countryText, depthLines, languageText, sourceText, visitLead } from '../src/lib/visit-text'

let checks = 0
async function check(name: string, fn: () => void | Promise<void>) {
  await fn()
  checks++
  console.log(`PASS ${name}`)
}

// 故意选凌晨:旧算法在 0 点到 8 点之间会把「今天」算成昨天
const NOW = Date.parse('2026-12-24T02:00:00+08:00')
const sec = (text: string) => Date.parse(`${text}+08:00`) / 1000

const admin = createClient({ url: ':memory:' })
await admin.batch([
  `CREATE TABLE page_views (id INTEGER PRIMARY KEY, path TEXT, referrer TEXT, ip_hash TEXT, visitor_id TEXT, session_id TEXT,
    browser TEXT, os TEXT, device_type TEXT, country TEXT, city TEXT, language TEXT, timezone TEXT, load_time INTEGER, created_at INTEGER)`,
  'CREATE TABLE click_events (path TEXT, created_at INTEGER)',
  'CREATE TABLE error_events (message TEXT, filename TEXT, path TEXT, created_at INTEGER)',
  'CREATE TABLE app_setting_audit_logs (key TEXT, created_at INTEGER)',
], 'write')

async function view(at: string, path: string, visitor: string | null, session: string | null, extra: Record<string, string | number> = {}) {
  const row: Record<string, string | number | null> = { path, visitor_id: visitor, session_id: session, device_type: 'desktop', created_at: sec(at), ...extra }
  const keys = Object.keys(row)
  await admin.execute({ sql: `INSERT INTO page_views (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, args: Object.values(row) })
}

await view('2026-11-01T10:00:00', '/', 'v-old', 's-old')
await view('2026-12-20T09:00:00', '/', 'v-a', 's-1', { referrer: 'https://m.baidu.com/x?y=1', load_time: 1000, country: 'Japan' })
await view('2026-12-20T09:01:00', '/activity/act_x', 'v-a', 's-1', { referrer: 'https://m.baidu.com/x?y=1' })
// 同一个标签页,隔了一夜又看:算另一趟
await view('2026-12-21T08:00:00', '/', 'v-a', 's-1', { load_time: 5000 })
await view('2026-12-23T23:30:00', '/', 'v-b', 's-2', { device_type: 'mobile' })
await view('2026-12-24T01:58:00', '/', 'v-b', 's-3', { device_type: 'mobile' })
await view('2026-12-24T01:00:00', '/', 'bot-1', 's-bot', { device_type: 'bot', load_time: 90000 })
await admin.execute({ sql: 'INSERT INTO click_events VALUES (?, ?)', args: ['/', sec('2026-12-20T09:00:10')] })
await admin.execute({ sql: 'INSERT INTO error_events VALUES (?, ?, ?, ?)', args: ['坏了', null, '/', sec('2026-12-20T09:00:20')] })

await check('东八区零点,凌晨也不会退到前一天', () => {
  assert.equal(cnDayStartSec(NOW), sec('2026-12-24T00:00:00'))
  assert.equal(cnDayStartSec(NOW, 1), sec('2026-12-23T00:00:00'))
  assert.equal(cnDayStartSec(Date.parse('2026-12-24T00:00:00+08:00')), sec('2026-12-24T00:00:00'))
  assert.equal(cnDayStartSec(Date.parse('2026-12-24T23:59:59+08:00')), sec('2026-12-24T00:00:00'))
})

await check('一周从周一算,周日那天仍属于这一周', () => {
  assert.equal(cnWeekStartSec(NOW), sec('2026-12-21T00:00:00'))
  assert.equal(cnWeekStartSec(Date.parse('2026-12-27T23:00:00+08:00')), sec('2026-12-21T00:00:00'))
  assert.equal(cnWeekStartSec(Date.parse('2026-12-28T00:30:00+08:00')), sec('2026-12-28T00:00:00'))
  assert.equal(cnWeekStartSec(NOW, 1), sec('2026-12-14T00:00:00'))
  assert.equal(cnMonthStartSec(NOW), sec('2026-12-01T00:00:00'))
  assert.equal(cnMonthStartSec(Date.parse('2027-01-01T03:00:00+08:00')), sec('2027-01-01T00:00:00'))
})

await check('只算人,爬虫单独报数', async () => {
  const stats = await loadVisitStats(admin, 7, NOW)
  assert.equal(stats.people, 2)
  assert.equal(stats.views, 5)
  assert.equal(stats.botViews, 1)
  assert.equal(stats.todayViews, 1)
  assert.equal(stats.load?.samples, 2)
  assert.equal(stats.load?.averageMs, 3000)
  assert.deepEqual(stats.devices, [{ name: 'desktop', people: 1 }, { name: 'mobile', people: 1 }])
  assert.equal(stats.online.length, 1)
})

await check('隔了半小时以上算另一趟,停留时间不会虚高', async () => {
  const stats = await loadVisitStats(admin, 7, NOW)
  assert.equal(stats.visits, 4)
  assert.equal(stats.singlePageVisits, 3)
  assert.equal(stats.multiPageSeconds, 60)
  assert.deepEqual(stats.moves, [{ from: '/', to: '/activity/act_x', count: 1 }])
  assert.equal(stats.activityPeople, 1)
  const home = stats.pages.find(page => page.path === '/')
  assert.deepEqual(home, { path: '/', views: 4, people: 2, exits: 3, clicks: 1 })
})

await check('切时间范围,所有数字都跟着变', async () => {
  const week = await loadVisitStats(admin, 3, NOW)
  assert.equal(week.people, 1)
  assert.deepEqual(week.pages.map(page => page.path), ['/'])
  assert.equal(week.errors.total, 0)
  assert.equal(week.daily.length, 3)
  assert.deepEqual(week.daily.map(day => [day.date, day.views]), [['2026-12-22', 0], ['2026-12-23', 1], ['2026-12-24', 1]])
  // 前三天有 v-a 来过;再往前更早就有记录,可以比
  assert.equal(week.previousPeople, 1)
  // 前一段早于第一条记录,不能说「之前没人来」
  assert.equal((await loadVisitStats(admin, 90, NOW)).previousPeople, null)
})

await check('一句话结论', async () => {
  const stats = await loadVisitStats(admin, 7, NOW)
  assert.equal(visitLead(stats, NOW), '最近 7 天有 2 个人来看主站，比之前 7 天多 2 个。今天来了 1 个，看了 1 次。')
  assert.equal(depthLines(stats).join(''), '一共来了 4 趟，看了 5 次页面。有 3 趟只看一页就走了。看了不止一页的，平均待了 60 秒。有 1 个人点开过活动页。')
  const empty = await loadVisitStats(admin, 7, Date.parse('2027-02-01T12:00:00+08:00'))
  assert.equal(visitLead(empty, Date.parse('2027-02-01T12:00:00+08:00')), '最近 7 天没有人来看主站。上次有人来是 2026 年 12 月 24 日 1:58。')
})

await check('地区、语言、来源翻成中文,认不出的原样留着', () => {
  assert.equal(countryText('Japan'), '日本')
  assert.equal(countryText('Hong Kong'), '香港')
  assert.equal(countryText('Atlantis'), 'Atlantis')
  assert.match(languageText('zh-CN'), /中文/)
  assert.equal(sourceText('m.baidu.com'), '百度')
  assert.equal(sourceText('notbaidu.com'), 'notbaidu.com')
  assert.equal(sourceText('direct'), '直接打开')
})

await check('概览:按天归好,坏一张表只少那一项', async () => {
  const shared = createClient({ url: ':memory:' })
  await shared.batch([
    'CREATE TABLE activities (title TEXT, distance REAL, start_time INTEGER)',
    'CREATE TABLE conversation_messages (role TEXT, created_at INTEGER)',
    'CREATE TABLE sync_logs (activities_count INTEGER, status TEXT, error_message TEXT, started_at INTEGER)',
    { sql: 'INSERT INTO activities VALUES (?, ?, ?)', args: ['户外跑步', 5000, sec('2026-12-23T23:50:00')] },
    { sql: "INSERT INTO conversation_messages VALUES ('user', ?)", args: [sec('2026-12-24T00:10:00')] },
    { sql: "INSERT INTO sync_logs VALUES (0, 'failed', '连不上', ?)", args: [sec('2026-12-24T01:00:00')] },
  ], 'write')
  const overview = await buildOverview(admin, shared, NOW)
  assert.equal(overview.days.length, 14)
  const [yesterday, today] = overview.days.slice(-2)
  assert.deepEqual([yesterday.date, yesterday.lines], ['2026-12-23', ['户外跑步 5 公里', '1 个人看了主站，共 1 次']])
  // 今天那条爬虫访问不算
  assert.deepEqual([today.date, today.lines], ['2026-12-24', ['跟 PR 说了 1 句话', '有 1 次同步没成功', '1 个人看了主站，共 1 次']])
  assert.equal(overview.syncError, '连不上')
  // activity_reviews 表故意没建
  assert.deepEqual(overview.missing, ['PR 写的内容'])
})

await check('分身的变化:同一天来回变的合成一句,没变的不提', () => {
  const event = (id: string, at: string, traitKey: string, before: unknown, after: unknown): PersonaEvent =>
    ({ id, kind: 'trait_changed', traitKey, before, after, createdAt: at })
  assert.deepEqual(personaStory([
    event('1', '2026-12-22T01:00:00Z', 'state.recovery', 'good', 'poor'),
    event('2', '2026-12-22T05:00:00Z', 'state.recovery', 'poor', 'okay'),
    event('3', '2026-12-22T06:00:00Z', 'hobby.x', null, '骑行'),
    event('4', '2026-12-22T07:00:00Z', 'hobby.x', '骑行', null),
    event('5', '2026-12-23T01:00:00Z', 'goal.race.a', { name: '某城半马' }, null),
  ]), [
    { day: '2026-12-23', lines: ['不再提备赛「某城半马」'] },
    { day: '2026-12-22', lines: ['恢复从不错变成一般'] },
  ])
})

await check('汉字和数字之间补空格', () => {
  assert.equal(spaced('数据28 分钟前同步过'), '数据 28 分钟前同步过')
  assert.equal(spaced('今天 19:43更新'), '今天 19:43 更新')
})

console.log(`\n${checks} 项通过`)
