/** 一个完整的人:身体衣服 + 五官 + 镜片 + 号码布 + 奖牌 + 道具。换样子时重拼一次几何体,动起来只转骨头。 */
import {
  BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion,
  Skeleton, SkinnedMesh, TorusGeometry, Vector3, type Material, type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import type { PersonaLook } from '../components/persona-shared'
import { bibTexture, Face, FACE_PATCH, shadowTexture } from './decals'
import type { FigureModel } from './model'
import { crankAngle, POSES } from './poses'
import { buildBench, buildBike, tinted, type Prop } from './props'
import { BONE_NAMES, restPosition, Rig } from './rig'
import { dress, single } from './wardrobe'

/** 换动作时从旧姿势过渡到新姿势用多久(秒) */
const EASE_SECONDS = 0.45
const BLINK_EVERY = 4.3
const BLINK_SECONDS = 0.13
const MAX_MEDALS = 3

const facing = (x: number, y: number): [number, number] => [(x + FACE_PATCH.half) / (FACE_PATCH.half * 2), (y - FACE_PATCH.bottom) / (FACE_PATCH.top - FACE_PATCH.bottom)]

export class Figure {
  readonly group = new Group()
  private readonly rig = new Rig()
  private readonly skin = new MeshStandardMaterial({ vertexColors: true })
  private readonly body: SkinnedMesh
  private readonly face = new Face()
  private readonly faceMesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial({
    map: this.face.texture, vertexColors: true, transparent: true, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }))
  private readonly lenses = new Mesh(new BufferGeometry(), new MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.06, roughness: 0.04, depthWrite: false }))
  private readonly bib = new Mesh(new PlaneGeometry(0.158, 0.1185, 14, 1), new MeshStandardMaterial({ roughness: 0.8, transparent: true, side: DoubleSide }))
  private readonly medals = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }))
  private readonly shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }))
  private prop: Prop | null = null
  private look: PersonaLook | null = null
  private easing: { since: number; from: Map<string, Quaternion>; hips: Vector3 } | null = null

  constructor(private readonly model: FigureModel) {
    // 粗糙度跟着每个点走,存在颜色的第四位里:头发、皮肤、布料、橡胶就能一次画完
    this.skin.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vColor.a;')
    }
    const start = new BufferGeometry()
    start.setAttribute('position', new BufferAttribute(new Float32Array(3), 3))
    this.body = new SkinnedMesh(start, this.skin)
    this.body.add(this.rig.bones.hips)
    this.body.updateMatrixWorld(true)
    this.body.bind(new Skeleton(BONE_NAMES.map(name => this.rig.bones[name])), this.body.matrixWorld)
    // 动作幅度大,自带的包围盒是建模姿势的,会误判成「在画面外」
    this.body.frustumCulled = false
    this.body.castShadow = this.body.receiveShadow = true
    this.faceMesh.receiveShadow = this.bib.receiveShadow = true
    this.lenses.renderOrder = 2
    for (const mesh of [this.faceMesh, this.lenses]) this.attach(mesh, 'head')
    this.attach(this.bib, 'chest')
    this.attach(this.medals, 'chest')
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.001
    this.group.add(this.body, this.shadow)
  }

  /** 挂到骨头上;坐标仍按建模时的位置写。 */
  private attach(object: Mesh, bone: 'head' | 'chest') {
    object.position.sub(restPosition(bone))
    this.rig.bones[bone].add(object)
  }

  /** 换一个样子。now 是当前时刻,用来从旧姿势平滑过渡;不传就直接换。 */
  wear(look: PersonaLook, now?: number) {
    if (this.look && now !== undefined && this.look.pose !== look.pose) {
      this.easing = {
        since: now,
        from: new Map(BONE_NAMES.map(name => [name, this.rig.bones[name].quaternion.clone()])),
        hips: this.rig.bones.hips.position.clone(),
      }
    }
    const before = this.look
    this.look = look
    for (const mesh of [this.body, this.faceMesh, this.lenses]) mesh.geometry.dispose()
    this.body.geometry = dress(this.model, look)
    this.faceMesh.geometry = single(this.model, 'face', look, facing)
    this.lenses.geometry = single(this.model, 'lens', look)
    this.lenses.visible = look.wear?.glasses !== false
    this.pinBib(look)
    this.hangMedals(look)

    if (before?.pose !== look.pose) {
      if (this.prop) this.group.remove(this.prop.group)
      this.prop?.dispose()
      this.prop = look.pose === 'ride' ? buildBike() : look.pose === 'rest' ? buildBench() : null
      if (this.prop) this.group.add(this.prop.group)
    }
    const [width, length] = POSES[look.pose].shadow
    this.shadow.scale.set(width, length, 1)
    this.shadow.position.z = look.pose === 'ride' ? 0.05 : look.pose === 'rest' ? -0.02 : 0
  }

  /** 衣服正面在 (x, y) 这里有多靠前:从正前方对着模型看过去,碰到的第一个面。号码布和绶带才贴得住。 */
  private front(x: number, y: number): number {
    const position = this.body.geometry.getAttribute('position').array
    const index = this.body.geometry.index?.array ?? []
    let z = 0
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
      const [ax, ay, bx, by, cx, cy] = [position[a] - x, position[a + 1] - y, position[b] - x, position[b + 1] - y, position[c] - x, position[c + 1] - y]
      const [wa, wb, wc] = [bx * cy - by * cx, cx * ay - cy * ax, ax * by - ay * bx]
      if (wa <= 0 || wb <= 0 || wc <= 0) continue
      z = Math.max(z, (position[a + 2] * wa + position[b + 2] * wb + position[c + 2] * wc) / (wa + wb + wc))
    }
    return z
  }

  private pinBib({ bib }: PersonaLook) {
    const material = this.bib.material as MeshStandardMaterial
    material.map?.dispose()
    material.map = bib && bibTexture(bib)
    material.needsUpdate = true
    this.bib.visible = Boolean(bib)
    if (!bib) return
    const [x0, y0] = [0, 0.585]
    const middle = this.front(x0, y0)
    const [half, edge] = [0.079, this.front(0.072, y0)]
    const position = this.bib.geometry.getAttribute('position')
    // 中间贴肚子,两边跟着身体弯过去
    for (let i = 0; i < position.count; i++) position.setZ(i, (edge - middle) * (position.getX(i) / half) ** 2)
    position.needsUpdate = true
    this.bib.geometry.computeVertexNormals()
    this.bib.position.set(x0, y0, middle + 0.005).sub(restPosition('chest'))
  }

  private hangMedals({ medals, bib }: PersonaLook) {
    this.medals.geometry.dispose()
    const count = Math.min(MAX_MEDALS, medals)
    this.medals.visible = count > 0
    if (!count) return
    // 有号码布时挂短一点,别压住字
    const low = new Vector3(0, bib ? 0.69 : 0.665, 0)
    low.z = this.front(0, low.y) + 0.006
    const hung = Array.from({ length: count }, (_, i) => {
      const x = (i - (count - 1) / 2) * 0.03
      const at = new Vector3(x, low.y - 0.019 + Math.abs(x) * 0.2, low.z + 0.003 - i * 0.0015)
      return [
        new CylinderGeometry(0.0205, 0.0205, 0.0045, 28).rotateX(Math.PI / 2), new TorusGeometry(0.0205, 0.0032, 8, 32), new CylinderGeometry(0.009, 0.0115, 0.0085, 5).rotateX(Math.PI / 2),
      ].map(piece => tinted(piece.translate(at.x, at.y, at.z), '#ffc53a'))
    }).flat()
    const pieces = [...hung, ...[1, -1].map(side => tinted(this.strap(side, low), '#d63f4c'))]
    this.medals.geometry = mergeGeometries(pieces)
    for (const piece of pieces) piece.dispose()
  }

  /** 绶带:从领口贴着胸口走到奖牌。 */
  private strap(side: number, low: Vector3): BufferGeometry {
    const steps = 8
    const strap = new PlaneGeometry(0.017, 1, 1, steps)
    const position = strap.getAttribute('position')
    const top = 0.795
    for (let i = 0; i < position.count; i++) {
      const s = 0.5 - position.getY(i)
      const [middle, y] = [side * 0.05 * (1 - s) ** 0.9, top + (low.y - top) * s]
      position.setXYZ(i, middle + position.getX(i), y, this.front(middle, y) + 0.0045)
    }
    strap.computeVertexNormals()
    return strap
  }

  /** 摆到 t 秒那一刻。 */
  pose(t: number) {
    if (!this.look) return
    this.rig.reset()
    POSES[this.look.pose].place(this.rig, t)
    this.prop?.spin?.(crankAngle(t))
    if (this.easing) {
      const s = (t - this.easing.since) / EASE_SECONDS
      if (s >= 1 || s < 0) this.easing = null
      else {
        const eased = s * s * (3 - 2 * s)
        for (const name of BONE_NAMES) {
          const bone = this.rig.bones[name]
          bone.quaternion.copy((this.easing.from.get(name) as Quaternion).clone().slerp(bone.quaternion, eased))
        }
        const { position } = this.rig.bones.hips
        position.copy(this.easing.hips.clone().lerp(position, eased))
      }
    }
    this.face.draw(this.look.mood, t % BLINK_EVERY > BLINK_EVERY - BLINK_SECONDS)
  }

  dispose() {
    this.prop?.dispose()
    const meshes: Mesh[] = [this.body, this.faceMesh, this.lenses, this.bib, this.medals, this.shadow]
    for (const { geometry, material } of meshes) {
      geometry.dispose()
      const { map } = material as Material & { map?: Texture | null }
      map?.dispose()
      ;(material as Material).dispose()
    }
    this.body.skeleton.dispose()
  }
}
