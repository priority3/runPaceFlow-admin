'use client'

import { useState } from 'react'
import { ExternalLink, Eye, EyeOff } from 'lucide-react'

import type { SettingKind } from '@/lib/settings'
import { cn } from '@/lib/utils'

export interface FieldSpec {
  key: string
  label: string
  description?: string
  kind: SettingKind
  placeholder?: string
  /** 留空时实际生效的值 */
  defaultValue?: string
  options?: Array<{ label: string; value: string }>
  /** 去哪里申请/查看这个值 */
  link?: { href: string; label: string }
  /** 看着像贴错了就返回一句提醒。只提醒，不拦保存。 */
  check?: (value: string) => string | null
}

/** 已经存下的值。密钥只带尾号，不带明文。 */
export interface SavedValue {
  value: string
  secretTail?: string
  /** 没在页面上填过，用的是服务器环境变量里的值 */
  fromEnv?: boolean
}

/**
 * 一个配置项。draft 为 undefined 表示没改过;空串表示「保存后清空」。
 * 本组件不发请求:改动都先记成草稿，由页面底部唯一的保存按钮统一提交。
 */
export function SettingField({ id, name, spec, saved, draft, disabled, onDraft }: {
  id: string
  name?: string
  spec: FieldSpec
  saved: SavedValue
  draft: string | undefined
  disabled?: boolean
  onDraft: (value: string | undefined) => void
}) {
  const [revealed, setRevealed] = useState(false)
  const secret = spec.kind === 'password'
  const clearing = draft === '' && Boolean(secret ? saved.secretTail : saved.value)
  const current = draft ?? (secret ? '' : saved.value)
  const warning = draft ? spec.check?.(draft.trim()) : null
  const readable = spec.kind === 'number' ? humanizeGoal(spec.key, current || spec.defaultValue || '') : null

  function change(value: string) {
    // Reason: 密钥框平时是空的，把字删光等于「不换了」，不能当成清空已存的密钥;清空只走「清除」按钮。
    if (secret) onDraft(value.trim() ? value : undefined)
    else onDraft(value === saved.value ? undefined : value)
  }

  return (
    <div className="flex flex-col gap-2 border-b py-3 last:border-b-0 sm:flex-row sm:gap-8">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="pr-title block">{spec.label}</label>
        {(spec.description || spec.link) && (
          <p className="text-muted-foreground mt-0.5 text-xs">
            {spec.description}
            {spec.link && (
              <a href={spec.link.href} target="_blank" rel="noopener noreferrer"
                className="text-foreground ml-1 inline-flex items-center gap-1 underline underline-offset-2">
                {spec.link.label}<ExternalLink className="h-3 w-3" />
              </a>
            )}
          </p>
        )}
        <code className="pr-meta block font-mono">{spec.key}</code>
      </div>

      <div className="w-full sm:w-96">
        <div className="relative">
          {spec.kind === 'select' ? (
            <select id={id} name={name} value={current} disabled={disabled} onChange={e => change(e.target.value)}
              className="pr-field h-10 w-full scroll-mb-24 px-3 text-sm outline-none">
              {spec.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            // Reason: 密钥也用 type="text" + 圆点遮挡，不用 type="password"。浏览器一见到密码框，就会把
            // 本站的登录名和密码填进它和它上面那一格，一保存就写进了数据库地址(2026-12-24 截图里出现过)。
            <input id={id} name={name} type="text" value={current} disabled={disabled}
              onChange={e => change(e.target.value)}
              inputMode={spec.kind === 'number' ? 'numeric' : spec.kind === 'url' ? 'url' : undefined}
              placeholder={clearing ? '保存后清空' : secret && saved.secretTail
                ? `已保存（尾号 ${saved.secretTail}），粘贴新的可替换`
                : spec.defaultValue ? `默认 ${spec.defaultValue}` : spec.placeholder ?? '还没填'}
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              data-1p-ignore data-bwignore data-lpignore="true"
              className={cn(
                // 留出底部保存条的高度,用 Tab 键跳过来时不会被它挡住
                'pr-field h-10 w-full scroll-mb-24 px-3 text-sm outline-none',
                secret && 'pr-11',
                secret && current && !revealed && '[-webkit-text-security:disc]',
              )} />
          )}
          {secret && current && (
            <button type="button" onClick={() => setRevealed(!revealed)}
              title={revealed ? '遮住' : '看一眼刚填的内容'} aria-label={revealed ? '遮住' : '看一眼刚填的内容'}
              className="text-muted-foreground hover:text-foreground absolute top-1 right-1 flex h-8 w-8 items-center justify-center">
              {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>

        <div className="mt-1 flex min-h-5 items-start justify-between gap-3 text-xs">
          <span className={warning ? 'text-foreground' : 'text-muted-foreground'} role={warning ? 'alert' : undefined}>
            {warning ?? (draft !== undefined ? '还没保存' : saved.fromEnv ? '用的是服务器上配好的值' : null)}
            {readable && <span className={draft !== undefined ? 'ml-2' : undefined}>{readable}</span>}
          </span>
          {draft !== undefined ? (
            <button type="button" disabled={disabled} onClick={() => onDraft(undefined)}
              className="shrink-0 underline underline-offset-2">撤销</button>
          ) : secret && saved.secretTail && !saved.fromEnv ? (
            <button type="button" disabled={disabled} onClick={() => onDraft('')}
              className="text-muted-foreground hover:text-foreground shrink-0 underline underline-offset-2">清除</button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** 目标值存的是米和秒，换算成一眼能懂的说法。其他数字返回 null。 */
function humanizeGoal(key: string, raw: string) {
  const value = Number(raw)
  if (!raw.trim() || !Number.isFinite(value) || value <= 0) return null
  if (key.includes('DISTANCE')) return `= ${Number((value / 1000).toFixed(2))} 公里`
  if (!key.includes('DURATION')) return null
  const minutes = Math.round(value / 60)
  const hours = Math.floor(minutes / 60)
  return `= ${hours ? `${hours} 小时` : ''}${minutes % 60 || !hours ? `${minutes % 60} 分钟` : ''}`
}
