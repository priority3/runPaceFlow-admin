'use client'

import { whenText } from '@/lib/humanize'
import type { AuditLogEntry, MonitorData } from '@/lib/monitor'
import { getSettingDefinition } from '@/lib/settings'
import { cn } from '@/lib/utils'

import { OpenRow, Reveal } from './panel-parts'

const SERVICE_TEXT: Record<string, string> = { Frontend: '主站', Admin: '这个后台' }
/** 超过这个响应时间,打开网页就能感觉到卡。 */
const SLOW_MS = 2000

interface AuditBatch { key: string; at: string; action: string; keys: string[] }

/** 系统报的英文原因 → 人话;认不出的原样显示,方便拿去查。 */
function reasonText(error: string | null | undefined): string {
  if (!error) return '没有留下原因'
  if (/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(error)) return '连不上那台服务器'
  if (/timeout|timed out|aborted/i.test(error)) return '等太久没有回应'
  return error
}

/** 一次保存会给每个配置项各记一条;同一分钟、同一种操作并成一次。 */
function batchLogs(logs: AuditLogEntry[]): AuditBatch[] {
  const batches: AuditBatch[] = []
  for (const log of logs) {
    const last = batches.at(-1)
    if (last && last.action === log.action && last.at.slice(0, 16) === log.createdAt.slice(0, 16)) {
      if (log.key && !last.keys.includes(log.key)) last.keys.push(log.key)
    } else {
      batches.push({ key: log.id, at: log.createdAt, action: log.action, keys: log.key ? [log.key] : [] })
    }
  }
  return batches
}

function batchText(batch: AuditBatch): string {
  if (batch.action === 'import') return '从文件导入了配置'
  const verb = batch.action === 'upsert' ? '保存了' : `${batch.action} `
  return batch.keys.length === 1 ? `${verb}「${settingName(batch.keys[0])}」` : `${verb} ${batch.keys.length} 项配置`
}

const settingName = (key: string) => getSettingDefinition(key)?.label ?? key

/**
 * 系统监控的内容,控制台里的「系统监控」和独立的 /monitor 页共用。
 * 先给结论(哪个打不开),内存、Node 版本这些排查时才用得上的收起来。
 */
export function MonitorOverview({ data }: { data: MonitorData }) {
  const down = [
    ...data.services.filter(service => service.status !== 'online').map(service => SERVICE_TEXT[service.name] ?? service.name),
    ...(data.database.connected ? [] : ['后台数据库']),
  ]
  const batches = batchLogs(data.auditLogs)

  return (
    <div className="pr-read space-y-10">
      <section>
        <p className="pr-lead">
          <span className={cn('pr-status-dot mr-2.5 align-middle', down.length > 0 && 'pr-status-dot--warn')} />
          {down.length ? `${down.join('、')}现在有问题。` : '主站、后台和数据库都正常。'}
        </p>
        <dl className="pr-facts mt-5">
          {data.services.map(service => (
            <ServiceLine key={service.name} service={service} />
          ))}
          <dt>后台数据库</dt>
          <dd>{data.database.connected ? '连得上' : <span className="pr-error">连不上：{reasonText(data.database.error)}</span>}</dd>
        </dl>
      </section>

      <section>
        <h3 className="pr-title mb-1">最近改过的配置</h3>
        {batches.length === 0 && <p className="pr-note mt-2">还没有人改过配置。</p>}
        {batches.map(batch => (
          <OpenRow
            key={batch.key}
            end={whenText(batch.at)}
            summary={<span className="pr-body">{batchText(batch)}</span>}
          >
            <p className="pr-note">{batch.keys.length ? batch.keys.map(settingName).join('、') : '具体改了哪几项，看紧挨着的那条保存记录'}</p>
          </OpenRow>
        ))}
      </section>

      <Reveal label="服务器的细节" openLabel="收起服务器的细节">
        <dl className="pr-facts">
          <dt>后台已运行</dt><dd>{data.system.uptimeFormatted}</dd>
          <dt>占用内存</dt><dd>{data.system.memory.rssFormatted}</dd>
          <dt>其中程序对象</dt><dd>{data.system.memory.heapUsedFormatted}，已申请 {data.system.memory.heapTotalFormatted}</dd>
          <dt>Node 版本</dt><dd>{data.system.nodeVersion}</dd>
          <dt>数据库</dt><dd>{data.database.type === 'sqlite' ? '本机文件（SQLite）' : data.database.type === 'turso' ? '远程（Turso）' : '类型未知'}</dd>
        </dl>
      </Reveal>
    </div>
  )
}

function ServiceLine({ service }: { service: MonitorData['services'][number] }) {
  const slow = service.responseTimeMs != null && service.responseTimeMs > SLOW_MS
  return (
    <>
      <dt>{SERVICE_TEXT[service.name] ?? service.name}</dt>
      <dd>
        {service.status === 'online' && (service.responseTimeMs
          ? `打得开，响应 ${service.responseTimeMs} 毫秒${slow ? '，偏慢' : ''}`
          : '正常')}
        {service.status === 'degraded' && <span className="pr-error">连得上，但返回了错误</span>}
        {service.status === 'offline' && <span className="pr-error">打不开，{reasonText(service.error)}</span>}
      </dd>
    </>
  )
}
