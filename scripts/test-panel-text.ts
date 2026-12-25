/**
 * 面板文案的回归测试:内部值能不能翻成人话,认不出来的会不会乱猜。
 * 用法:bun run scripts/test-panel-text.ts
 * 纯函数,不读库、不联网;样例的句式照抄 pr-agent 的模板,数值是编的。
 */
import assert from 'node:assert/strict'

import {
  dayText, daysUntil, deviceText, jobOutcome, kmText, manualRunText, minutesText, pageText, paceText, whenText,
} from '../src/lib/humanize'
import {
  evidenceLines, isPastGoal, isTemplate, memoryLabel, memoryQuestion, memoryText, pastGoalResults,
  templateGist,
} from '../src/lib/pr-text'
import { buildCron, describeSchedule, parseSchedule } from '../src/lib/schedule-text'

let checks = 0
function check(name: string, fn: () => void) {
  fn()
  checks++
  console.log(`PASS ${name}`)
}

const NOW = Date.parse('2026-12-24T21:00:00+08:00')

check('时间按东八区算今天和昨天', () => {
  assert.equal(whenText('2026-12-24T20:59:30+08:00', NOW), '刚刚')
  assert.equal(whenText('2026-12-24T20:15:00+08:00', NOW), '45 分钟前')
  assert.equal(whenText('2026-12-24T00:05:00+08:00', NOW), '今天 0:05')
  // UTC 还是 22 日,东八区已经是 23 日
  assert.equal(whenText('2026-12-22T16:30:00Z', NOW), '昨天 0:30')
  assert.equal(whenText('2026-12-02T22:18:00+08:00', NOW), '12 月 2 日 22:18')
  assert.equal(whenText('2025-12-02T22:18:00+08:00', NOW), '2025 年 12 月 2 日 22:18')
  assert.equal(whenText('2026-12-25T12:00:00+08:00', NOW), '明天 12:00')
  assert.equal(whenText(null, NOW), '还没有过')
  assert.equal(whenText('不是时间', NOW), '时间未知')
  assert.equal(dayText('2026-12-22', NOW), '12 月 22 日 周二')
  assert.equal(daysUntil('2026-12-31T00:00:00+08:00', NOW), 7)
  assert.equal(daysUntil('2026-12-20T00:00:00+08:00', NOW), -4)
})

check('距离、时长、配速', () => {
  assert.equal(kmText(2650), '2.65 公里')
  assert.equal(kmText(21097.5), '21.1 公里')
  assert.equal(kmText(5000), '5 公里')
  assert.equal(minutesText(486), '8 小时 6 分')
  assert.equal(minutesText(300), '5 小时')
  assert.equal(minutesText(45), '45 分钟')
  assert.equal(minutesText(null), '没有记录')
  assert.equal(paceText(419.6), `7'00"`)
  assert.equal(paceText(0), '—')
})

check('页面显示活动名,不显示编号', () => {
  const activities = { act_a: { title: '户外跑步', distance: 2650, startTime: '2026-12-02T22:18:00+08:00' } }
  assert.equal(pageText('/', activities, NOW), '首页')
  assert.equal(pageText('/activity/act_a?from=home', activities, NOW), '12 月 2 日 户外跑步 2.65 公里')
  assert.equal(pageText('/activity/act_gone', activities, NOW), '某次运动（记录已删除）')
  assert.equal(pageText('/about', activities, NOW), '/about')
})

check('设备名', () => {
  assert.equal(deviceText('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'), 'iPhone · Safari')
  assert.equal(deviceText('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'), 'Mac 电脑 · Edge')
  assert.equal(deviceText('curl/8.7.1'), '未知设备')
  assert.equal(deviceText(null), '未知设备')
})

check('任务结果', () => {
  assert.deepEqual(jobOutcome('success: 0 activities in 2.0s'), { ok: true, text: '没有新运动' })
  assert.deepEqual(jobOutcome('success: 2 activities in 12.4s'), { ok: true, text: '新增 2 次运动' })
  assert.deepEqual(jobOutcome('success: 2 rows deleted in 0.0s'), { ok: true, text: '清理了 2 条' })
  assert.deepEqual(jobOutcome('error: Keep 登录失败 (3.1s)'), { ok: false, text: '失败：Keep 登录失败' })
  assert.deepEqual(jobOutcome('success: 3 processed, 2 synced, 1 failed in 0.4s'), { ok: false, text: '处理了 3 条，1 条失败' })
  assert.deepEqual(jobOutcome('skipped: 未配置 ADMIN_MIRROR_DATABASE_URL'), { ok: true, text: '没有设置备份位置，跳过了' })
  assert.equal(jobOutcome(null), null)
  assert.equal(manualRunText('Synced 0 activities'), '同步好了，没有新的运动')
  assert.equal(manualRunText('Keep 未配置'), 'Keep 未配置')
})

check('执行时间:能认的翻译,不能认的原样留着', () => {
  const cases: Array<[string, string]> = [
    ['0 12 * * *', '每天 12:00'],
    ['47 3 * * *', '每天 3:47'],
    ['0 20 * * 0', '每周日 20:00'],
    ['0 3 * * 7', '每周日 3:00'],
    ['0 * * * *', '每小时整点'],
    ['5 * * * *', '每小时第 5 分钟'],
    ['*/30 * * * *', '每 30 分钟'],
    ['17 9,15,21 * * *', '每天 9:17、15:17、21:17'],
    ['*/7 * * * *', '自定义时间（*/7 * * * *）'],
    ['0 9 1 * *', '自定义时间（0 9 1 * *）'],
    ['0 25 * * *', '自定义时间（0 25 * * *）'],
    ['0 9 * * 1-5', '自定义时间（0 9 * * 1-5）'],
  ]
  for (const [cron, text] of cases) assert.equal(describeSchedule(cron), text, cron)
  // 读出来再写回去必须是同一个时间,否则点一下保存就改了执行时间
  for (const [cron] of cases) {
    assert.equal(buildCron(parseSchedule(cron)), cron.replace('0 3 * * 7', '0 3 * * 0'), cron)
  }
})

const HABIT_TIME = '近 90 天 running 活动多集中在晚间，是一个可持续观察的训练时间习惯。'
const HABIT_KM = '近 90 天 cycling 活动的常见距离约 23.0 km，可作为判断本次训练长短的个人基线。'
const RACE_TAIL = '赛事官方资料另存，用户陈述不等于官方核验。'
const PENDING = `用户提到待确认赛事：某城半马；日期：待确认；地点：某城；距离：21.0975 公里。${RACE_TAIL}`

check('记忆去掉套话和英文', () => {
  assert.equal(memoryText(HABIT_TIME, NOW), '跑步多在晚上')
  assert.equal(memoryText(HABIT_KM, NOW), '每次通常骑 23 公里')
  assert.equal(memoryText(PENDING, NOW), '你要参加某城半马，日期还没定，在某城，21.1 公里')
  assert.equal(
    memoryText(`用户计划参加：某城半马；日期：2027-03-01；地点：待确认；距离：待确认。${RACE_TAIL}`, NOW),
    '你要参加某城半马，2027 年 3 月 1 日',
  )
  assert.equal(memoryText('用户左膝在 2026-11-03 疼过，running 时要注意。', NOW), '你左膝在 11 月 3 日疼过，跑步时要注意。')
  assert.equal(memoryQuestion(PENDING, NOW).question, '你要参加某城半马，对吗？')
  assert.equal(memoryQuestion('用户喜欢早上跑。', NOW).question, '你喜欢早上跑，对吗？')
  assert.equal(memoryLabel(HABIT_TIME, NOW), '跑步多在晚上')
  assert.equal(memoryLabel(PENDING, NOW), '某城半马')
})

check('过期的目标认得出来,没写日期的不算过期', () => {
  assert.equal(isPastGoal('goal', '用户计划参加两场半马：2026-10-18 在甲城、2026-10-25 在乙城。', NOW), true)
  assert.equal(isPastGoal('goal', '用户计划参加两场半马：2026-10-18 在甲城、2027-02-25 在乙城。', NOW), false)
  assert.equal(isPastGoal('goal', '用户计划 2026-12-24 跑 5 公里。', NOW), false)
  assert.equal(isPastGoal('goal', PENDING, NOW), false)
  assert.equal(isPastGoal('goal', `用户赛事计划已结束或取消：某城半马；日期：待确认；地点：待确认；距离：待确认。${RACE_TAIL}`, NOW), true)
  assert.equal(isPastGoal('injury', '用户 2026-10-18 扭了脚。', NOW), false)
})

check('过了的比赛带上那天实际跑了多少', () => {
  const goal = '用户计划参加两场半马：2026-10-18 在甲城、2026-10-25 在乙城。'
  const activities = {
    // UTC 还是 17 日,东八区已经是 18 日早上
    a: { title: '户外跑步', distance: 21540, startTime: '2026-10-17T23:30:15Z' },
    b: { title: '户外步行', distance: 3000, startTime: '2026-10-18T10:00:00+08:00' },
    c: { title: '户外跑步', distance: 5000, startTime: '2026-10-24T08:00:00+08:00' },
  }
  assert.deepEqual(pastGoalResults(goal, activities, NOW), ['10 月 18 日 户外跑步 21.5 公里', '10 月 25 日 没有运动记录'])
  assert.deepEqual(pastGoalResults(goal, {}, NOW), [], '活动没读到时不能说成没有记录')
  assert.deepEqual(pastGoalResults(PENDING, activities, NOW), [])
})

check('证据:新的在前,同一句话只留最近一次', () => {
  const lines = evidenceLines([
    { source: 'conversation_message', quote: '我预报名了', createdAt: '2026-11-24T09:00:00Z' },
    { source: 'conversation_message', quote: '我预报名了', createdAt: '2026-12-23T06:00:00Z' },
    { source: 'activity', quote: '户外跑步｜4.47 km｜2026-12-02T14:18:00.000Z', createdAt: '2026-12-02T14:18:00.000Z' },
  ], NOW)
  assert.deepEqual(lines, [
    { when: '昨天', text: '你说「我预报名了」' },
    { when: '12 月 2 日 周三', text: '户外跑步 4.47 公里' },
  ])
})

check('固定句式的内容提炼成一行', () => {
  assert.equal(
    templateGist(`这次 户外跑步 完成了 **2.65 km**，用时 **18分22秒**，平均配速 **6'56"/km**，整体看是一次节奏比较稳的训练。\n\n别的`),
    `用时 18 分 22 秒，配速 6'56"，节奏比较稳`,
  )
  assert.equal(templateGist('这周一共记录 **0 次**活动，累计 **0.00 km**，总时长 **0分钟**。'), '这周没有运动')
  assert.equal(templateGist('这周一共记录 **2 次**活动，累计 **5.30 km**，总时长 **30分钟**。'), '这周运动 2 次，共 5.3 公里')
  assert.equal(templateGist('2026-12-13 到 2026-12-20：本周 0 次活动，0.00 km。'), '这周没有运动')
  assert.equal(templateGist('昨晚睡得挺沉。'), null)
  assert.equal(isTemplate({ provider: 'local-rule', model: 'x' }), true)
  assert.equal(isTemplate({ model: 'rule-based-diary-v1' }), true)
  assert.equal(isTemplate({ provider: 'claude', model: 'x' }), false)
})

console.log(`\n${checks} 项通过`)
