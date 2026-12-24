'use client'

import { CollapsibleSection } from './shared'
import { SettingField, type FieldSpec, type SavedValue } from './SettingField'

/**
 * PR 的模型与联网搜索配置。存储/白名单/加密的 owner 是 pr-agent,这里只负责展示和填写,
 * 经 /api/pr-agent-settings 转发。与「AI 分析」里的同名键不是一回事——那份只喂本仓的活动洞察。
 */

export interface OverrideView {
  key: string
  source: 'override' | 'env' | 'unset'
  /** 密钥只有「…尾 4 位」，其他是完整值 */
  preview: string | null
}

const OPENAI_FIELDS: FieldSpec[] = [
  { key: 'OPENAI_BASE_URL', label: '接口地址', kind: 'url', placeholder: 'https://api.deepseek.com/v1' },
  { key: 'OPENAI_API_KEY', label: '密钥', kind: 'password' },
  { key: 'OPENAI_MODEL', label: '模型名', description: '按服务商给的名字原样填，前缀也要带上。', kind: 'text' },
  {
    key: 'OPENAI_API_FORMAT', label: '请求格式', description: '不确定就用默认。', kind: 'select',
    options: [
      { label: '默认（Chat Completions）', value: '' },
      { label: 'Chat Completions', value: 'chat' },
      { label: 'Responses API', value: 'responses' },
    ],
  },
]

const CLAUDE_FIELDS: FieldSpec[] = [
  { key: 'ANTHROPIC_BASE_URL', label: '接口地址', description: '留空就用 Anthropic 官方地址。', kind: 'url' },
  { key: 'ANTHROPIC_API_KEY', label: '密钥', kind: 'password' },
  { key: 'ANTHROPIC_MODEL', label: '模型名', kind: 'text' },
  { key: 'ANTHROPIC_VISION_MODEL', label: '看图用的模型', description: '可不填，留空就用上面那个。', kind: 'text' },
]

const SEARCH_FIELDS: FieldSpec[] = [
  {
    key: 'BAIDU_SEARCH_API_KEY', label: '百度千帆密钥', kind: 'password',
    description: '填了 PR 才能上网搜赛事、装备这些信息。创建时服务选「千帆ModelBuilder」。',
    link: { href: 'https://console.bce.baidu.com/iam/#/iam/apikey/list', label: '去创建' },
    check: value => value.startsWith('bce-v3/') ? null : '千帆的密钥一般以 bce-v3/ 开头，确认下有没有贴错。',
  },
]

const KNOWN_FIELDS = [...OPENAI_FIELDS, ...CLAUDE_FIELDS, ...SEARCH_FIELDS]

/** 保存条里显示用:三组里都有「密钥」「模型名」，带上组名才分得清。 */
export function gatewayFieldLabel(key: string) {
  const label = KNOWN_FIELDS.find(field => field.key === key)?.label ?? key
  if (key.startsWith('OPENAI_')) return `OpenAI 兼容接口的${label}`
  if (key.startsWith('ANTHROPIC_')) return `Claude 接口的${label}`
  return label
}

export function PrGatewaySection({ views, error, drafts, disabled, onDraft, onRetry }: {
  views: OverrideView[] | null
  error: string | null
  drafts: Record<string, string>
  disabled: boolean
  onDraft: (key: string, value: string | undefined) => void
  onRetry: () => void
}) {
  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 border-b py-3 text-sm" role="alert">
        <span className="flex items-center gap-2">
          <span className="pr-status-dot pr-status-dot--warn" />
          {error}。如果一直这样，检查服务器上的 PR_AGENT_URL 和 PR_AGENT_TOKEN。
        </span>
        <button type="button" onClick={onRetry} className="pr-btn shrink-0">重试</button>
      </div>
    )
  }
  if (!views) return <GatewaySkeleton />

  const byKey = new Map(views.map(view => [view.key, view]))
  const has = (key: string) => Boolean(byKey.get(key)?.preview)
  // Reason: 与 pr-agent 的选用规则一致——有 Claude 密钥就用 Claude,否则用 OpenAI 兼容接口。
  const active = has('ANTHROPIC_API_KEY') ? 'claude' : has('OPENAI_API_KEY') ? 'openai' : null
  const model = byKey.get(active === 'claude' ? 'ANTHROPIC_MODEL' : 'OPENAI_MODEL')?.preview
  const unknownFields = views.filter(view => !KNOWN_FIELDS.some(field => field.key === view.key))
    .map<FieldSpec>(view => ({ key: view.key, label: view.key, kind: view.preview?.startsWith('…') ? 'password' : 'text' }))

  // Reason: 只渲染 pr-agent 实际返回的键，两边版本不一致时不会出现存不进去的空格子。
  const renderFields = (fields: FieldSpec[]) => fields.filter(field => byKey.has(field.key)).map(field => (
    <SettingField key={field.key} id={`pr-${field.key}`} spec={field} saved={toSaved(byKey.get(field.key)!, field)}
      draft={drafts[field.key]} disabled={disabled} onDraft={value => onDraft(field.key, value)} />
  ))

  return (
    <div className="space-y-8">
      <section>
        <GroupTitle title="对话模型" status={active
          ? `正在用 ${active === 'claude' ? 'Claude 接口' : 'OpenAI 兼容接口'}${model ? ` · ${model}` : ''}`
          : '还没配置，PR 暂时答不了话'} on={active !== null} />
        <p className="text-muted-foreground mt-1 text-xs">下面两种接口填一种就行。都填的话，优先用 Claude 接口。</p>
        <CollapsibleSection title="OpenAI 兼容接口" defaultOpen={active !== 'claude'}>{renderFields(OPENAI_FIELDS)}</CollapsibleSection>
        <CollapsibleSection title="Claude 接口" defaultOpen={active === 'claude'}>{renderFields(CLAUDE_FIELDS)}</CollapsibleSection>
      </section>

      {byKey.has('BAIDU_SEARCH_API_KEY') && (
        <section>
          <GroupTitle title="联网搜索" status={has('BAIDU_SEARCH_API_KEY') ? '已开启' : '没开启'} on={has('BAIDU_SEARCH_API_KEY')} />
          {renderFields(SEARCH_FIELDS)}
        </section>
      )}

      {unknownFields.length > 0 && (
        <section>
          <h3 className="pr-title">其他</h3>
          {renderFields(unknownFields)}
        </section>
      )}
    </div>
  )
}

function toSaved(view: OverrideView, field: FieldSpec): SavedValue {
  const fromEnv = view.source === 'env'
  if (field.kind !== 'password') return { value: view.preview ?? '', fromEnv }
  return { value: '', secretTail: view.preview?.replace(/^…/, '') || undefined, fromEnv }
}

function GroupTitle({ title, status, on }: { title: string; status: string; on: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h3 className="pr-title">{title}</h3>
      <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
        <span className={on ? 'pr-status-dot' : 'pr-status-dot pr-status-dot--off'} />
        <span className="break-all">{status}</span>
      </span>
    </div>
  )
}

/** 形状跟真实内容一致:组标题 + 四行「说明 | 输入框」。 */
function GatewaySkeleton() {
  return (
    <div role="status" aria-label="PR 配置加载中">
      <div className="pr-skeleton h-4 w-48" />
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="flex flex-col gap-3 border-b py-5 sm:flex-row sm:justify-between">
          <div className="pr-skeleton h-4 w-32" />
          <div className="pr-skeleton h-10 w-full sm:w-96" />
        </div>
      ))}
    </div>
  )
}
