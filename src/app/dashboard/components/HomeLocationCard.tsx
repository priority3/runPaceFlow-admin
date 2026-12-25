'use client'

/**
 * 常跑地点:PR 查天气用的位置。手动指定的优先;没指定就按最近户外运动的起点推算。
 * 平时只说「在用哪个」,坐标和手动指定都收着 —— 一串经纬度读不出是哪里。
 */
import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/ui/toast'
import { dayText } from '@/lib/humanize'

import { Reveal } from './panel-parts'
import { LoadingState } from './shared'

interface ExplicitLocation {
  lat: number
  lng: number
  label?: string
  setAt: string
}

interface LocationState {
  explicit: ExplicitLocation | null
  effective: { lat: number; lng: number; label: string } | null
  source: 'explicit' | 'derived' | 'none'
}

const API_PATH = '/api/pr/profile/home-location'

export function HomeLocationCard() {
  const { success, error: toastError } = useToast()
  const [state, setState] = useState<LocationState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [latInput, setLatInput] = useState('')
  const [lngInput, setLngInput] = useState('')
  const [labelInput, setLabelInput] = useState('')

  // 服务端状态落地:手动指定的值同步进表单,便于在现值上微调。
  // Reason: useCallback 链是给 react-hooks v7 稳定性分析的证明——它不穿透普通中间函数,
  // 挂载 effect 直引普通函数会误报缺依赖,而表单同步放 effect 里又触发 set-state-in-effect。
  const applyState = useCallback((next: LocationState) => {
    setState(next)
    setLatInput(next.explicit ? String(next.explicit.lat) : '')
    setLngInput(next.explicit ? String(next.explicit.lng) : '')
    setLabelInput(next.explicit?.label ?? '')
  }, [])

  const fetchState = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(API_PATH, { cache: 'no-store' })
      if (res.ok) {
        applyState((await res.json()) as LocationState)
        setLoadError(null)
      } else {
        setLoadError(`常跑地点没读出来（HTTP ${res.status}）`)
      }
    } catch (e) {
      setLoadError(`常跑地点没读出来：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setLoading(false)
  }, [applyState])

  useEffect(() => {
    void Promise.resolve().then(fetchState)
  }, [fetchState])

  async function save() {
    // 预检只为省一次往返,规则与 API 层一致;真正的防线在 API。
    const lat = Number(latInput.trim())
    const lng = Number(lngInput.trim())
    if (latInput.trim() === '' || !Number.isFinite(lat) || Math.abs(lat) > 90) {
      toastError('纬度需为 -90 ~ 90 的数字')
      return
    }
    if (lngInput.trim() === '' || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      toastError('经度需为 -180 ~ 180 的数字')
      return
    }
    const label = labelInput.trim()
    if (label.length > 30) {
      toastError('地点名称最多 30 字')
      return
    }
    setBusy(true)
    try {
      const res = await fetch(API_PATH, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng, ...(label ? { label } : {}) }),
      })
      if (res.ok) {
        // PUT/DELETE 返回与 GET 同构的最新状态,直接落地,不再多打一次 GET。
        applyState((await res.json()) as LocationState)
        success('记住了，以后按这里查天气')
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        toastError(data?.error ?? `没保存成（HTTP ${res.status}）`)
      }
    } catch (e) {
      toastError(`没保存成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setBusy(false)
  }

  async function clearExplicit() {
    setBusy(true)
    try {
      const res = await fetch(API_PATH, { method: 'DELETE' })
      if (res.ok) {
        applyState((await res.json()) as LocationState)
        success('改回自动推算了')
      } else {
        toastError(`没改成（HTTP ${res.status}）`)
      }
    } catch (e) {
      toastError(`没改成：${e instanceof Error ? e.message : '网络错误'}`)
    }
    setBusy(false)
  }

  // 推算出的坐标只填进表单,不直接保存 —— 看一眼、起个名字,点保存才生效。
  function fillFromDerived() {
    if (!state?.effective) return
    setLatInput(state.effective.lat.toFixed(5))
    setLngInput(state.effective.lng.toFixed(5))
  }

  if (loading) return <LoadingState />

  const source = state?.source ?? 'none'
  const effective = state?.effective ?? null
  const explicit = state?.explicit ?? null

  return (
    <section className="pr-read">
      <h3 className="pr-title">常跑地点</h3>
      <p className="pr-note mt-1">PR 按这个位置看天气，决定今天适不适合出门跑。</p>

      {loadError ? (
        <p className="pr-error mt-4">{loadError} <button type="button" onClick={fetchState} className="pr-link ml-2">再试一次</button></p>
      ) : (
        <p className="pr-say mt-4">
          {source === 'explicit' && explicit && `用的是你指定的「${explicit.label ?? '没起名字的地点'}」${explicit.setAt ? `，${dayText(explicit.setAt)}设的` : ''}。`}
          {source === 'derived' && '按你最近户外运动的起点自动推算，不用管它。'}
          {source === 'none' && '还不知道你在哪跑。有一次带定位的户外运动后会自动推算，也可以现在手动指定。'}
        </p>
      )}

      <div className="mt-3 flex flex-col items-start gap-1">
        <Reveal label={explicit ? '换一个地点' : '手动指定一个地点'} openLabel="收起">
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save() }}>
            <div className="flex flex-wrap gap-2">
              <input value={labelInput} onChange={e => setLabelInput(e.target.value)} maxLength={30}
                placeholder="起个名字，如 世纪公园" aria-label="地点名称" className="pr-field h-9 w-full px-3 text-sm outline-none sm:w-56" />
              <input value={latInput} onChange={e => setLatInput(e.target.value)} inputMode="decimal"
                placeholder="纬度，如 31.2304" aria-label="纬度" className="pr-field h-9 w-40 px-3 text-sm outline-none" />
              <input value={lngInput} onChange={e => setLngInput(e.target.value)} inputMode="decimal"
                placeholder="经度，如 121.4737" aria-label="经度" className="pr-field h-9 w-40 px-3 text-sm outline-none" />
            </div>
            <p className="pr-note">在地图 App 里长按那个位置就能复制经纬度。</p>
            <div className="flex flex-wrap items-center gap-4">
              <button type="submit" disabled={busy} className="pr-btn pr-btn-primary">{busy ? '保存中' : '用这里'}</button>
              {source === 'derived' && effective && (
                <button type="button" onClick={fillFromDerived} className="pr-link">填入现在推算的位置</button>
              )}
            </div>
          </form>
        </Reveal>
        {explicit && <button type="button" disabled={busy} onClick={clearExplicit} className="pr-link">改回自动推算</button>}
        {effective && (
          <Reveal label="看具体坐标" openLabel="收起坐标">
            <p className="pr-note">纬度 {effective.lat.toFixed(5)}，经度 {effective.lng.toFixed(5)}</p>
          </Reveal>
        )}
      </div>
    </section>
  )
}
