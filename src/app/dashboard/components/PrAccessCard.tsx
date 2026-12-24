'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

import { useToast } from '@/components/ui/toast'
import { deviceText, spaced, whenText } from '@/lib/humanize'
import { formatDateTime } from '@/lib/utils'

import { Reveal } from './panel-parts'
import { LoadingState } from './shared'

/**
 * PR 对话页的入口凭证(签发在这里,校验在 pr-agent)。
 *
 * 对话页没有共享密码:管理端签发一次性链接(7 天有效、只能用一次),手机打开后
 * 换成设备专属令牌(90 天滑动过期)。所以这张卡片是唯一的进门通道 —— 换手机、
 * 令牌过期、或吊销之后,都得回来再签一条。
 *
 * 二维码本地渲染(qrcode.react)。Reason: 走外部二维码服务等于把一次性访问令牌
 * 发给第三方,那正是这套机制要消灭的东西。
 */

interface AccessLink {
  id: string
  note: string | null
  createdAt: string
  expiresAt: string
  usedAt: string | null
  status: 'pending' | 'used' | 'expired'
}

interface AccessDevice {
  id: string
  label: string | null
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string
  status: 'active' | 'expired' | 'revoked'
}

interface IssuedLink {
  url: string
  expiresAt: string
}

const LINK_TEXT: Record<AccessLink['status'], string> = { pending: '还没用', used: '用过了', expired: '过期了' }
const DEVICE_TEXT: Record<AccessDevice['status'], string> = { active: '在用', expired: '已过期', revoked: '已停用' }

export function PrAccessCard() {
  const { success, error: toastError } = useToast()
  const [links, setLinks] = useState<AccessLink[]>([])
  const [devices, setDevices] = useState<AccessDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState<IssuedLink | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmingRevoke, setConfirmingRevoke] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)

  const fetchAll = useCallback(async () => {
    try {
      const [linksRes, devicesRes] = await Promise.all([
        fetch('/api/pr/access/links', { cache: 'no-store' }),
        fetch('/api/pr/access/devices', { cache: 'no-store' }),
      ])
      if (!linksRes.ok) throw new Error(`HTTP ${linksRes.status}`)
      if (!devicesRes.ok) throw new Error(`HTTP ${devicesRes.status}`)
      const linksJson = await linksRes.json()
      const devicesJson = await devicesRes.json()
      setLinks(linksJson.links ?? [])
      setDevices(devicesJson.devices ?? [])
      setLoadError(null)
    } catch (e) {
      setLoadError(`聊天入口没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setLoading(false)
  }, [])

  // Reason: 推到微任务再跑,避免在 effect 体内同步 setState 触发 react-hooks/set-state-in-effect
  useEffect(() => {
    void Promise.resolve().then(fetchAll)
  }, [fetchAll])

  async function issue() {
    setIssuing(true)
    try {
      const res = await fetch('/api/pr/access/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: `admin 面板 ${formatDateTime(new Date())}` }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      setIssued({ url: json.url, expiresAt: json.expiresAt })
      setCopied(false)
      success('链接好了，用手机扫码')
      await fetchAll()
    } catch (e) {
      toastError(`链接没生成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setIssuing(false)
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      success('链接已复制')
    } catch {
      toastError('没复制成，请手动选中链接')
    }
  }

  async function revoke(id: string) {
    setRevoking(id)
    try {
      const res = await fetch(`/api/pr/access/devices/${id}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      success('已停用，那台设备一分钟内会退出')
      setConfirmingRevoke(null)
      await fetchAll()
    } catch (e) {
      toastError(`没停用成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setRevoking(null)
  }

  if (loading) return <LoadingState />

  if (loadError) {
    return (
      <section className="pr-read">
        <h3 className="pr-title">和 PR 聊天</h3>
        <p className="pr-error mt-3">{loadError}</p>
        <p className="pr-note mt-1">已经能聊的设备不受影响。</p>
        <button type="button" onClick={() => void fetchAll()} className="pr-btn mt-3">再试一次</button>
      </section>
    )
  }

  const activeDevices = devices.filter(d => d.status === 'active')
  const oldDevices = devices.filter(d => d.status !== 'active')

  return (
    <section className="pr-read">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="pr-title">和 PR 聊天</h3>
          <p className="pr-note mt-1">
            {activeDevices.length ? `有 ${activeDevices.length} 台设备能直接打开聊天。` : '还没有设备能聊。'}
            换手机或电脑时，生成一条链接在那台设备上打开。
          </p>
        </div>
        <button type="button" onClick={() => void issue()} disabled={issuing} className="pr-btn pr-btn-primary">
          {issuing ? '生成中' : '加一台设备'}
        </button>
      </div>

      {issued && (
        <div className="mt-5 flex flex-col gap-5 border-y py-5 sm:flex-row" style={{ borderColor: 'var(--pr-line)' }}>
          {/* 二维码要白底才扫得出,暗色下也不跟着变 */}
          <div className="shrink-0 self-start rounded-md p-2" style={{ background: '#fff' }}>
            <QRCodeSVG value={issued.url} size={132} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="pr-say">用要聊天的那台设备扫码，或打开这条链接。</p>
            <p className="pr-note mt-1">只能用一次，{formatDateTime(issued.expiresAt)} 前有效。离开这页就看不到了，没用上就再生成一条。</p>
            <div className="mt-3 flex items-center gap-2">
              <code className="pr-note min-w-0 flex-1 truncate font-mono">{issued.url}</code>
              <button type="button" onClick={() => void copyLink(issued.url)} className="pr-btn">{copied ? '已复制' : '复制'}</button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4">
        {activeDevices.map(device => (
          <div key={device.id} className="pr-item flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="pr-body truncate" title={device.label ?? undefined}>{deviceText(device.label)}</p>
              <p className="pr-meta">{device.lastUsedAt ? spaced(`上次用是${whenText(device.lastUsedAt)}`) : '还没用过'}</p>
            </div>
            {confirmingRevoke === device.id ? (
              <span className="inline-flex items-center gap-4">
                <button type="button" onClick={() => void revoke(device.id)} disabled={revoking === device.id} className="pr-link pr-link--danger">确定停用</button>
                <button type="button" onClick={() => setConfirmingRevoke(null)} className="pr-link">留着</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmingRevoke(device.id)} className="pr-link">停用</button>
            )}
          </div>
        ))}
      </div>

      {(oldDevices.length > 0 || links.length > 0) && (
        <div className="mt-2">
          <Reveal label="以前的设备和链接" openLabel="收起">
            <dl className="pr-facts">
              {oldDevices.map(device => (
                <Fragment key={device.id}>
                  <dt>{DEVICE_TEXT[device.status]}</dt>
                  <dd>{deviceText(device.label)}，{spaced(`上次用是${whenText(device.lastUsedAt)}`)}</dd>
                </Fragment>
              ))}
              {links.map(link => (
                <Fragment key={link.id}>
                  <dt>链接{LINK_TEXT[link.status]}</dt>
                  <dd>{spaced(`${whenText(link.createdAt)}生成${link.usedAt ? `，${whenText(link.usedAt)}用掉` : ''}`)}</dd>
                </Fragment>
              ))}
            </dl>
          </Reveal>
        </div>
      )}
    </section>
  )
}
