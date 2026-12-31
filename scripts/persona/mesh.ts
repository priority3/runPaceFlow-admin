/** 把雕塑变成网格:取表面、贴紧、减面、算法线和遮挡。 */
import { MeshoptSimplifier } from 'meshoptimizer'

import type { P3, Sdf } from './sdf'

export interface Mesh { position: Float32Array; normal: Float32Array; index: Uint32Array }

const BLOCK = 6

/** 在格子里找出表面穿过的地方,每格放一个点(surface nets),再顺着坡度贴到真正的表面上。 */
function extract(shape: Sdf, low: P3, high: P3, cell: number) {
  const size = [0, 1, 2].map(i => Math.ceil((high[i] - low[i]) / cell / BLOCK) * BLOCK + 1)
  const [nx, ny, nz] = size
  const value = new Float32Array(nx * ny * nz)
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const skip = BLOCK * cell * 1.6
  // 先看一大块的中心,离表面远就整块跳过
  for (let bk = 0; bk < nz; bk += BLOCK) for (let bj = 0; bj < ny; bj += BLOCK) for (let bi = 0; bi < nx; bi += BLOCK) {
    const center = shape(low[0] + (bi + BLOCK / 2) * cell, low[1] + (bj + BLOCK / 2) * cell, low[2] + (bk + BLOCK / 2) * cell)
    const far = Math.abs(center) > skip
    for (let k = bk; k < Math.min(nz, bk + BLOCK); k++) for (let j = bj; j < Math.min(ny, bj + BLOCK); j++) for (let i = bi; i < Math.min(nx, bi + BLOCK); i++) {
      value[at(i, j, k)] = far ? center : shape(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell)
    }
  }
  const owner = new Int32Array(value.length).fill(-1)
  const position: number[] = []
  const corners = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const base = at(i, j, k)
    let inside = 0
    for (const c of corners) if (value[base + c] < 0) inside++
    if (inside === 0 || inside === 8) continue
    let [sx, sy, sz, n] = [0, 0, 0, 0]
    for (const [a, b] of edges) {
      const [va, vb] = [value[base + corners[a]], value[base + corners[b]]]
      if (va < 0 === vb < 0) continue
      const s = va / (va - vb)
      sx += (a & 1) + s * ((b & 1) - (a & 1))
      sy += ((a >> 1) & 1) + s * (((b >> 1) & 1) - ((a >> 1) & 1))
      sz += (a >> 2) + s * ((b >> 2) - (a >> 2))
      n++
    }
    owner[base] = position.length / 3
    position.push(low[0] + (i + sx / n) * cell, low[1] + (j + sy / n) * cell, low[2] + (k + sz / n) * cell)
  }
  const index: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    index.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]))
  }
  const [X, Y, Z] = [1, nx, nx * ny]
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    const base = at(i, j, k)
    const here = value[base] < 0
    if (here !== value[base + X] < 0) quad(owner[base - Y - Z], owner[base - Z], owner[base - Y], owner[base], !here)
    if (here !== value[base + Y] < 0) quad(owner[base - X - Z], owner[base - X], owner[base - Z], owner[base], !here)
    if (here !== value[base + Z] < 0) quad(owner[base - X - Y], owner[base - Y], owner[base - X], owner[base], !here)
  }
  const out = new Float32Array(position)
  for (let v = 0; v < out.length; v += 3) settle(shape, out, v, cell)
  return { position: out, index: new Uint32Array(index) }
}

export function slope(shape: Sdf, x: number, y: number, z: number, h: number): [number, number, number] {
  return [
    (shape(x + h, y, z) - shape(x - h, y, z)) / (2 * h),
    (shape(x, y + h, z) - shape(x, y - h, z)) / (2 * h),
    (shape(x, y, z + h) - shape(x, y, z - h)) / (2 * h),
  ]
}

function settle(shape: Sdf, points: Float32Array, v: number, cell: number) {
  for (let round = 0; round < 3; round++) {
    const [x, y, z] = [points[v], points[v + 1], points[v + 2]]
    const d = shape(x, y, z)
    const g = slope(shape, x, y, z, cell * 0.25)
    const long = Math.max(0.05, g[0] ** 2 + g[1] ** 2 + g[2] ** 2)
    // 一次最多挪半格,免得在尖角处乱跳
    const step = Math.max(-0.5 * cell, Math.min(0.5 * cell, d / Math.sqrt(long))) / Math.sqrt(long)
    points[v] -= g[0] * step
    points[v + 1] -= g[1] * step
    points[v + 2] -= g[2] * step
  }
}

function normalsOf(shape: Sdf, position: Float32Array, h: number) {
  const normal = new Float32Array(position.length)
  for (let v = 0; v < position.length; v += 3) {
    const g = slope(shape, position[v], position[v + 1], position[v + 2], h)
    const long = Math.hypot(...g) || 1
    for (let i = 0; i < 3; i++) normal[v + i] = g[i] / long
  }
  return normal
}

export interface CarveOptions { low: P3; high: P3; cell: number; triangles: number }

export function sculpt(shape: Sdf, { low, high, cell, triangles }: CarveOptions): Mesh {
  const raw = extract(shape, low, high, cell)
  const rawNormal = normalsOf(shape, raw.position, cell * 0.5)
  // 减面时把法线也算进误差,弯得厉害的地方多留
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    raw.index, raw.position, 3, rawNormal, 3, [0.35, 0.35, 0.35], null, Math.min(raw.index.length, triangles * 3), 0.02, [],
  )
  return compact(raw.position, rawNormal, index)
}

/** 丢掉没用到的点。 */
export function compact(position: Float32Array, normal: Float32Array, index: Uint32Array): Mesh {
  const to = new Int32Array(position.length / 3).fill(-1)
  const kept: number[] = []
  const next = index.map(v => {
    if (to[v] < 0) { to[v] = kept.length; kept.push(v) }
    return to[v]
  })
  const pick = (source: Float32Array) => new Float32Array(kept.flatMap(v => [source[v * 3], source[v * 3 + 1], source[v * 3 + 2]]))
  return { position: pick(position), normal: pick(normal), index: next }
}

/** 每个点被旁边的东西挡住多少光:1 = 完全敞开。脖子、刘海底下会自然变暗。 */
export function shade({ position, normal }: Mesh, scene: Sdf): Float32Array {
  const open = new Float32Array(position.length / 3)
  const reach = [0.006, 0.014, 0.028, 0.05, 0.08]
  for (let v = 0; v < open.length; v++) {
    const [x, y, z] = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]]
    const [nx, ny, nz] = [normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]]
    let blocked = 0
    let weight = 1
    for (const h of reach) {
      blocked += weight * Math.max(0, h - Math.max(0, scene(x + nx * h, y + ny * h, z + nz * h))) / h
      weight *= 0.75
    }
    open[v] = Math.max(0, 1 - blocked / 3.05)
  }
  return open
}

/** 每个点「往外」是哪边:看身体本身的坡度,不看衣服自己的法线(衣摆边缘的法线是朝下的,跟着走会撕开)。 */
export function outward({ position }: Mesh, bulk: Sdf): Float32Array {
  return normalsOf(bulk, position, 0.003)
}

/** 身材变了以后,每个点要往外挪多远,才能和身体保持原来的距离。 */
export function growth({ position }: Mesh, out: Float32Array, before: Sdf, after: Sdf, limit = 0.07): Float32Array {
  const result = new Float32Array(position.length / 3)
  for (let v = 0; v < result.length; v++) {
    const [x, y, z] = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]]
    const keep = before(x, y, z)
    let s = 0
    for (let round = 0; round < 14; round++) {
      const gap = keep - after(x + out[v * 3] * s, y + out[v * 3 + 1] * s, z + out[v * 3 + 2] * s)
      s = Math.max(-limit, Math.min(limit, s + gap * 0.8))
    }
    result[v] = s
  }
  return result
}
