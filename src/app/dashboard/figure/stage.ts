/** 舞台:灯光、镜头、什么时候重画。 */
import {
  DirectionalLight, Group, MathUtils, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import type { PersonaLook } from '../components/persona-shared'
import { Figure } from './figure'
import type { FigureModel } from './model'
import { POSES } from './poses'

/** 每秒最多画这么多次。Reason: 动作是连续算出来的,30 次已经顺滑,再多只是费电。 */
const FRAME_MS = 1000 / 30
/** 静止画面取动作的这一刻(秒):跑步时两腿正好张开 */
const STILL_AT = 0.17
const FOV = 22

export interface Stage {
  show: (look: PersonaLook) => void
  dispose: () => void
}

/** 像拍手办:一盏柔和的主灯带影子,背后一盏冷光勾边,四周是摄影棚的反光。 */
export function setScene(renderer: WebGLRenderer, figure: Figure) {
  renderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  const maker = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const surroundings = maker.fromScene(room, 0.04)
  room.dispose()
  maker.dispose()
  scene.environment = surroundings.texture
  scene.environmentIntensity = 0.62

  const lights = new Group()
  const sun = new DirectionalLight('#fff0df', 2.2)
  sun.position.set(-1.3, 4, 2.6)
  sun.target.position.set(0, 0.6, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.95, bottom: -0.8, near: 1.5, far: 7 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.014
  sun.shadow.radius = 5
  const rim = new DirectionalLight('#cfdcff', 2)
  rim.position.set(1.8, 2.2, -2.4)
  rim.target = sun.target
  lights.add(sun, sun.target, rim)

  const floor = new Mesh(new PlaneGeometry(5, 5), new ShadowMaterial({ opacity: 0.1 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(figure.group, lights, floor)

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 30)
  const aim = (view: number, focus: number, distance: number, aspect: number) => {
    // 画面比人还窄时(手机),往后退,别把人裁掉
    const far = distance * Math.max(1, 0.82 / aspect)
    camera.aspect = aspect
    camera.position.set(Math.sin(view) * far, focus + far * 0.09, Math.cos(view) * far)
    camera.lookAt(0, focus, 0)
    camera.updateProjectionMatrix()
    // 灯跟着镜头走,转到哪边脸都是亮的
    lights.rotation.y = view
  }
  return {
    scene, camera, aim,
    dispose() {
      surroundings.dispose()
      sun.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
    },
  }
}

export function createStage(mount: HTMLElement, model: FigureModel): Stage {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  const canvas = renderer.domElement
  // 横着拖是转人,竖着滑还是滚页面
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab'
  mount.appendChild(canvas)

  const figure = new Figure(model)
  const set = setScene(renderer, figure)
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

  let look: PersonaLook | null = null
  let turned = 0
  let framing: { view: number; focus: number; distance: number } | null = null
  let clock = STILL_AT
  let last = 0
  let request = 0
  let visible = true

  const draw = (seconds: number) => {
    if (!look || !mount.clientWidth || !mount.clientHeight) return
    const goal = POSES[look.pose]
    framing ??= { view: goal.view, focus: goal.focus, distance: goal.distance }
    const speed = calm.matches ? 1 : 1 - Math.exp(-seconds * 7)
    for (const key of ['view', 'focus', 'distance'] as const) framing[key] = MathUtils.lerp(framing[key], goal[key], speed)
    figure.pose(clock)
    set.aim(framing.view + turned, framing.focus, framing.distance, mount.clientWidth / mount.clientHeight)
    renderer.render(set.scene, set.camera)
  }

  const tick = (now: number) => {
    request = requestAnimationFrame(tick)
    const passed = now - last
    if (passed < FRAME_MS - 2) return
    last = now
    // 切走再回来时别一下跳过去
    const seconds = Math.min(0.1, passed / 1000)
    clock += seconds
    draw(seconds)
  }

  /** 看得见、而且没有要求「减少动画」,才一直画;否则画一张就停。 */
  const wake = () => {
    cancelAnimationFrame(request)
    request = 0
    if (!visible || document.hidden) return
    if (calm.matches) draw(1)
    else request = requestAnimationFrame(tick)
  }

  const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake() })
  watcher.observe(mount)
  const resizer = new ResizeObserver(() => {
    renderer.setSize(mount.clientWidth, mount.clientHeight, false)
    draw(0)
  })
  resizer.observe(mount)
  document.addEventListener('visibilitychange', wake)
  calm.addEventListener('change', wake)

  const onDown = (event: PointerEvent) => { canvas.setPointerCapture(event.pointerId); canvas.style.cursor = 'grabbing' }
  const onMove = (event: PointerEvent) => {
    if (!canvas.hasPointerCapture(event.pointerId)) return
    turned -= event.movementX * 0.011
    if (calm.matches) draw(1)
  }
  const onUp = () => { canvas.style.cursor = 'grab' }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)

  return {
    show(next) {
      figure.wear(next, calm.matches ? undefined : clock)
      look = next
      turned = 0
      if (calm.matches) draw(1)
    },
    dispose() {
      cancelAnimationFrame(request)
      watcher.disconnect()
      resizer.disconnect()
      document.removeEventListener('visibilitychange', wake)
      calm.removeEventListener('change', wake)
      figure.dispose()
      set.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
