/** 头:脸、耳朵、眼镜、骑行头盔。脸上的眼睛嘴巴是网页里画上去的,这里只管起伏;头发在 hair.ts。 */
import { brimAt } from '../../src/app/dashboard/figure/wardrobe'
import { carve, cone, ellipsoid, inflate, join, keep, mirror, mix, place, smooth, within, type P3, type Sdf } from './sdf'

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
const sockets = mirror(ellipsoid([0.068, 1.058, 0.181], [0.043, 0.023, 0.034]))
const brows = mirror(ellipsoid([0.064, 1.1, 0.112], [0.048, 0.018, 0.022]))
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
const brim: Sdf = (_x, y, z) => (brimAt(z) - y) * 0.95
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
