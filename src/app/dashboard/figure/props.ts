/** 道具:骑车时的公路车(车把朝前 +z)、歇着时坐的长凳。大小按三头身的人配。 */
import {
  BufferAttribute, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
  type BufferGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const WHEEL = 0.196
/** 中轴、车把的位置;姿势那边要按这些坐标去踩、去握 */
export const CRANK = new Vector3(0, 0.172, 0)
export const CRANK_LENGTH = 0.066
export const HOODS = new Vector3(0.112, 0.655, 0.262)
/** 坐垫顶面 */
export const SADDLE = new Vector3(0, 0.492, -0.15)
const REAR = new Vector3(0, WHEEL, -0.262)
const FRONT = new Vector3(0, WHEEL, 0.372)
const HEAD_TOP = new Vector3(0, 0.545, 0.196)
const HEAD_LOW = new Vector3(0, 0.44, 0.236)
const SEAT = new Vector3(0, 0.4, -0.114)
const PAINT = '#e8503f'
const BLACK = '#1d1d21'
const STEEL = '#c9ccd2'

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const UP = v(0, 1, 0)

/** 整块染成一个颜色,好和别的并在一起画。 */
export function tinted(geometry: BufferGeometry, hex: string): BufferGeometry {
  const { r, g, b } = new Color(hex)
  const count = geometry.getAttribute('position').count
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: count }, () => [r, g, b]).flat()), 3))
  return geometry
}
const rod = (from: Vector3, to: Vector3, radius: number, hex: string, around = 14) => {
  const geometry = new CapsuleGeometry(radius, from.distanceTo(to), 4, around, 1)
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize()))
  const middle = from.clone().add(to).multiplyScalar(0.5)
  return tinted(geometry.translate(middle.x, middle.y, middle.z), hex)
}
const ball = (at: Vector3, size: Vector3, hex: string) => tinted(new SphereGeometry(1, 20, 14).scale(size.x, size.y, size.z).translate(at.x, at.y, at.z), hex)
const pipe = (points: Vector3[], radius: number, hex: string) => tinted(new TubeGeometry(new CatmullRomCurve3(points), 22, radius, 10), hex)
/** 轮轴沿着 x 的圆盘和圆环 */
const disc = (radius: number, wide: number, hex: string, x = 0) => tinted(new CylinderGeometry(radius, radius, wide, 32).rotateZ(Math.PI / 2).translate(x, 0, 0), hex)
const hoop = (radius: number, tube: number, hex: string, x = 0) => tinted(new TorusGeometry(radius, tube, 10, 56).rotateY(Math.PI / 2).translate(x, 0, 0), hex)

/** 都并成一份,一次画完。 */
function together(pieces: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(pieces)
  for (const piece of pieces) piece.dispose()
  return merged
}

function frameParts(): BufferGeometry[] {
  const parts = [
    rod(CRANK, SEAT, 0.0125, PAINT), rod(CRANK, HEAD_LOW, 0.0165, PAINT), rod(SEAT, HEAD_TOP.clone().add(v(0, -0.022, 0.008)), 0.0125, PAINT),
    rod(HEAD_TOP, HEAD_LOW, 0.0165, PAINT), disc(0.021, 0.036, BLACK).translate(CRANK.x, CRANK.y, CRANK.z),
    rod(SEAT, SADDLE.clone().add(v(0, -0.02, 0.004)), 0.0085, BLACK),
    ball(SADDLE.clone().add(v(0, -0.007, -0.034)), v(0.044, 0.0135, 0.046), BLACK), ball(SADDLE.clone().add(v(0, -0.006, 0.026)), v(0.017, 0.0115, 0.064), BLACK),
    // 水壶
    rod(CRANK.clone().lerp(HEAD_LOW, 0.36).add(v(0, 0.029, -0.018)), CRANK.clone().lerp(HEAD_LOW, 0.62).add(v(0, 0.029, -0.018)), 0.0165, '#f4f3ee'),
    rod(CRANK.clone().lerp(HEAD_LOW, 0.69).add(v(0, 0.029, -0.018)), CRANK.clone().lerp(HEAD_LOW, 0.72).add(v(0, 0.029, -0.018)), 0.0085, '#a3e635'),
  ]
  for (const side of [1, -1]) {
    parts.push(
      rod(CRANK.clone().add(v(side * 0.014, 0, -0.018)), REAR.clone().add(v(side * 0.024, 0, 0)), 0.0068, PAINT),
      rod(SEAT.clone().add(v(side * 0.009, -0.008, -0.004)), REAR.clone().add(v(side * 0.024, 0, 0)), 0.0062, PAINT),
      pipe([HEAD_LOW.clone().add(v(side * 0.006, -0.006, 0.002)), HEAD_LOW.clone().add(v(side * 0.026, -0.06, 0.024)), FRONT.clone().add(v(side * 0.025, 0.02, -0.012)), FRONT.clone().add(v(side * 0.024, 0, 0))], 0.0085, BLACK),
    )
    const end = v(side * HOODS.x, HOODS.y - 0.022, HOODS.z - 0.052)
    parts.push(
      pipe([end, end.clone().add(v(0, 0.002, 0.05)), end.clone().add(v(0, -0.028, 0.078)), end.clone().add(v(0, -0.072, 0.056)), end.clone().add(v(0, -0.086, 0)), end.clone().add(v(0, -0.085, -0.03))], 0.0092, BLACK),
      rod(end.clone().add(v(0, 0.006, 0.04)), end.clone().add(v(0, 0.036, 0.066)), 0.0108, BLACK),
      rod(end.clone().add(v(0, 0.012, 0.074)), end.clone().add(v(0, -0.046, 0.082)), 0.0042, STEEL),
    )
  }
  const bar = v(0, HOODS.y - 0.022, HOODS.z - 0.052)
  parts.push(
    rod(bar.clone().setX(-HOODS.x), bar.clone().setX(HOODS.x), 0.0092, BLACK),
    rod(HEAD_TOP, HEAD_TOP.clone().add(v(0, 0.062, -0.018)), 0.0125, BLACK), rod(HEAD_TOP.clone().add(v(0, 0.066, -0.018)), bar, 0.0105, BLACK),
  )
  return parts
}

export interface Prop {
  group: Group
  /** 踩到哪了(弧度);轮子按齿比跟着转 */
  spin?: (angle: number) => void
  dispose: () => void
}

export function buildBike(): Prop {
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.34 })
  const group = new Group()
  const add = (geometry: BufferGeometry, at?: Vector3) => {
    const mesh = new Mesh(geometry, paint)
    mesh.castShadow = mesh.receiveShadow = true
    if (at) mesh.position.copy(at)
    group.add(mesh)
    return mesh
  }
  const frame = add(together(frameParts()))
  const crank = add(together([
    disc(0.041, 0.004, BLACK, -0.027), hoop(0.041, 0.0038, STEEL, -0.027), disc(0.013, 0.07, BLACK),
    ...[1, -1].flatMap(side => [
      rod(v(side * 0.037, 0, 0), v(side * 0.041, 0, side * CRANK_LENGTH), 0.0068, BLACK),
      rod(v(side * 0.05, 0, side * CRANK_LENGTH), v(side * 0.082, 0, side * CRANK_LENGTH), 0.0082, BLACK),
    ]),
  ]), CRANK)
  const spokes = Array.from({ length: 9 }, (_, i) => {
    const angle = i / 9 * Math.PI
    const rim = v(0, Math.cos(angle), Math.sin(angle)).multiplyScalar(WHEEL - 0.022)
    return rod(rim, rim.clone().negate(), 0.0015, STEEL, 6)
  })
  const wheel = together([hoop(WHEEL - 0.0125, 0.0125, BLACK), hoop(WHEEL - 0.029, 0.007, '#3c3d44'), disc(0.014, 0.05, STEEL), ...spokes])
  const wheels = [add(wheel, REAR), add(wheel, FRONT)]
  return {
    group,
    spin(angle) {
      crank.rotation.x = angle
      for (const each of wheels) each.rotation.x = angle * 2.4
    },
    dispose() {
      for (const geometry of [frame.geometry, crank.geometry, wheel]) geometry.dispose()
      paint.dispose()
    },
  }
}

/** 长凳坐面有多高、放在多靠后 */
export const BENCH = { top: 0.212, z: -0.075 } as const

export function buildBench(): Prop {
  const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  const plank = (z: number, hex: string) => tinted(new RoundedBoxGeometry(0.62, 0.026, 0.078, 3, 0.01).translate(0, BENCH.top - 0.013, BENCH.z + z), hex)
  const parts = [plank(-0.043, '#d9a877'), plank(0.043, '#e0b184')]
  for (const side of [1, -1]) {
    const x = side * 0.235
    parts.push(
      tinted(new RoundedBoxGeometry(0.028, 0.02, 0.15, 3, 0.006).translate(x, BENCH.top - 0.034, BENCH.z), '#35363d'),
      ...[1, -1].map(end => rod(v(x, BENCH.top - 0.04, BENCH.z + end * 0.052), v(x + side * 0.014, 0.012, BENCH.z + end * 0.07), 0.0115, '#35363d')),
    )
  }
  const mesh = new Mesh(mergeGeometries(parts.map(part => part.index ? part.toNonIndexed() : part)), wood)
  for (const part of parts) part.dispose()
  mesh.castShadow = mesh.receiveShadow = true
  const group = new Group()
  group.add(mesh)
  return { group, dispose() { mesh.geometry.dispose(); wood.dispose() } }
}
