/** 身体和三季衣服。girth 是胖瘦(-1..1),tone 是线条(0..1);衣服跟着身体一起变。 */
import { ARM_REST, restPosition } from '../../src/app/dashboard/figure/rig'
import { above, below, carve, column, cone, ellipsoid, inflate, join, keep, mirror, mix, place, smooth, type P3, type Sdf } from './sdf'

export interface Build { girth: number; tone: number }

const shoulder = restPosition('armL').toArray() as P3
const HIP = restPosition('thighL').x
/** 胳膊按「竖直垂下」来捏,再抬到建模时张开的角度。y = 0 是肩膀,往下为负。 */
const onArm = (shape: Sdf): Sdf => mirror(place(shape, shoulder, [0, 0, ARM_REST]))
const lifted = (shape: Sdf, x = HIP): Sdf => mirror(place(shape, [x, 0, 0]))

// ── 皮肤 ──
const armShape = ({ girth: g, tone: k }: Build, extra = 0) => {
  const r = (base: number, grow: number, muscle = 0) => base + grow * g + muscle * k + extra
  return column([
    [-0.285, r(0.025, 0.002), r(0.028, 0.002)], [-0.25, r(0.0265, 0.003), r(0.0285, 0.003)], [-0.185, r(0.033, 0.005, 0.003), r(0.034, 0.005, 0.003)],
    [-0.135, r(0.032, 0.006), r(0.033, 0.006)], [-0.075, r(0.037, 0.008, 0.006), r(0.038, 0.008, 0.006)], [0, r(0.039, 0.008, 0.003), r(0.04, 0.008, 0.003)], [0.02, r(0.034, 0.006), r(0.035, 0.006)],
  ])
}
/** 松松握着的手:掌心朝身体,大拇指朝前。 */
const hand = (() => {
  const fingers = [0.0225, 0.0078, -0.0072, -0.0212].map((z, i) => {
    const [r, drop] = [i === 3 ? 0.0092 : 0.0106, i === 0 || i === 3 ? 0.003 : 0]
    return join(0.003,
      cone([0.007, -0.313, z], [0.003, -0.342 + drop, z], r), cone([0.003, -0.342 + drop, z], [-0.0165, -0.35 + drop, z], r, r * 0.97),
      cone([-0.0165, -0.35 + drop, z], [-0.0265, -0.334 + drop, z], r * 0.97, r * 0.86))
  })
  const thumb = join(0.004, cone([0, -0.288, 0.024], [-0.013, -0.312, 0.0375], 0.0125, 0.0112), cone([-0.013, -0.312, 0.0375], [-0.0255, -0.329, 0.031], 0.0112, 0.0092))
  return join(0.008, join(0.012, ellipsoid([0.001, -0.302, 0.001], [0.0195, 0.034, 0.0325]), cone([0, -0.262, 0], [0, -0.285, 0], 0.0265, 0.024)), join(0.0035, ...fingers), thumb)
})()
export const arms = (build: Build) => onArm(join(0.012, armShape(build), hand))
export const hands = onArm(keep(join(0.012, armShape({ girth: 0, tone: 0 }), hand), below(-0.235)))
export const gloves = onArm(keep(inflate(join(0.012, armShape({ girth: 0, tone: 0 }), hand), 0.003), below(-0.25)))

const legShape = ({ girth: g, tone: k }: Build, extra = 0) => {
  const r = (base: number, grow: number, muscle = 0) => base + grow * g + muscle * k + extra
  return column([
    [0.04, r(0.031, 0.002), r(0.034, 0.002)], [0.085, r(0.0315, 0.002), r(0.035, 0.002)], [0.165, r(0.042, 0.006, 0.009), r(0.047, 0.006, 0.01), -0.005 - 0.006 * k],
    [0.215, r(0.04, 0.007, 0.002), r(0.044, 0.006, 0.002), -0.001], [0.25, r(0.0405, 0.007), r(0.0445, 0.006), 0.003], [0.31, r(0.048, 0.01, 0.006), r(0.054, 0.01, 0.008), 0.004],
    [0.4, r(0.056, 0.012, 0.005), r(0.066, 0.014, 0.006)], [0.44, r(0.054, 0.012), r(0.062, 0.014)],
  ])
}
export const legs = (build: Build) => keep(lifted(legShape(build)), below(0.375), 0.004)

// ── 上衣 ──
export const torso = ({ girth: g, tone: k }: Build, extra = 0) => {
  const belly = Math.max(0, g)
  const e = extra
  return column([
    [0.36, 0.129 + 0.017 * g + e, 0.1 + 0.018 * g + e], [0.43, 0.124 + 0.021 * g + e, 0.095 + 0.022 * g + 0.006 * belly + e, 0.001 + 0.006 * belly],
    [0.53, 0.114 + 0.031 * g - 0.003 * k + e, 0.09 + 0.026 * g + 0.014 * belly + e, 0.003 + 0.013 * belly], [0.61, 0.119 + 0.026 * g + e, 0.092 + 0.02 * g + e, 0.004 + 0.004 * belly],
    [0.69, 0.131 + 0.017 * g + 0.007 * k + e, 0.095 + 0.012 * g + 0.004 * k + e, 0.002], [0.745, 0.13 + 0.012 * g + 0.007 * k + e, 0.086 + 0.008 * g + e, -0.004],
    [0.778, 0.112 + 0.009 * g + e, 0.075 + 0.005 * g + e, -0.008], [0.802, 0.083 + 0.004 * g + e, 0.067 + e, -0.012], [0.826, 0.07 + e, 0.064 + e, -0.014], [0.842, 0.068 + e, 0.062 + e, -0.014],
  ], 2.25)
}
export const torsoPlain = torso({ girth: 0, tone: 0 })
/** 衣服的褶子:腰上和袖子根部几道浅浅的起伏。 */
const folds = (shape: Sdf, strength = 1): Sdf => (x, y, z) => {
  const waist = smooth(y, 0.4, 0.45) * (1 - smooth(y, 0.5, 0.6))
  const pit = smooth(Math.abs(x), 0.06, 0.11) * smooth(y, 0.6, 0.66) * (1 - smooth(y, 0.7, 0.755))
  const wave = Math.sin(y * 105 + Math.abs(x) * 24 + z * 17 + Math.sin(z * 26 + x * 9) * 1.1)
  return shape(x, y, z) - strength * 0.0021 * wave * (waist + 0.9 * pit)
}
/** 领口:掏出脖子的洞,再沿着领圈那个斜面削平 */
const COLLAR: { at: P3; tilt: number } = { at: [0, 0.8165, -0.0135], tilt: 0.22 }
const neckHole = join(0.002,
  cone([0, 0.79, -0.0135], [0, 0.95, -0.0135], 0.0575),
  place((x, y, z) => Math.max(Math.hypot(x, z) - 0.092, -y), COLLAR.at, [COLLAR.tilt, 0, 0]),
)
const HEM = 0.405

interface TopStyle { sleeveTo: number; loose: number; hem?: number }
const topShape = (build: Build, { sleeveTo, loose, hem = HEM }: TopStyle) => {
  const { girth: g, tone: k } = build
  const short = sleeveTo > -0.15
  const r = (base: number, grow = 0.008, muscle = 0) => base + grow * g + muscle * k + loose
  const sleeve = short
    ? column([[-0.14, r(0.05), r(0.0525)], [sleeveTo, r(0.0485), r(0.051)], [-0.05, r(0.0465, 0.008, 0.004), r(0.0485, 0.008, 0.004)], [0, r(0.041), r(0.043)], [0.024, r(0.028), r(0.03)]])
    : column([
      [-0.29, r(0.0275, 0.003), r(0.03, 0.003)], [sleeveTo, r(0.0285, 0.003), r(0.031, 0.003)], [-0.235, r(0.0375, 0.004), r(0.0395, 0.004)], [-0.18, r(0.0385, 0.005), r(0.0395, 0.005)],
      [-0.135, r(0.0375, 0.006), r(0.0385, 0.006)], [-0.075, r(0.0425, 0.008, 0.004), r(0.044, 0.008, 0.004)], [0, r(0.041), r(0.043)], [0.024, r(0.028), r(0.03)],
    ])
  const wrinkled: Sdf = short ? sleeve : (x, y, z) => {
    const elbow = smooth(y, -0.2, -0.16) * (1 - smooth(y, -0.12, -0.08)) + 0.8 * smooth(y, -0.262, -0.25) * (1 - smooth(y, -0.23, -0.2))
    return sleeve(x, y, z) - 0.0017 * Math.sin(y * 210 + x * 40 + z * 30) * elbow
  }
  const cut = keep(wrinkled, above(sleeveTo), 0.005)
  const lining = short ? column([[-0.2, r(0.039), r(0.041)], [-0.066, r(0.036), r(0.038)]]) : null
  const sleeves = onArm(lining ? carve(cut, lining, 0.003) : cut)
  const trunk = keep(torso(build, loose), above(hem), 0.006)
  const hollow = keep(torso(build, loose - 0.0115), below(hem + 0.02), 0.003)
  return carve(carve(folds(join(0.034, trunk, sleeves)), hollow, 0.003), neckHole, 0.004)
}

const ring = (rise: number, radius: number, high: number, thick: number, grow = 0): Sdf => place((x, py, z) => {
  const flat = Math.hypot(x, z) - radius - py * grow
  const [qx, qy] = [Math.abs(flat) - thick + 0.0035, Math.abs(py) - high + 0.0035]
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(0, Math.max(qx, qy)) - 0.0035
}, [COLLAR.at[0], COLLAR.at[1] + rise, COLLAR.at[2]], [COLLAR.tilt, 0, 0])
const cuffs = (build: Build, at: number, extra: number) => onArm(keep(armShape(build, extra), keep(above(at - 0.012), below(at + 0.008), 0.003), 0.004))

const TEE: TopStyle = { sleeveTo: -0.088, loose: 0.001 }
const LONG: TopStyle = { sleeveTo: -0.252, loose: 0.001 }
const JACKET: TopStyle = { sleeveTo: -0.25, loose: 0.006, hem: 0.4 }
export const tee = (build: Build) => topShape(build, TEE)
export const teeCollar = ring(0, 0.0685, 0.0088, 0.0072, -0.3)
export const long = (build: Build) => topShape(build, LONG)
export const longTrim = (build: Build) => join(0.001, teeCollar, cuffs(build, -0.255, 0.0052))
const wholeJacket = (build: Build) => topShape(build, JACKET)
/** 冲锋衣肩膀是另一块颜色:沿这条线把同一件衣服切成两块。 */
const seam: Sdf = (x, y) => {
  const [dx, dy] = [Math.abs(x) - shoulder[0], y - shoulder[1]]
  // 到了袖子上就改成绕着胳膊一圈,不然缝会斜着劈过袖子
  const downArm = Math.sin(ARM_REST) * dx - Math.cos(ARM_REST) * dy
  return mix(0.698 - y, downArm - 0.036, smooth(Math.abs(x), 0.088, 0.128))
}
export const jacket = (build: Build) => keep(wholeJacket(build), (x, y, z) => -seam(x, y, z), 0.0035)
export const yoke = (build: Build) => keep(wholeJacket(build), seam, 0.0035)
export const jacketTrim = (build: Build): Sdf => {
  const shape = wholeJacket(build)
  const zip = keep(inflate(shape, 0.0036), (x, y, z) => Math.max(Math.abs(x) - 0.0042, -z, 0.405 - y, y - 0.8), 0.002)
  return join(0.003, ring(0.018, 0.0675, 0.0265, 0.0072, -0.05), zip, cuffs(build, -0.253, 0.0078))
}

// ── 身体本身(算身材变化用,不带衣服的边边角角)──
export const upperBulk = (build: Build) => join(0.034, torso(build), onArm(armShape(build)))
export const lowerBulk = (build: Build) => join(0.03, pelvisShape(build), lifted(legShape(build)))
const pelvisShape = ({ girth: g }: Build) => ellipsoid([0, 0.445, 0], [0.111 + 0.026 * g, 0.075, 0.088 + 0.023 * g])

// ── 下装 ──
const shortsShape = ({ girth: g, tone: k }: Build) => {
  const wide = 0.0605 + 0.01 * g + 0.004 * k
  const deep = 0.073 + 0.014 * g + 0.006 * k
  const leg = lifted(column([[0.24, wide + 0.003, deep + 0.004, 0.002], [0.3, wide + 0.002, deep + 0.003, 0.002], [0.36, wide - 0.001, deep], [0.4, wide - 0.009, deep - 0.005], [0.43, wide - 0.018, deep - 0.012]], 2.1), HIP + 0.003)
  const body = join(0.022, pelvisShape({ girth: g, tone: k }), leg)
  const crease: Sdf = (x, y, z) => body(x, y, z) - 0.0016 * Math.sin(y * 120 + Math.abs(x) * 50 - z * 28) * smooth(y, 0.33, 0.37) * (1 - smooth(y, 0.4, 0.43))
  const lining = lifted(column([[0.2, wide - 0.0095, deep - 0.0125, 0.002], [0.315, wide - 0.0105, deep - 0.0135, 0.002]], 2.1), HIP + 0.003)
  return carve(keep(crease, above(0.288), 0.006), lining, 0.003)
}
export const shorts = shortsShape
/** 只留表面薄薄一层。Reason: 不掏空的话,里头的点在人变瘦时会从另一边穿出来。 */
const skinOf = (shape: Sdf, out: number) => carve(inflate(shape, out), inflate(shape, -0.006), 0.001)
export const shortsStripe = (build: Build) => mirror(keep(skinOf(shortsShape(build), 0.0024), (x, y, z) => Math.max(Math.abs(z + 0.004) - 0.0095, 0.05 - x, 0.294 - y), 0.003))
export const tights = (build: Build) => join(0.02, keep(lifted(legShape(build, 0.0055)), above(0.1), 0.004), ellipsoid([0, 0.45, 0], [0.114 + 0.024 * build.girth, 0.07, 0.091 + 0.021 * build.girth]))
export const tightsStripe = (build: Build) => mirror(keep(skinOf(lifted(legShape(build, 0.0055)), 0.0024), (x, y, z) => Math.max(Math.abs(z + 0.002 + (y - 0.2) * 0.12) - 0.0058, HIP - x, 0.112 - y, y - 0.42), 0.003))
/** 宽松的长裤:盖到鞋面上,裤脚和膝盖有几道褶 */
export const pants = ({ girth: g, tone: k }: Build): Sdf => {
  const r = (base: number, grow: number) => base + grow * g + 0.003 * k
  const leg = lifted(column([
    [0.052, r(0.046, 0.003), r(0.053, 0.003), 0.002], [0.1, r(0.0455, 0.004), r(0.052, 0.004), 0.001], [0.2, r(0.0505, 0.006), r(0.057, 0.006), 0.001],
    [0.3, r(0.0565, 0.009), r(0.066, 0.01), 0.003], [0.37, r(0.0555, 0.013), r(0.069, 0.016), 0.001], [0.42, r(0.04, 0.013), r(0.054, 0.016)],
  ], 2.1), HIP + 0.002)
  const crease: Sdf = (x, y, z) => {
    const [cuff, knee] = [1 - smooth(y, 0.08, 0.13), smooth(y, 0.19, 0.22) * (1 - smooth(y, 0.27, 0.32))]
    return leg(x, y, z) - 0.0022 * Math.sin(y * 170 + z * 34 + Math.abs(x) * 30) * (cuff + 0.7 * knee)
  }
  const lining = lifted(column([[0.02, r(0.0345, 0.003), r(0.0415, 0.003), 0.002], [0.13, r(0.034, 0.003), r(0.0405, 0.003), 0.001]], 2.1), HIP + 0.002)
  return carve(join(0.02, keep(crease, above(0.056), 0.004), pelvisShape({ girth: g, tone: k })), lining, 0.003)
}
export const socks = lifted(keep(legShape({ girth: 0, tone: 0 }, 0.003), keep(above(0.05), below(0.122), 0.004), 0.005))

// ── 跑鞋 ──
const FOOT = restPosition('footL').x
const footprint = (x: number, z: number, grow = 0) => {
  const circle = (cx: number, cz: number, r: number) => Math.hypot(x - cx, z - cz) - r - grow
  const [heel, waist, ball, toe] = [circle(0, -0.026, 0.0345), circle(0.002, 0.02, 0.034), circle(0.003, 0.07, 0.0435), circle(0, 0.096, 0.0385)]
  return [waist, ball, toe].reduce((a, b) => { const h = Math.max(0.03 - Math.abs(a - b), 0) / 0.03; return Math.min(a, b) - h * h * 0.0075 }, heel)
}
/** 鞋头翘起来一点 */
const spring = (z: number) => 0.016 * smooth(z, 0.055, 0.15) ** 1.6
const slab = (bottom: number, top: number, grow: number, round: number): Sdf => (x, y, z) => {
  const py = y - spring(z)
  const [qx, qy] = [footprint(x, z, grow) + round, Math.abs(py - (bottom + top) / 2) - (top - bottom) / 2 + round]
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(0, Math.max(qx, qy)) - round
}
const upperShape = (extra = 0): Sdf => {
  const shell = join(0.03,
    ellipsoid([0, 0.05, -0.024], [0.0335 + extra, 0.05 + extra, 0.0365 + extra]), ellipsoid([0.001, 0.048, 0.022], [0.034 + extra, 0.043 + extra, 0.05 + extra]),
    ellipsoid([0.002, 0.036, 0.074], [0.041 + extra, 0.032 + extra, 0.055 + extra]))
  return (x, y, z) => shell(x, y - spring(z) * 0.8, z)
}
const ankle = cone([0, 0.082, -0.008], [0, 0.13, -0.014], 0.0365, 0.044)
const shoe = (shape: Sdf) => lifted(shape, FOOT)
export const outsole = shoe(slab(0, 0.0085, 0.001, 0.003))
export const midsole = shoe(slab(0.007, 0.0285, 0.0025, 0.0075))
export const uppers = shoe(carve(keep(upperShape(), above(0.02), 0.004), ankle, 0.007))
export const shoeStripes = shoe(keep(inflate(upperShape(), 0.0022), (x, y, z) => {
  const lean = z - 0.012 - (y - 0.045) * 0.75
  return Math.max(Math.min(Math.abs(lean + 0.008), Math.abs(lean - 0.0085)) - 0.0042, 0.026 - y, y - 0.066, 0.012 - Math.abs(x))
}, 0.002))
/** 鞋面在 (x, z) 这里有多高。 */
const topAt = (x: number, z: number) => {
  let y = 0.16
  for (let round = 0; round < 50; round++) y -= upperShape()(x, y, z) * 0.7
  return y
}
export const laces = shoe(join(0.002,
  ...[0.03, 0.0415, 0.053, 0.0645].map((z, i) => {
    const across = [-1, -0.5, 0, 0.5, 1].map(s => s * (0.0165 - i * 0.0006)).map((x): P3 => [x, topAt(x, z) + 0.0006, z])
    return join(0.001, ...across.slice(1).map((to, n) => cone(across[n], to, 0.0034)))
  }),
  place(ellipsoid([0, 0, 0], [0.0165, 0.02, 0.0062]), [0, topAt(0, 0.022) + 0.005, 0.0215], [-0.3, 0, 0]),
))
