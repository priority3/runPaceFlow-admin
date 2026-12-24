'use client'

import { Activity, LogOut, RefreshCw, Server } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'

import { logoutAction } from '@/app/actions'
import { MonitorOverview } from '@/app/dashboard/components/MonitorOverview'
import type { MonitorData } from '@/lib/monitor'
import { cn } from '@/lib/utils'

interface MonitorDashboardProps {
  initialData: MonitorData
}

export function MonitorDashboard({ initialData }: MonitorDashboardProps) {
  const [data, setData] = useState<MonitorData>(initialData)
  const [refreshing, startRefreshTransition] = useTransition()

  useEffect(() => {
    const interval = setInterval(() => {
      fetch('/api/monitor', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => { if (d) setData(d) })
        .catch(() => {})
    }, 10000)

    return () => clearInterval(interval)
  }, [])

  function handleRefresh() {
    startRefreshTransition(async () => {
      try {
        const res = await fetch('/api/monitor', { cache: 'no-store' })
        if (res.ok) setData(await res.json())
      } catch {}
    })
  }

  return (
    <div className="min-h-dvh min-[520px]:pl-60">
      <aside className="border-b min-[520px]:fixed min-[520px]:inset-y-0 min-[520px]:left-0 min-[520px]:z-40 min-[520px]:flex min-[520px]:w-60 min-[520px]:flex-col min-[520px]:border-r min-[520px]:border-b-0" style={{ borderColor: 'var(--pr-line)' }}>
        <div className="border-b px-5 py-5" style={{ borderColor: 'var(--pr-line)' }}>
          <h1 className="pr-h1">RunPaceFlow</h1>
          <p className="pr-meta mt-1">监控面板</p>
        </div>

        <div className="pr-scroll min-[520px]:flex-1 min-[520px]:overflow-y-auto py-3">
          <nav className="pr-nav">
            <Link href="/" className="pr-nav-item">
              <Server className="pr-nav-icon" />
              运维控制台
            </Link>
            <div className="pr-nav-item" aria-current="page">
              <Activity className="pr-nav-icon" />
              系统监控
            </div>
          </nav>
        </div>

        <div className="pr-nav-tools border-t py-3" style={{ borderColor: 'var(--pr-line)' }}>
          <form action={logoutAction}>
            <button type="submit" className="pr-nav-item">
              <LogOut className="pr-nav-icon" />
              退出登录
            </button>
          </form>
        </div>
      </aside>

      <main className="min-h-dvh space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-start justify-between gap-4 pb-8 pt-2">
          <div>
            <h2 className="pr-h1">系统监控</h2>
            <p className="pr-meta mt-1">网站和后台还好不好，每 10 秒看一次</p>
          </div>
          <button type="button" onClick={handleRefresh} disabled={refreshing} className="pr-btn">
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            {refreshing ? '刷新中...' : '刷新'}
          </button>
        </header>

        <MonitorOverview data={data} />
      </main>
    </div>
  )
}
