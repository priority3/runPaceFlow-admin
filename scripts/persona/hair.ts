/** 几款头发,都是一绺一绺叠出来的。戴头盔时由网页那边把盔壳外面的切掉(figure/wardrobe.ts)。 */
import { ellipsoid, join, mirror, mix, ribbon, smooth, soften, within, type P3, type Sdf } from './sdf'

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

interface Lock {
  from: Spot
  to: Spot
  width: number
  thick: number
  lift: number
  sway?: number
  flick?: number
  /** 发梢有多齐:0 是尖的,1 差不多平着剪 */
  blunt?: number
}
const turned = (angle: number) => angle - Math.round(angle / (Math.PI * 2)) * Math.PI * 2
/** 一片叶子:根部窄、中间宽、发梢尖;sway 让它带点弧度,flick 让发梢翘起来(负的是往里扣)。 */
const lockAt = ({ from, to, width, thick, lift, sway = 0, flick = 0, blunt = 0 }: Lock) => {
  const swing = turned(to[0] - from[0])
  return (high: number, azimuth: number, polar: number, round: number) => {
    const raw = (polar - from[1]) / (to[1] - from[1])
    const t = Math.min(1, Math.max(0, raw))
    const side = turned(azimuth - from[0] - swing * smooth(t, -0.2, 0.75) - sway * Math.sin(t * Math.PI)) * round * ACROSS
    const wide = Math.max(0.0015, width * mix(0.5, 1, smooth(t, 0, 0.5)) * Math.sqrt(Math.max(0, 1 - smooth(t, mix(0.52, 0.86, blunt), mix(1.02, 1.08, blunt)) ** 1.15)))
    const deep = thick * mix(0.85, 1, Math.sin(t * Math.PI)) * mix(1, 0.62, smooth(t, 0.75, 1))
    const rise = high - lift - flick * smooth(t, 0.6, 1)
    const d = (Math.hypot(side / wide, rise / deep) - 1) * Math.min(wide, deep)
    const past = Math.abs(raw - t) * Math.abs(to[1] - from[1]) * ACROSS
    return past > 0 ? Math.hypot(Math.max(0, d), past) : d
  }
}
const locks = (k: number, list: Lock[], hanging = false): Sdf => {
  const all = list.map(lockAt)
  return (x, y, z) => {
    const p: P3 = [(x - SCALP_CENTER[0]) / SCALP[0], (y - SCALP_CENTER[1]) / SCALP[1], (z - SCALP_CENTER[2]) / SCALP[2]]
    let [far, azimuth, polar, round] = [Math.hypot(...p) || 1e-6, 0, 0, 1]
    if (hanging) {
      // 长头发:过了头最宽的地方就笔直垂下来,不再跟着头往里收
      azimuth = Math.atan2(p[0], p[2])
      if (p[1] < 0) { far = Math.hypot(p[0], p[2]) || 1e-6; polar = Math.PI / 2 - p[1] }
      else { polar = Math.acos(Math.min(1, p[1] / far)); round = Math.sin(polar) }
    } else {
      [azimuth, polar] = spotOf([p[0] / far, p[1] / far, p[2] / far])
      round = Math.sin(polar)
    }
    const high = (far - 1) * ACROSS
    let d = Infinity
    for (const each of all) d = d === Infinity ? each(high, azimuth, polar, round) : soften(d, each(high, azimuth, polar, round), k)
    return d
  }
}

/** 贴着头皮的一层。edge 是各个方向盖到多低(离头顶的角度),bump 让表面起伏。 */
const scalpCap = (high: number, edge: (azimuth: number) => number, bump: (x: number, y: number, z: number) => number = () => 0): Sdf => {
  const outer = ellipsoid(SCALP_CENTER, [SCALP[0] + high, SCALP[1] + high, SCALP[2] + high])
  const inner = ellipsoid(SCALP_CENTER, [SCALP[0] - 0.02, SCALP[1] - 0.02, SCALP[2] - 0.02])
  return (x, y, z) => {
    const [px, py, pz] = [(x - SCALP_CENTER[0]) / SCALP[0], (y - SCALP_CENTER[1]) / SCALP[1], (z - SCALP_CENTER[2]) / SCALP[2]]
    const polar = Math.acos(Math.min(1, Math.max(-1, py / (Math.hypot(px, py, pz) || 1))))
    return -soften(-Math.max(outer(x, y, z) - bump(x, y, z), -inner(x, y, z)), -(polar - edge(Math.atan2(px, pz))) * 0.15, 0.004)
  }
}
/** 发际线:额头露出来,耳朵上面收住,后面盖到脖子根。 */
const hairline = (azimuth: number) => {
  const back = (1 - Math.cos(azimuth)) / 2
  return mix(1.12, 1.6, smooth(back, 0.08, 0.36)) + 0.98 * smooth(back, 0.5, 0.86)
}
const cap = scalpCap(0.007, hairline)
const sideburns = mirror(ribbon([
  { at: [0.147, 1.09, 0.03], out: [0.96, 0, 0.28], width: 0.03, thick: 0.012 },
  { at: [0.147, 1.05, 0.038], out: [0.96, 0, 0.28], width: 0.017, thick: 0.009 },
  { at: [0.143, 1.015, 0.042], out: [0.96, 0, 0.28], width: 0.006, thick: 0.005 },
]))
const root = (azimuth: number, polar = 0.2): Spot => [azimuth, polar]

// ── 厚刘海 ──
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
const TOP_FRONT: Lock[] = [
  { from: root(-0.75, 0.06), to: facing(-0.124, 1.213), width: 0.036, thick: 0.019, lift: 0.019, sway: -0.12 },
  { from: root(-0.3, 0.06), to: facing(-0.05, 1.218), width: 0.031, thick: 0.019, lift: 0.022, sway: -0.15 },
  { from: root(0.15, 0.06), to: facing(0.02, 1.214), width: 0.034, thick: 0.02, lift: 0.021, sway: 0.12 },
  { from: root(0.45, 0.06), to: facing(0.052, 1.207), width: 0.033, thick: 0.02, lift: 0.025, sway: 0.16 },
  { from: root(0.85, 0.06), to: facing(0.137, 1.212), width: 0.04, thick: 0.02, lift: 0.022, sway: 0.12, flick: 0.005 },
]
const TOP_REST: Lock[] = [
  { from: root(-1.3, 0.06), to: downTo(-1.5, 1.2), width: 0.042, thick: 0.02, lift: 0.018, sway: -0.1 },
  { from: root(1.5, 0.06), to: downTo(1.62, 1.19), width: 0.044, thick: 0.02, lift: 0.019, sway: 0.1 },
  { from: root(2.15, 0.06), to: downTo(2.3, 1.15), width: 0.046, thick: 0.02, lift: 0.018, sway: 0.1 },
  { from: root(2.85, 0.06), to: downTo(3.0, 1.13), width: 0.046, thick: 0.02, lift: 0.02, sway: 0.1 },
  { from: root(-2.65, 0.06), to: downTo(-2.6, 1.14), width: 0.046, thick: 0.02, lift: 0.018, sway: 0.1 },
  { from: root(-1.95, 0.06), to: downTo(-2.0, 1.17), width: 0.046, thick: 0.02, lift: 0.02, sway: -0.08 },
]
export const fringe = join(0.004, join(0.003, join(0.012, cap, sideburns), locks(0.003, [...FRINGE, ...SIDES, ...BACK])), locks(0.003, [...TOP_FRONT, ...TOP_REST]))

// ── 寸头 ──
/** 前面齐、两鬓方方正正地折下来 */
const squareLine = (azimuth: number) => {
  const side = Math.abs(azimuth)
  return mix(1.02, 1.42, smooth(side, 0.5, 0.94)) + 0.16 * smooth(side, 1.05, 1.4) + 0.72 * smooth(side, 1.75, 2.5)
}
/** 头顶留得比两边长,表面有细细的颗粒 */
const crew = (x: number, y: number, z: number) =>
  0.013 * smooth(y, 1.16, 1.235) + 0.0009 * Math.sin(x * 420 + 2 * Math.sin(z * 170)) * Math.sin(z * 390 + 2 * Math.sin(y * 150)) * Math.sin(y * 400 + 2 * Math.sin(x * 160))
export const buzz = join(0.008, scalpCap(0.0045, squareLine, crew), mirror(ribbon([
  { at: [0.1465, 1.09, 0.028], out: [0.96, 0, 0.28], width: 0.026, thick: 0.008 },
  { at: [0.1465, 1.055, 0.034], out: [0.96, 0, 0.28], width: 0.019, thick: 0.007 },
  { at: [0.1445, 1.03, 0.036], out: [0.96, 0, 0.28], width: 0.013, thick: 0.005 },
])))

// ── 偏分 ──
// 分缝在他左边眉毛上方,两边的刘海各自往外弯,额头露出一个倒三角
const PART = 0.05
const PARTED: Lock[] = [
  { from: facing(PART - 0.012, 1.238), to: facing(-0.05, 1.163), width: 0.03, thick: 0.021, lift: 0.012, sway: 0.2 },
  { from: facing(PART - 0.018, 1.246), to: facing(-0.098, 1.137), width: 0.04, thick: 0.024, lift: 0.013, sway: 0.26 },
  { from: facing(PART - 0.026, 1.252), to: facing(-0.136, 1.103), width: 0.044, thick: 0.025, lift: 0.01, sway: 0.26 },
  { from: root(-0.6, 0.12), to: facing(-0.151, 1.075), width: 0.044, thick: 0.023, lift: 0.006, sway: 0.1 },
  { from: facing(PART + 0.01, 1.236), to: facing(0.128, 1.145), width: 0.03, thick: 0.021, lift: 0.01, sway: -0.16 },
  { from: facing(PART + 0.014, 1.243), to: facing(0.149, 1.1), width: 0.038, thick: 0.022, lift: 0.007, sway: -0.16 },
]
const SWEPT: Lock[] = [
  { from: root(-0.2, 0.04), to: facing(-0.118, 1.196), width: 0.042, thick: 0.02, lift: 0.021, sway: 0.16 },
  { from: root(0.95, 0.04), to: facing(0.14, 1.186), width: 0.042, thick: 0.02, lift: 0.018, sway: -0.08 },
]
/** 分缝那里发际线往上缺一块,额头才露得出来 */
const partedCap = scalpCap(0.007, azimuth => hairline(azimuth) - 0.2 * Math.exp(-(((azimuth - 0.12) / 0.42) ** 2)))
export const parted = join(0.004, join(0.012, partedCap, sideburns), locks(0.003, [...PARTED, ...SIDES, ...BACK]), locks(0.003, [...SWEPT, ...TOP_REST]))

// ── 中长发 ──
/** 坐标换成「笔直垂下来」那一套:方位 0 是正前方,数字越大越低 */
const level = (y: number) => Math.PI / 2 - (y - SCALP_CENTER[1]) / SCALP[1]
const longLine = (azimuth: number) => {
  const side = Math.abs(azimuth)
  return mix(1.06, 2.2, smooth(side, 0.7, 1.2))
}
const CURTAIN: Lock[] = [
  { from: [-0.35, 0.22], to: [-0.72, 1.62], width: 0.036, thick: 0.02, lift: 0.01, sway: 0.16, flick: 0.004 },
  { from: [-0.14, 0.22], to: [-0.42, 1.36], width: 0.034, thick: 0.02, lift: 0.012, sway: 0.14 },
  { from: [0.14, 0.22], to: [0.4, 1.34], width: 0.034, thick: 0.02, lift: 0.011, sway: -0.14 },
  { from: [0.35, 0.22], to: [0.7, 1.6], width: 0.036, thick: 0.02, lift: 0.01, sway: -0.16, flick: 0.004 },
]
const DRAPE: Lock[] = [-3.05, -2.65, -2.25, -1.85, -1.5, -1.16, 1.16, 1.5, 1.85, 2.25, 2.65, 3.05].map((azimuth, i) => {
  const front = Math.abs(azimuth) < 1.3
  return {
    from: [azimuth * 0.94, 0.2], to: [azimuth, level(front ? 0.93 : 0.902 + 0.01 * (i % 2))],
    width: front ? 0.04 : 0.05, thick: 0.022, lift: 0.006 + (i % 2) * 0.005, flick: front ? 0.004 : -0.012, sway: 0.03, blunt: 0.75,
  }
})
const CROWN: Lock[] = [-2.7, -2.0, -1.35, -0.75, 0.75, 1.35, 2.0, 2.7].map((azimuth, i) => ({
  from: [azimuth * 0.9, 0.05], to: [azimuth, Math.abs(azimuth) < 0.8 ? 0.92 : 1.36], width: 0.044, thick: 0.018, lift: 0.018 + (i % 2) * 0.004, sway: 0.08,
}))
export const long = join(0.004, join(0.004, scalpCap(0.007, longLine), locks(0.004, [...CURTAIN, ...DRAPE], true)), locks(0.003, CROWN, true))

// ── 卷发 ──
const CURLS = 118
const curlSpots = Array.from({ length: CURLS }, (_, i): P3 => {
  const y = 1 - (i + 0.5) / CURLS * 2
  const [round, turn] = [Math.sqrt(1 - y * y), i * 2.399963 + 0.35 * Math.sin(i * 5.1)]
  return [Math.sin(turn) * round, y, Math.cos(turn) * round]
}).filter(p => Math.acos(p[1]) < hairline(Math.atan2(p[0], p[2])) + 0.02)
/** 一团一团的小卷:大小高低都不太一样,每团上面绕一道螺旋的沟 */
const curls = join(0.006, ...curlSpots.map((out, i) => {
  const size = 0.034 + 0.005 * Math.sin(i * 7.3)
  const lift = 0.014 * smooth(out[1], 0, 0.8) + 0.005 * Math.sin(i * 4.1)
  const at = [0, 1, 2].map(k => SCALP_CENTER[k] + out[k] * (SCALP[k] + lift)) as unknown as P3
  const side = unit(cross(out, Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
  const up = cross(out, side)
  const ball: Sdf = (x, y, z) => {
    const from: P3 = [x - at[0], y - at[1], z - at[2]]
    const [a, b] = [dot(from, side), dot(from, up)]
    const groove = Math.cos(Math.atan2(b, a) * (i % 2 ? 1 : -1) + Math.hypot(a, b) * 300 + i)
    return Math.hypot(...from) - size + 0.0026 * groove * smooth(Math.hypot(a, b), 0, 0.012)
  }
  return within(ball, at, size)
}))
export const curly = join(0.006, cap, sideburns, curls)
