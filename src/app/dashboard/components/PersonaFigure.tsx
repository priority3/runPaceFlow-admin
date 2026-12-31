'use client'

import { useEffect, useRef, useState } from 'react'

import type { Stage } from '../figure/stage'
import type { PersonaLook } from './persona-shared'

/** 分身的 3D 画面。换 look 就换动作和衣服;横着拖能转一圈看。 */
export function PersonaFigure({ look }: { look: PersonaLook | null }) {
  const mountRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  // Reason: 画面只搭一次,搭好时数据多半还没到(或者早到了),靠这个 ref 拿到最新的样子。
  const lookRef = useRef(look)
  const [note, setNote] = useState('3D 加载中')

  useEffect(() => {
    lookRef.current = look
    if (look) stageRef.current?.show(look)
  }, [look])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const leaving = new AbortController()

    const start = async () => {
      // Reason: three 不小,动态 import 让它只随本面板加载。模型和程序同时下载,不排队。
      const [{ createStage }, model] = await Promise.all([
        import('../figure/stage'),
        import('../figure/model').then(({ loadModel }) => loadModel(leaving.signal)),
      ])
      if (leaving.signal.aborted) return
      stageRef.current = createStage(mount, model)
      if (lookRef.current) stageRef.current.show(lookRef.current)
      setNote('')
    }
    start().catch(e => {
      if (leaving.signal.aborted) return
      console.error('[persona] 3D 没起来:', e)
      setNote('3D 没显示出来，刷新一下试试')
    })

    return () => {
      leaving.abort()
      stageRef.current?.dispose()
      stageRef.current = null
    }
  }, [])

  return (
    <>
      <div ref={mountRef} className="absolute inset-0" />
      {note && (
        <p className="pr-meta absolute top-1/2 left-1/2 max-w-[80%] -translate-x-1/2 -translate-y-1/2 text-center" role="status">{note}</p>
      )}
    </>
  )
}
