/** 头:脸、耳朵、头发、眼镜、骑行头盔。脸上的眼睛嘴巴是网页里画上去的,这里只管起伏。 */
import {
  carve, cone, ellipsoid, inflate, join, keep, mirror, mix, place, ribbon, smooth, soften, within, type P3, type Sdf,
} from './sdf'

// ── 脸 ──
const skull = ellipsoid([0, 1.095, -0.018], [0.147, 0.155, 0.158])
/** full 是脸有多圆(-1..1),跟着身材走,幅度很小。 */
const plain = (full: number) => join(0.07, skull,
  ellipsoid([0, 0.985, 0.008], [0.139 + 0.008 * full, 0.118 + 0.003 * full, 0.13 + 0.003 * full]),
  mirror(ellipsoid([0.055, 0.975, 0.045], [0.085 + 0.008 * full, 0.078 + 0.005 * full, 0.084 + 0.003 * full])),
  ellipsoid([0, 0.903, 0.064], [0.058 + 0.006 * full, 0.037 + 0.004 * full, 0.057 + 0.003 * full]),
)
const plainFace = plain(0)
/** 从正面看,脸上 (x, y) 这一点有多靠前。 */
export function frontOf(shape: Sdf, x: number, y: number): number {
  let z = 0.24
  for (let round = 0; round < 60; round++) z -= shape(x, y, z) * 0.7
  return z
}
/** 贴着脸走的一条软管:点是 [x, y, 粗细, 埋进去多深]。 */
const along = (...points: Array<[number, number, number, number]>) => {
  const nodes = points.map(([x, y, r, deep]) => ({ at: [x, y, frontOf(plainFace, x, y) - deep] as P3, r }))
  return join(0.002, ...nodes.slice(1).map((node, i) => cone(nodes[i].at, node.at, nodes[i].r, node.r)))
}
const nose = join(0.012,
  cone([0, 1.062, 0.13], [0, 1.006, 0.152], 0.0105, 0.0175),
  ellipsoid([0, 1.001, 0.16], [0.0255, 0.0195, 0.0225]),
  mirror(ellipsoid([0.0275, 0.995, 0.1455], [0.0175, 0.0145, 0.0185])),
)
const nostrils = mirror(ellipsoid([0.0135, 0.9815, 0.1545], [0.0068, 0.0042, 0.0075]))
const sockets = mirror(ellipsoid([0.068, 1.06, 0.174], [0.043, 0.023, 0.034]))
const brows = mirror(ellipsoid([0.064, 1.1, 0.118], [0.046, 0.016, 0.022]))
const upperLip = mirror(along([0, 0.9505, 0.0078, 0.0035], [0.012, 0.9515, 0.0078, 0.0035], [0.03, 0.951, 0.006, 0.0032], [0.051, 0.9535, 0.0026, 0.002]))
const lowerLip = mirror(along([0, 0.9365, 0.0105, 0.0052], [0.018, 0.9375, 0.0098, 0.005], [0.036, 0.943, 0.0062, 0.0036], [0.05, 0.951, 0.0024, 0.002]))
const ears = mirror(place(
  carve(ellipsoid([0, 0, 0], [0.018, 0.049, 0.034]), ellipsoid([0.018, 0.003, 0.008], [0.011, 0.032, 0.019]), 0.012),
  [0.152, 1.022, -0.012], [0.12, 0.42, -0.14],
))
export const faceOf = (full: number) => join(0.012,
  carve(join(0.007, join(0.02, carve(join(0.02, plain(full), brows), sockets, 0.03), nose), upperLip, lowerLip), nostrils, 0.005),
  ears,
)
export const face = faceOf(0)
export const neck = cone([0, 0.775, -0.0135], [0, 0.93, -0.01], 0.0555, 0.056)

// ── 头发 ──
// 在「头皮坐标」里做:离头皮多高、离发旋多远、朝哪个方向。一绺头发就是这张图上的一片叶子。
const SCALP_CENTER: P3 = [0, 1.095, -0.02]
const SCALP: P3 = [0.158, 0.17, 0.17]
const ACROSS = 0.166
const unit = ([x, y, z]: P3): P3 => { const long = Math.hypot(x, y, z); return [x / long, y / long, z / long] }
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** 发旋:头顶偏后、偏他右手边一点 */
const WHORL = unit([-0.14, 0.97, -0.12])
const LEFT = unit(cross(WHORL, [0, 0, 1]))
const AHEAD = cross(LEFT, WHORL)

type Spot = [azimuth: number, polar: number]
const spotOf = (direction: P3): Spot => [Math.atan2(dot(direction, LEFT), dot(direction, AHEAD)), Math.acos(Math.min(1, Math.max(-1, dot(direction, WHORL))))]
const directionOf = ([azimuth, polar]: Spot): P3 => {
  const [a, b, c] = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)]
  return [a * LEFT[0] + b * WHORL[0] + c * AHEAD[0], a * LEFT[1] + b * WHORL[1] + c * AHEAD[1], a * LEFT[2] + b * WHORL[2] + c * AHEAD[2]]
}
/** 从正面看落在 (x, y) 的那一点。 */
const facing = (x: number, y: number): Spot => {
  const [a, b] = [x / SCALP[0], (y - SCALP_CENTER[1]) / SCALP[1]]
  return spotOf([a, b, Math.sqrt(Math.max(0.0004, 1 - a * a - b * b))])
}
/** 沿着某个方向往下走,走到 y 那么低。 */
const downTo = (azimuth: number, y: number): Spot => {
  let [low, high] = [0.3, 2.6]
  for (let round = 0; round < 30; round++) {
    const middle = (low + high) / 2
    if (SCALP_CENTER[1] + directionOf([azimuth, middle])[1] * SCALP[1] > y) low = middle
    else high = middle
  }
  return [azimuth, low]
}

interface Lock { from: Spot; to: Spot; width: number; thick: number; lift: number; sway?: number; flick?: number }
const turned = (angle: number) => angle - Math.round(angle / (Math.PI * 2)) * Math.PI * 2
/** 一片叶子:根部窄、中间宽、发梢尖;sway 让它带点弧度,flick 让发梢翘起来。 */
const lockAt = ({ from, to, width, thick, lift, sway = 0, flick = 0 }: Lock) => {
  const swing = turned(to[0] - from[0])
  return (high: number, azimuth: number, polar: number) => {
    const raw = (polar - from[1]) / (to[1] - from[1])
    const t = Math.min(1, Math.max(0, raw))
    const side = turned(azimuth - from[0] - swing * smooth(t, -0.2, 0.75) - sway * Math.sin(t * Math.PI)) * Math.sin(polar) * ACROSS
    const wide = Math.max(0.0015, width * mix(0.5, 1, smooth(t, 0, 0.5)) * Math.sqrt(Math.max(0, 1 - smooth(t, 0.52, 1.02) ** 1.15)))
    const deep = thick * mix(0.85, 1, Math.sin(t * Math.PI)) * mix(1, 0.62, smooth(t, 0.75, 1))
    const rise = high - lift - flick * smooth(t, 0.6, 1)
    const d = (Math.hypot(side / wide, rise / deep) - 1) * Math.min(wide, deep)
    const past = Math.abs(raw - t) * Math.abs(to[1] - from[1]) * ACROSS
    return past > 0 ? Math.hypot(Math.max(0, d), past) : d
  }
}
const locks = (k: number, list: Lock[]): Sdf => {
  const all = list.map(lockAt)
  return (x, y, z) => {
    const p: P3 = [(x - SCALP_CENTER[0]) / SCALP[0], (y - SCALP_CENTER[1]) / SCALP[1], (z - SCALP_CENTER[2]) / SCALP[2]]
    const far = Math.hypot(...p) || 1e-6
    const [azimuth, polar] = spotOf([p[0] / far, p[1] / far, p[2] / far])
    const high = (far - 1) * ACROSS
    let d = Infinity
    for (const each of all) d = d === Infinity ? each(high, azimuth, polar) : soften(d, each(high, azimuth, polar), k)
    return d
  }
}

/** 发际线:额头露出来,耳朵上面收住,后面盖到脖子根。 */
const hairline = (azimuth: number) => {
  const back = (1 - Math.cos(azimuth)) / 2
  return mix(1.12, 1.6, smooth(back, 0.08, 0.36)) + 0.98 * smooth(back, 0.5, 0.86)
}
const cap: Sdf = (x, y, z) => {
  const shell = Math.max(
    ellipsoid(SCALP_CENTER, [SCALP[0] + 0.007, SCALP[1] + 0.007, SCALP[2] + 0.007])(x, y, z),
    -ellipsoid(SCALP_CENTER, [SCALP[0] - 0.02, SCALP[1] - 0.02, SCALP[2] - 0.02])(x, y, z),
  )
  const [px, py, pz] = [(x - SCALP_CENTER[0]) / SCALP[0], (y - SCALP_CENTER[1]) / SCALP[1], (z - SCALP_CENTER[2]) / SCALP[2]]
  const polar = Math.acos(Math.min(1, Math.max(-1, py / (Math.hypot(px, py, pz) || 1))))
  return Math.max(shell, (polar - hairline(Math.atan2(px, pz))) * 0.15)
}

const root = (azimuth: number, polar = 0.2): Spot => [azimuth, polar]
// 刘海:大片、长短不一;发梢的位置决定了像不像
const FRINGE: Lock[] = [
  { from: root(-0.95), to: facing(-0.133, 1.118), width: 0.041, thick: 0.023, lift: 0.003, sway: -0.05 },
  { from: root(-0.3), to: facing(-0.031, 1.128), width: 0.036, thick: 0.022, lift: 0.002, sway: -0.08 },
  { from: root(-0.55), to: facing(-0.057, 1.124), width: 0.04, thick: 0.023, lift: 0.008, sway: -0.1 },
  { from: root(0.1), to: facing(0.036, 1.124), width: 0.043, thick: 0.023, lift: 0.007, sway: -0.1 },
  { from: root(0.5), to: facing(0.096, 1.122), width: 0.043, thick: 0.023, lift: 0.004, sway: -0.08 },
  { from: root(0.85), to: facing(0.13, 1.12), width: 0.038, thick: 0.023, lift: 0.008, sway: -0.06 },
]
// 鬓角上面两片往外张,头型的轮廓靠它们
const SIDES: Lock[] = [
  { from: root(-1.4), to: downTo(-1.42, 1.13), width: 0.05, thick: 0.023, lift: 0.009, flick: 0.004 },
  { from: root(1.35), to: downTo(1.42, 1.128), width: 0.05, thick: 0.023, lift: 0.009, flick: 0.006 },
  { from: root(-1.75), to: downTo(-1.8, 1.075), width: 0.052, thick: 0.022, lift: 0.004 },
  { from: root(1.7), to: downTo(1.78, 1.075), width: 0.052, thick: 0.022, lift: 0.004 },
]
const BACK: Lock[] = [2.15, 2.55, 2.95, 3.35, 3.75, 4.13].map((azimuth, i) => ({
  from: root(azimuth), to: downTo(azimuth + 0.06, 0.944 + 0.014 * (i % 2) + 0.05 * Math.abs(Math.cos(azimuth / 2 + 0.05))),
  width: 0.05, thick: 0.022, lift: 0.003 + (i % 2) * 0.004, sway: 0.05,
}))
// 头顶盖着的一层短的,从发旋往外散
const TOP: Lock[] = [
  { from: root(-0.75, 0.06), to: facing(-0.124, 1.213), width: 0.036, thick: 0.019, lift: 0.019, sway: -0.12 },
  { from: root(-0.3, 0.06), to: facing(-0.05, 1.218), width: 0.031, thick: 0.019, lift: 0.022, sway: -0.15 },
  { from: root(0.15, 0.06), to: facing(0.02, 1.214), width: 0.034, thick: 0.02, lift: 0.021, sway: 0.12 },
  { from: root(0.45, 0.06), to: facing(0.052, 1.207), width: 0.033, thick: 0.02, lift: 0.025, sway: 0.16 },
  { from: root(0.85, 0.06), to: facing(0.137, 1.212), width: 0.04, thick: 0.02, lift: 0.022, sway: 0.12, flick: 0.005 },
  { from: root(-1.3, 0.06), to: downTo(-1.5, 1.2), width: 0.042, thick: 0.02, lift: 0.018, sway: -0.1 },
  { from: root(1.5, 0.06), to: downTo(1.62, 1.19), width: 0.044, thick: 0.02, lift: 0.019, sway: 0.1 },
  { from: root(2.15, 0.06), to: downTo(2.3, 1.15), width: 0.046, thick: 0.02, lift: 0.018, sway: 0.1 },
  { from: root(2.85, 0.06), to: downTo(3.0, 1.13), width: 0.046, thick: 0.02, lift: 0.02, sway: 0.1 },
  { from: root(-2.65, 0.06), to: downTo(-2.6, 1.14), width: 0.046, thick: 0.02, lift: 0.018, sway: 0.1 },
  { from: root(-1.95, 0.06), to: downTo(-2.0, 1.17), width: 0.046, thick: 0.02, lift: 0.02, sway: -0.08 },
]
const sideburns = mirror(ribbon([
  { at: [0.147, 1.09, 0.03], out: [0.96, 0, 0.28], width: 0.03, thick: 0.012 },
  { at: [0.147, 1.05, 0.038], out: [0.96, 0, 0.28], width: 0.017, thick: 0.009 },
  { at: [0.143, 1.015, 0.042], out: [0.96, 0, 0.28], width: 0.006, thick: 0.005 },
]))
/** 戴头盔时只留这一层,头盔外面露出来的就是它。 */
export const hairUnderHelmet = join(0.003, join(0.012, cap, sideburns), locks(0.003, [...FRINGE, ...SIDES, ...BACK]))
export const hair = join(0.004, hairUnderHelmet, locks(0.003, TOP))

// ── 眼镜 ──
/** 镜片朝两边微微往后弯 */
const lensDepth = (x: number) => 0.1635 - 1.0 * x * x
const HALF: readonly [number, number] = [0.0605, 0.0395]
const CENTER: readonly [number, number] = [0.0715, 1.0525]
/** 镜框平面上的圆角方形,下边略窄。 */
const rim = (x: number, y: number) => {
  const drop = (CENTER[1] - y) / HALF[1]
  const wide = HALF[0] - 0.0035 * Math.max(0, drop)
  const round = 0.021
  const [qx, qy] = [Math.abs(x - CENTER[0]) - wide + round, Math.abs(y - CENTER[1]) - HALF[1] + round]
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(0, Math.max(qx, qy)) - round
}
const frameRing: Sdf = (x, y, z) => {
  const ax = Math.abs(x)
  // 上边框粗、下边框细
  const heft = mix(0.0038, 0.0062, smooth(y, CENTER[1] - 0.02, CENTER[1] + 0.036))
  const [flat, deep] = [Math.abs(rim(ax, y)) - heft, Math.abs(z - lensDepth(ax)) - 0.0062]
  const round = 0.0028
  return Math.hypot(Math.max(flat + round, 0), Math.max(deep + round, 0)) + Math.min(0, Math.max(flat, deep) + round) - round
}
const bridge = join(0.004,
  cone([-0.012, 1.07, 0.1635], [0, 1.0735, 0.1645], 0.0056), cone([0.012, 1.07, 0.1635], [0, 1.0735, 0.1645], 0.0056))
const temples = mirror(join(0.004,
  cone([0.1325, 1.074, 0.146], [0.1495, 1.0735, 0.115], 0.0062, 0.005),
  cone([0.1495, 1.0735, 0.115], [0.166, 1.066, 0], 0.005, 0.0042),
))
export const glasses = join(0.004, frameRing, bridge, temples)
export const lenses: Sdf = (x, y, z) => {
  const ax = Math.abs(x)
  return Math.max(rim(ax, y) + 0.001, Math.abs(z - lensDepth(ax)) - 0.0012)
}

// ── 骑行头盔 ──
const shellShape = join(0.02, ellipsoid([0, 1.115, -0.028], [0.197, 0.207, 0.211]), ellipsoid([0, 1.12, -0.09], [0.17, 0.17, 0.175]))
/** 壳子在 (x, z) 这里有多高。 */
const shellTop = (x: number, z: number) => {
  let y = 1.4
  for (let round = 0; round < 60; round++) y -= shellShape(x, y, z) * 0.7
  return y
}
/** 通风口:五条顺着头型走的长槽,两头尖 */
const vents = join(0.001, ...[-0.112, -0.057, 0, 0.057, 0.112].flatMap(x => [[0.125, 0.012], [-0.03, -0.165]].map(([from, to]) => {
  const line = [0, 0.25, 0.5, 0.75, 1].map((s): P3 => { const z = mix(from, to, s) - Math.abs(x) * 0.35; const side = x * (1 - 0.9 * Math.abs(z) ** 1.5); return [side, shellTop(side, z), z] })
  const wide = [0.0055, 0.0115, 0.013, 0.0115, 0.0055]
  return within(join(0.002, ...line.slice(1).map((at, n) => cone(line[n], at, wide[n], wide[n + 1]))), line[2], 0.11)
})))
/** 帽檐前高后低 */
const brim: Sdf = (_x, y, z) => (1.142 + z * 0.12 - 0.03 * smooth(-z, 0.02, 0.18) - y) * 0.95
export const helmet = keep(
  carve(carve(shellShape, ellipsoid([0, 1.11, -0.028], [0.176, 0.188, 0.19]), 0.006), vents, 0.005),
  brim, 0.012,
)
/** 从通风口看进去是黑的 */
export const helmetPads = keep(inflate(shellShape, -0.0075), inflate(vents, 0.004), 0.002)
export const helmetTrim = keep(
  carve(inflate(shellShape, 0.0025), inflate(shellShape, -0.012), 0.003),
  keep((x, y, z) => brim(x, y, z), (x, y, z) => -(brim(x, y, z) + 0.017), 0.003), 0.004,
)
export const strap = mirror(join(0.004,
  cone([0.166, 1.15, 0.045], [0.142, 0.96, 0.03], 0.0042), cone([0.168, 1.13, -0.07], [0.142, 0.96, 0.03], 0.0042),
  cone([0.142, 0.96, 0.03], [0.05, 0.875, 0.05], 0.0042), cone([0.05, 0.875, 0.05], [0, 0.864, 0.056], 0.0042, 0.0055),
))
export const headBounds = { low: [-0.24, 0.84, -0.26] as P3, high: [0.24, 1.36, 0.22] as P3 }
