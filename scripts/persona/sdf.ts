/**
 * 雕塑用的积木。每个形状是一个函数:给一个点,返回它离表面多远(里面为负)。
 * 几个形状可以像黏土一样捏到一起,接缝自然是圆的 —— 这是比拼曲面好看的关键。
 */
export type Sdf = (x: number, y: number, z: number) => number
export type P3 = readonly [number, number, number]

const { abs, hypot, max, min, sqrt, sin, cos } = Math

export const smooth = (x: number, from: number, to: number) => {
  const s = min(1, max(0, (x - from) / (to - from)))
  return s * s * (3 - 2 * s)
}
export const mix = (a: number, b: number, s: number) => a + (b - a) * s

export const ellipsoid = ([cx, cy, cz]: P3, [rx, ry, rz]: P3): Sdf => (x, y, z) => {
  const [px, py, pz] = [x - cx, y - cy, z - cz]
  const near = hypot(px / rx, py / ry, pz / rz)
  const slope = hypot(px / rx ** 2, py / ry ** 2, pz / rz ** 2)
  return slope < 1e-9 ? -min(rx, ry, rz) : near * (near - 1) / slope
}

/** 两端粗细不同的圆杆。 */
export function cone(a: P3, b: P3, ra: number, rb = ra): Sdf {
  const [ax, ay, az] = a
  const [dx, dy, dz] = [b[0] - ax, b[1] - ay, b[2] - az]
  const long = dx * dx + dy * dy + dz * dz
  return (x, y, z) => {
    const s = min(1, max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / long))
    return hypot(x - ax - dx * s, y - ay - dy * s, z - az - dz * s) - mix(ra, rb, s)
  }
}

/** 圆角方块。 */
export const box = ([cx, cy, cz]: P3, [hx, hy, hz]: P3, round: number): Sdf => (x, y, z) => {
  const [qx, qy, qz] = [abs(x - cx) - hx + round, abs(y - cy) - hy + round, abs(z - cz) - hz + round]
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(0, max(qx, qy, qz)) - round
}

/** 竖着的一段身体:keys 是 [高度, 左右半径, 前后半径, 往前偏多少],中间光滑过渡。 */
export function column(keys: ReadonlyArray<readonly [number, number, number, number?]>, square = 2): Sdf {
  const at = spline(keys.map(([y, rx, rz, forward = 0]) => [y, rx, rz, forward]))
  const [bottom, top] = [keys[0][0], keys[keys.length - 1][0]]
  return (x, y, z) => {
    const [rx, rz, forward] = at(min(top, max(bottom, y)))
    const near = (abs(x / rx) ** square + abs((z - forward) / rz) ** square) ** (1 / square)
    const side = (near - 1) * min(rx, rz)
    const end = max(bottom - y, y - top)
    return end > 0 ? hypot(max(side, 0), end) : max(side, end)
  }
}

/** 过一串点的光滑曲线(Catmull-Rom):[位置, 值…] → 任意位置的值。 */
export function spline(keys: number[][]): (x: number) => number[] {
  return x => {
    let i = 0
    while (i < keys.length - 2 && x > keys[i + 1][0]) i++
    const [p1, p2] = [keys[i], keys[i + 1]]
    const [p0, p3] = [keys[i - 1] ?? p1, keys[i + 2] ?? p2]
    const s = min(1, max(0, (x - p1[0]) / (p2[0] - p1[0])))
    const out = new Array<number>(p1.length - 1)
    for (let k = 1; k < p1.length; k++) {
      const [a, b, c, d] = [p0[k], p1[k], p2[k], p3[k]]
      out[k - 1] = b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)))
    }
    return out
  }
}

/** 捏在一起:k 是接缝的圆滑程度。 */
export const join = (k: number, ...parts: Sdf[]): Sdf => (x, y, z) => {
  let d = parts[0](x, y, z)
  for (let i = 1; i < parts.length; i++) d = soften(d, parts[i](x, y, z), k)
  return d
}
export const soften = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}
/** 从 a 里挖掉 b。 */
export const carve = (a: Sdf, b: Sdf, k = 0.004): Sdf => (x, y, z) => -soften(-a(x, y, z), b(x, y, z), k)
/** 只留 a 和 b 都有的部分。 */
export const keep = (a: Sdf, b: Sdf, k = 0.004): Sdf => (x, y, z) => -soften(-a(x, y, z), -b(x, y, z), k)
export const inflate = (a: Sdf, by: number): Sdf => (x, y, z) => a(x, y, z) - by
/** 左右对称。 */
export const mirror = (a: Sdf): Sdf => (x, y, z) => a(abs(x), y, z)
export const above = (height: number): Sdf => (_x, y) => height - y
export const below = (height: number): Sdf => (_x, y) => y - height

/** 把形状搬到 origin、先绕 x 再绕 y 再绕 z 转(弧度)。 */
export function place(a: Sdf, [ox, oy, oz]: P3, [rx, ry, rz]: P3 = [0, 0, 0]): Sdf {
  const m = rotation(rx, ry, rz)
  return (x, y, z) => {
    const [px, py, pz] = [x - ox, y - oy, z - oz]
    // 旋转矩阵的逆就是转置
    return a(m[0] * px + m[3] * py + m[6] * pz, m[1] * px + m[4] * py + m[7] * pz, m[2] * px + m[5] * py + m[8] * pz)
  }
}
/** Rz · Ry · Rx,按行存。 */
export function rotation(rx: number, ry: number, rz: number): number[] {
  const [cx, sx, cy, sy, cz, sz] = [cos(rx), sin(rx), cos(ry), sin(ry), cos(rz), sin(rz)]
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ]
}

/** 离得远就不细算。Reason: 头发有几十绺,每个点都挨个算一遍太慢。 */
export const within = (a: Sdf, [cx, cy, cz]: P3, radius: number): Sdf => (x, y, z) => {
  const away = hypot(x - cx, y - cy, z - cz) - radius
  return away > 0.03 ? away : a(x, y, z)
}

export interface RibbonNode { at: P3; out: P3; width: number; thick: number }
/** 一绺:沿着一串点走的扁条,out 是朝外的方向,宽和厚各点不同。 */
export function ribbon(nodes: RibbonNode[]): Sdf {
  const middle = nodes[nodes.length >> 1].at
  const reach = max(...nodes.map(({ at, width }) => hypot(at[0] - middle[0], at[1] - middle[1], at[2] - middle[2]) + width))
  const inner: Sdf = (x, y, z) => {
    let best = Infinity
    for (let i = 0; i + 1 < nodes.length; i++) {
      const [a, b] = [nodes[i], nodes[i + 1]]
      const [dx, dy, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]]
      const long = sqrt(dx * dx + dy * dy + dz * dz)
      const s = min(1, max(0, ((x - a.at[0]) * dx + (y - a.at[1]) * dy + (z - a.at[2]) * dz) / (long * long)))
      const [px, py, pz] = [x - a.at[0] - dx * s, y - a.at[1] - dy * s, z - a.at[2] - dz * s]
      const [ox, oy, oz] = [mix(a.out[0], b.out[0], s), mix(a.out[1], b.out[1], s), mix(a.out[2], b.out[2], s)]
      const high = px * ox + py * oy + pz * oz
      const rest = sqrt(max(0, px * px + py * py + pz * pz - high * high))
      const [w, h] = [mix(a.width, b.width, s), mix(a.thick, b.thick, s)]
      best = min(best, (hypot(rest / w, high / h) - 1) * min(w, h))
    }
    return best
  }
  return within(inner, middle, reach)
}
