'use client'

import { useActionState, useEffect, useRef, useState, useTransition } from 'react'
import { Upload } from 'lucide-react'

import { exportEnvAction, importEnvAction } from '@/app/actions'
import { useToast } from '@/components/ui/toast'

/** 批量搬配置用:粘贴 .env 导入，或把当前配置导出成 .env 文本。不含「PR 模型与搜索」那一组。 */
export function EnvTransfer() {
  const { success } = useToast()
  const [exportText, setExportText] = useState('')
  const [importState, importAction, importing] = useActionState(importEnvAction, null)
  const [exporting, startExport] = useTransition()

  const lastImportRef = useRef<typeof importState>(null)
  useEffect(() => {
    if (!importState?.message || importState === lastImportRef.current) return
    lastImportRef.current = importState
    success(importState.message)
  }, [importState, success])

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-xs">不包含「PR 模型与搜索」。导出的内容里有明文密钥，别发给别人。</p>
      <div className="grid gap-6 sm:grid-cols-2">
        <form action={importAction} className="space-y-3">
          <label htmlFor="env-import" className="pr-label">导入</label>
          <textarea id="env-import" name="envText" rows={5} placeholder="KEEP_MOBILE=138…" spellCheck={false}
            className="pr-field pr-scroll w-full resize-none p-3 font-mono text-xs outline-none" />
          <button type="submit" disabled={importing} className="pr-btn">
            <Upload className="h-3.5 w-3.5" />{importing ? '导入中…' : '导入'}
          </button>
        </form>
        <div className="space-y-3">
          <label htmlFor="env-export" className="pr-label">导出</label>
          <textarea id="env-export" value={exportText} readOnly rows={5} placeholder="点「生成」后显示在这里"
            className="pr-field pr-scroll w-full resize-none p-3 font-mono text-xs outline-none" />
          <button type="button" disabled={exporting} className="pr-btn"
            onClick={() => startExport(async () => setExportText(await exportEnvAction()))}>
            {exporting ? '生成中…' : '生成'}
          </button>
        </div>
      </div>
    </div>
  )
}
