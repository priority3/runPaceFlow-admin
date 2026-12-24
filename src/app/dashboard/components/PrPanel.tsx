'use client'

import { useCallback, useState } from 'react'

import { HealthRecoveryPanel } from './HealthRecoveryPanel'
import { HomeLocationCard } from './HomeLocationCard'
import { MemoryPanel } from './MemoryPanel'
import { PrAccessCard } from './PrAccessCard'
import { PrOpsPanel } from './PrOpsPanel'
import { PrReviewsPanel } from './PrReviewsPanel'
import { Tabs } from './panel-parts'
import { PanelHeader } from './shared'

type Section = 'memory' | 'words' | 'body' | 'runs' | 'setup'

/**
 * PR 伙伴:PR 域的唯一入口。
 * 一次只摊开一块 —— 它记住了什么 / 它说过什么 / 身体恢复 / 它在忙什么 / 设置。
 * 原先六块叠在一页(七屏多),记忆、复盘、运行记录混在一起,读起来像日志。
 */
export function PrPanel() {
  const [section, setSection] = useState<Section>('memory')
  const [pendingCount, setPendingCount] = useState(0)
  const onPendingChange = useCallback((count: number) => setPendingCount(count), [])

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PanelHeader title="PR 伙伴" description="它怎么看你、跟你说过什么，不对的地方在这里改" />
      <div className="pr-read">
        <Tabs<Section>
          label="PR 伙伴分区"
          value={section}
          onChange={setSection}
          tabs={[
            { id: 'memory', label: '它记住的', count: pendingCount },
            { id: 'words', label: '它说过的' },
            { id: 'body', label: '身体恢复' },
            { id: 'runs', label: '运行情况' },
            { id: 'setup', label: '设置' },
          ]}
        />
      </div>
      <div key={section} role="tabpanel" className="pt-7">
        {section === 'memory' && <MemoryPanel onPendingChange={onPendingChange} />}
        {section === 'words' && <PrReviewsPanel />}
        {section === 'body' && <HealthRecoveryPanel />}
        {section === 'runs' && <PrOpsPanel />}
        {section === 'setup' && (
          <div className="space-y-12">
            <PrAccessCard />
            <HomeLocationCard />
          </div>
        )}
      </div>
    </div>
  )
}
