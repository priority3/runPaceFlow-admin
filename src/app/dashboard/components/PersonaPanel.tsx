'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { spaced, whenText } from '@/lib/humanize'
import { certaintyText, isPastGoal, memoryLabel, memoryText, MEMORY_TYPE_TEXT } from '@/lib/pr-text'
import { cn } from '@/lib/utils'

import { PersonaCompanion, type CompanionMood } from './PersonaCompanion'
import { PersonaHistory } from './PersonaHistory'
import {
  MODEL_POSTER,
  TAG_SLOTS,
  buildChips,
  fetchModelFile,
  raceGoalName,
  type PersonaLive,
  type PersonaPayload,
  type PersonaTag,
} from './persona-shared'
import { Reveal } from './panel-parts'
import { PanelHeader } from './shared'

/**
 * 数字分身面板:three.js + VRM 渲染用户分身,周围浮动「已生效记忆」tag 气泡,
 * PR 小跟班以 2D 精灵陪同。类型契约与展示 helper 在 persona-shared.ts。
 * 数据源:/api/persona*(转发 pr-agent;本面板零业务判断)。
 * 设计:pr-agent/claudedocs/persona-avatar-design.md
 */

export function PersonaPanel({ onOpenPr }: { onOpenPr?: () => void }) {
  const [data, setData] = useState<PersonaPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<PersonaTag | null>(null)
  const [model3d, setModel3d] = useState<{ ready: boolean; note: string }>({ ready: false, note: '3D 模型加载中' })
  const [reprojecting, setReprojecting] = useState(false)
  const [live, setLive] = useState<PersonaLive | null>(null)

  const mountRef = useRef<HTMLDivElement>(null)
  // Reason: 场景只在挂载时建一次,那时的 data 永远是空的。模型通常比数据晚到,
  // 要靠这个 ref 拿到最新的表情和体型,否则它们一直不生效。
  const dataRef = useRef<PersonaPayload | null>(null)
  // three 对象经动态 import 获得,类型在卸载/应用回调间穿梭,统一收进一个 ref 包。
  const sceneRef = useRef<{
     
    vrm: any
    applyManifest: (user: PersonaPayload['renderManifest']['user']) => void
    dispose: () => void
  } | null>(null)

  const fetchPersona = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/persona', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData((json.persona as PersonaPayload) ?? null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    }
    setLoading(false)
  }, [])

  // 手动重投影:经本仓 /api/persona/reproject 转发 pr-agent,完成后刷新展示。
  const reproject = useCallback(async () => {
    setReprojecting(true)
    try {
      const res = await fetch('/api/persona/reproject', { method: 'POST' })
      if (!res.ok) throw new Error(`没更新成（HTTP ${res.status}）`)
      await fetchPersona()
    } catch (e) {
      setError(e instanceof Error ? e.message : '没更新成')
    }
    setReprojecting(false)
  }, [fetchPersona])

  useEffect(() => {
    // Reason: 挂载即取数是 effect 的正当用法(向外部系统拉状态)。规则报 error 是因为
    // 静态分析看不穿 async 回调 —— 真正同步执行的只有 setLoading(true),而 loading
    // 初值本就是 true,这一次并不会多触发一轮渲染。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchPersona()
  }, [fetchPersona])

  // 实时状态(P3):60s 轮询(pr-agent 侧还有 30s 缓存,再快没有信息增量);失败静默,状态条消失即可。
  useEffect(() => {
    const pull = () =>
      fetch('/api/persona/live', { cache: 'no-store' })
        .then(res => res.json())
        .then(json => setLive(json as PersonaLive))
        .catch(() => setLive(null))
    void pull()
    const interval = setInterval(pull, 60_000)
    return () => clearInterval(interval)
  }, [])

  // three.js 场景:挂载时初始化一次;persona 数据到达/变化时经 applyManifest 应用外观。
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    let cancelled = false
    let cleanup: (() => void) | null = null

    const init = async () => {
      // Reason: 模型和下面的程序同时下载,不排队。先挂一个空的 catch:它可能在 await 之前就失败,
      // 那时还没人接,浏览器会报未处理的错误;真正的处理在后面 await 的地方。
      const modelFile = fetchModelFile(data?.renderManifest.user.model ?? 'base')
      modelFile.catch(() => {})
      // Reason: three + three-vrm 合计 ~700KB,动态 import 让它只随本面板加载,不进 dashboard 首包。
      const [THREE, { OrbitControls }, { GLTFLoader }, { MeshoptDecoder }, { VRMLoaderPlugin, VRMUtils }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/controls/OrbitControls.js'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
        import('@pixiv/three-vrm'),
      ])
      if (cancelled) return

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(30, mount.clientWidth / mount.clientHeight, 0.1, 30)
      // Reason: 2.9 距离下人物顶天立地(头脚贴容器边),气泡没有呼吸空间;拉远到 3.6
      // 并把目标点抬到腰际,人物约占画面 70% 高,四周留白给 tag 气泡与道具。
      camera.position.set(0, 1.3, 3.6)
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      renderer.setSize(mount.clientWidth, mount.clientHeight)
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
      mount.appendChild(renderer.domElement)

      const controls = new OrbitControls(camera, renderer.domElement)
      controls.target.set(0, 1.0, 0)
      controls.enableDamping = true
      controls.minDistance = 1.6
      controls.maxDistance = 4.5
      controls.maxPolarAngle = Math.PI / 1.9

      scene.add(new THREE.AmbientLight(0xffffff, 0.95))
      const sun = new THREE.DirectionalLight(0xffffff, 1.5)
      sun.position.set(1, 2, 2)
      scene.add(sun)
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.05, 48),
        new THREE.MeshBasicMaterial({ color: 0xe9e7e1 }),
      )
      disc.rotation.x = -Math.PI / 2
      scene.add(disc)

       
      let vrm: any = null

      const setBone = (name: string, z: number) => {
        const node = vrm?.humanoid?.getNormalizedBoneNode(name)
        if (node) node.rotation.set(0, 0, z)
      }
      const applyRelaxedPose = () => {
        setBone('leftUpperArm', 1.15)
        setBone('rightUpperArm', -1.15)
        setBone('leftLowerArm', 0.18)
        setBone('rightLowerArm', -0.18)
      }

      const parseVrm = async (file: ArrayBuffer) => {
        const loader = new GLTFLoader()
        loader.setMeshoptDecoder(MeshoptDecoder)
        loader.register(parser => new VRMLoaderPlugin(parser))
        const gltf = await loader.parseAsync(file, '')
        return gltf.userData.vrm
      }

      const applyManifest = (user: PersonaPayload['renderManifest']['user']) => {
        if (!vrm) return
        vrm.scene.scale.setScalar(user.scale || 1)
        const manager = vrm.expressionManager
        if (manager) {
          try {
            manager.setValue('happy', user.expression === 'happy' ? 0.6 : 0)
            manager.setValue('sad', user.expression === 'tired' ? 0.35 : 0)
          } catch {
            /* 模型缺该表情通道则忽略 */
          }
        }
      }

      try {
        vrm = await parseVrm(await modelFile)
        if (cancelled) {
          VRMUtils.deepDispose(vrm.scene)
          return
        }
        VRMUtils.rotateVRM0(vrm)
        scene.add(vrm.scene)
        applyRelaxedPose()
        setModel3d({ ready: true, note: '' })
      } catch (e) {
        if (cancelled) return
        console.error('[persona] 3D 模型加载失败:', e)
        setModel3d({ ready: false, note: '3D 没加载出来，先看静态图' })
      }

      sceneRef.current = {
        vrm,
        applyManifest,
        dispose: () => {
          if (vrm) VRMUtils.deepDispose(vrm.scene)
          renderer.dispose()
          renderer.domElement.remove()
        },
      }
      if (dataRef.current) applyManifest(dataRef.current.renderManifest.user)

      const clock = new THREE.Clock()
      renderer.setAnimationLoop(() => {
        const dt = clock.getDelta()
        const t = clock.elapsedTime
        if (vrm) {
          vrm.update(dt)
          // 程序化待机(P2):呼吸 + 重心慢摆 + 头部微动 + 周期眨眼。
          // 三条曲线频率互质(1.6/0.9/0.6),叠加后周期很长,看起来不像循环动画。
          const chest = vrm.humanoid?.getNormalizedBoneNode('chest')
          if (chest) chest.rotation.x = Math.sin(t * 1.6) * 0.015
          const spine = vrm.humanoid?.getNormalizedBoneNode('spine')
          if (spine) spine.rotation.z = Math.sin(t * 0.9) * 0.012
          const head = vrm.humanoid?.getNormalizedBoneNode('head')
          if (head) {
            head.rotation.y = Math.sin(t * 0.6) * 0.05
            head.rotation.z = Math.sin(t * 0.45 + 1) * 0.02
          }
          try {
            vrm.expressionManager?.setValue('blink', Math.max(0, 1 - Math.abs((t % 4.4) - 0.12) * 18))
          } catch {
            /* ignore */
          }
        }
        controls.update()
        renderer.render(scene, camera)
      })

      const resize = () => {
        camera.aspect = mount.clientWidth / mount.clientHeight
        camera.updateProjectionMatrix()
        renderer.setSize(mount.clientWidth, mount.clientHeight)
      }
      const observer = new ResizeObserver(resize)
      observer.observe(mount)

      cleanup = () => {
        observer.disconnect()
        renderer.setAnimationLoop(null)
        sceneRef.current?.dispose()
        sceneRef.current = null
      }
    }

    void init().catch(e => {
      if (cancelled) return
      console.error('[persona] 3D 初始化失败:', e)
      setModel3d({ ready: false, note: '这里显示不了 3D，先看静态图' })
    })
    return () => {
      cancelled = true
      cleanup?.()
    }
    // Reason: 场景只随挂载建一次;数据变化走下面的 applyManifest effect,避免整场景重建闪烁。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    dataRef.current = data
    if (data) sceneRef.current?.applyManifest(data.renderManifest.user)
  }, [data])

  const manifest = data?.renderManifest
  const companionMood: CompanionMood = manifest?.companion.sprite ?? 'neutral'
  const chips = data ? buildChips(data.traits) : []
  // 日子已经过了的比赛不再飘在旁边;「PR 伙伴 · 它记住的」里当成经历列着
  const tags = (manifest?.tags ?? []).filter(tag => !isPastGoal(tag.type, tag.content))

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PanelHeader
        title="数字分身"
        description={`PR 眼里的你，记忆和身体数据变了它就跟着变${data ? spaced(` · ${whenText(data.updatedAt)}更新`) : ''}`}
        action={(
          <button type="button" onClick={reproject} disabled={reprojecting || loading} className="pr-btn">
            {reprojecting ? '更新中' : '现在更新'}
          </button>
        )}
      />

      {error && (
        <p className="pr-error">分身没读出来：{error} <button type="button" onClick={fetchPersona} className="pr-link ml-2">再试一次</button></p>
      )}
      {!loading && !error && !data && <p className="pr-note">还没有生成过，点右上角「现在更新」。</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div
          className="bg-card relative overflow-hidden rounded-lg border shadow-sm"
          // Reason: 固定 560px 在宽屏下比例失衡(横向巨宽纵向局促);跟随视口高度,
          // 上限防超宽显示器上过高,下限保住小窗可用性。
          style={{ height: 'clamp(480px, 70vh, 760px)' }}
        >
          <div ref={mountRef} className="absolute inset-0" />

          {/* Reason: 静态图盖在 3D 画面上面再淡出,换过去时不会闪一下空白。宽度按图的比例走,窄屏和 3D 画面一样裁两边。 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={MODEL_POSTER}
            alt=""
            className={cn(
              'pointer-events-none absolute top-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2 transition-opacity duration-300',
              model3d.ready && 'opacity-0',
            )}
          />
          {model3d.note && (
            <p className="pr-meta absolute top-2 left-1/2 max-w-[80%] -translate-x-1/2 text-center" role="status">
              {model3d.note}
            </p>
          )}

          {live?.enabled && live.online && live.doing && (
            <div
              className="bg-background/95 text-muted-foreground absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-sm"
              title={live.app ?? undefined}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              正在{live.doing}
              {live.listening ? ` · ${live.listening}` : ''}
            </div>
          )}

          {manifest?.user.props.includes('race-bib') && (
            <div
              className="bg-background/95 absolute top-14 left-[26%] rotate-[-3deg] rounded-md border px-3 py-1.5 text-center shadow-sm"
              title="有进行中的赛事目标"
            >
              <p className="pr-meta">正在备赛</p>
              <p className="text-xs font-medium">{raceGoalName(data?.traits ?? []) ?? '一场比赛'}</p>
            </div>
          )}

          {tags.map((tag, index) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => setSelected(tag)}
              style={TAG_SLOTS[index] ?? TAG_SLOTS[TAG_SLOTS.length - 1]}
              aria-pressed={selected?.id === tag.id}
              className="pr-choice pr-choice--solid absolute"
            >
              {memoryLabel(tag.content)}
            </button>
          ))}

          {manifest && (
            <div className="absolute right-3 bottom-3 flex items-end gap-2">
              {manifest.companion.bubble && (
                <div className="bg-background/95 text-muted-foreground max-w-[180px] rounded-lg rounded-br-sm border px-3 py-2 text-xs leading-relaxed shadow-sm">
                  {manifest.companion.bubble}
                </div>
              )}
              <div className="shrink-0" title="PR 小跟班">
                <PersonaCompanion mood={companionMood} />
              </div>
            </div>
          )}

          {chips.length > 0 && (
            <div className="absolute bottom-3 left-3 flex max-w-[70%] flex-wrap gap-1.5">
              {chips.map(chip => (
                <span key={chip} className="bg-background/95 text-muted-foreground rounded-full border px-2.5 py-1 text-xs shadow-sm">
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="py-4">
          {selected ? (
            <div className="space-y-3">
              <p className="pr-label">{MEMORY_TYPE_TEXT[selected.type] ?? selected.type}</p>
              <p className="pr-lead">{memoryText(selected.content)}</p>
              <p className="pr-note">{certaintyText(selected.confidence)}。</p>
              <button type="button" onClick={onOpenPr} className="pr-link">不对？去 PR 伙伴里改</button>
            </div>
          ) : (
            <p className="pr-note">{tags.length ? '点一下人物旁边的标签，看它记住的是什么。' : error ? '' : '它记住你的习惯和目标后，会飘在人物旁边。'}</p>
          )}
        </div>
      </div>

      <Reveal label="变化记录" openLabel="收起变化记录">
        <PersonaHistory />
      </Reveal>
    </div>
  )
}
