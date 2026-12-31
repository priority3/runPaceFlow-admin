/**
 * 生成数字分身的人物模型。
 * 用法:bun run scripts/build-figure.ts public/persona/figure.<序号>.bin [只重做的零件,逗号隔开]
 *
 * 形状都写在 scripts/persona/ 里,改了就重跑一遍,输出放进 public/persona/ 并换个文件名
 * (同时改 figure/model.ts 里的 MODEL_FILE)。每个零件单独一个线程算,全部约十几秒。
 *
 * meshoptimizer 随 @types/three 安装,只有这个脚本用,所以没有单独列依赖。
 */
import { spawn } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import { join as pathJoin } from 'node:path'
import { deserialize, serialize } from 'node:v8'

import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

import { FACE_PATCH } from '../src/app/dashboard/figure/decals'
import { GROWTH_STEP, POSITION_STEP, STRIDES, type ModelHeader, type PartEntry } from '../src/app/dashboard/figure/model'
import { boneIndex } from '../src/app/dashboard/figure/rig'
import { face, faceOf, frontOf } from './persona/head'
import { growth, outward, sculpt, shade, slope, type Mesh } from './persona/mesh'
import { bareHead, PARTS, sceneFor } from './persona/parts'

interface Built extends PartEntry { position: Int16Array; normal: Int8Array; growth: Int16Array; skin: Uint8Array; indices: Uint32Array }

const PATCH = 'patch'
const CACHE = pathJoin(tmpdir(), 'figure-parts')

/** 贴五官的那块面:从正前方往脸上投影切下来,比皮肤高出一丁点。 */
function facePatch(): Mesh {
  const [cols, rows] = [44, 44]
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const x = (c / cols * 2 - 1) * FACE_PATCH.half
    const y = FACE_PATCH.top + (FACE_PATCH.bottom - FACE_PATCH.top) * r / rows
    const z = frontOf(face, x, y)
    const g = slope(face, x, y, z, 0.001)
    const n = g.map(v => v / Math.hypot(...g))
    position.push(x + n[0] * 0.0012, y + n[1] * 0.0012, z + n[2] * 0.0012)
    normal.push(...n)
    const i = r * (cols + 1) + c
    if (r < rows && c < cols) index.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2)
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) }
}

/** 精度收到够用就好:数字种类少了,压缩才压得动。 */
const coarse = (value: number, steps: number) => Math.round(value * steps) / steps

function build(name: string): Built {
  const part = PARTS.find(each => each.name === name)
  const mesh = part ? sculpt(part.shape({ girth: 0, tone: 0 }), part) : facePatch()
  const [order, count] = MeshoptEncoder.reorderMesh(mesh.index, true, true)
  const to = (v: number) => order[v]
  const open = shade(mesh, sceneFor(part?.scene ?? 'fringe'))
  const bare = !part || name === 'face' || name === 'neck' ? shade(mesh, bareHead) : null
  const bulk = part ? part.bulk : ({ girth }: { girth: number }) => faceOf(girth)
  const before = bulk?.({ girth: 0, tone: 0 })
  const out = before && outward(mesh, before)
  const grown = bulk && before && out && [{ girth: 1, tone: 0 }, { girth: -1, tone: 0 }, { girth: 0, tone: 1 }].map(b => growth(mesh, out, before, bulk(b)))

  const built: Built = {
    name, slot: part?.slot ?? 'face', wear: part?.wear, vertex: [0, count], index: [0, mesh.index.length],
    position: new Int16Array(count * 4), normal: new Int8Array(count * 8), growth: new Int16Array(count * 4), skin: new Uint8Array(count * 8), indices: mesh.index,
  }
  for (let v = 0; v < count; v++) {
    const at = to(v) * 4
    const p = [0, 1, 2].map(i => mesh.position[v * 3 + i])
    built.position.set([...p.map(x => Math.round(x / POSITION_STEP)), coarse(open[v], 64) * 32767 | 0], at)
    built.normal.set([0, 1, 2].map(i => coarse(mesh.normal[v * 3 + i], 63) * 126), at * 2)
    if (bare) built.normal[at * 2 + 3] = coarse(bare[v], 63) * 126
    if (out) built.normal.set([0, 1, 2].map(i => coarse(out[v * 3 + i], 31) * 124), at * 2 + 4)
    if (grown) built.growth.set(grown.map(list => Math.round(list[v] / GROWTH_STEP)), at)
    const weights = (part ? part.weights(p[0], p[1], p[2]) : [[boneIndex('head'), 1] as [number, number]]).sort((a, b) => b[1] - a[1]).slice(0, 4)
    const total = weights.reduce((sum, [, w]) => sum + w, 0)
    const shares = weights.map(([, w]) => Math.round(w / total * 255))
    // 四舍五入后凑回 255,不然人会缩一点点
    shares[0] += 255 - shares.reduce((a, b) => a + b, 0)
    weights.forEach(([bone], i) => { built.skin[to(v) * 8 + i] = bone; built.skin[to(v) * 8 + 4 + i] = shares[i] })
  }
  return built
}

function pack(parts: Built[]): Uint8Array {
  let [vertices, indices] = [0, 0]
  const entries = parts.map(({ name, slot, wear, position, indices: list }): PartEntry => {
    const entry: PartEntry = { name, slot, wear, vertex: [vertices, position.length / 4], index: [indices, list.length] }
    vertices += position.length / 4
    indices += list.length
    return entry
  })
  const merge = (pick: (part: Built) => ArrayBufferView) => new Uint8Array(Buffer.concat(parts.map(part => { const view = pick(part); return Buffer.from(view.buffer, view.byteOffset, view.byteLength) })))
  const streams = [
    ...[merge(p => p.position), merge(p => p.normal), merge(p => p.growth), merge(p => p.skin)].map((bytes, i) => MeshoptEncoder.encodeVertexBuffer(bytes, vertices, STRIDES[i])),
    MeshoptEncoder.encodeIndexBuffer(merge(p => p.indices), indices, 4),
  ]
  let offset = 0
  const header: ModelHeader = { parts: entries, vertices, indices, streams: streams.map(({ length }) => { offset += length; return [offset - length, length] }) }
  const json = Buffer.from(JSON.stringify(header))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(json.length)
  console.log(`${vertices} 个点,${indices / 3} 个三角面;`, streams.map(({ length }) => `${Math.round(length / 1024)}KB`).join(' + '))
  return new Uint8Array(Buffer.concat([size, json, ...streams]))
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])

const [, , target, second] = process.argv
if (target === '--part') {
  // 子进程:只算一个零件,存到临时目录
  await writeFile(pathJoin(CACHE, second), serialize(build(second)))
} else {
  if (!target) throw new Error('要写输出文件名')
  const names = [PATCH, ...PARTS.map(({ name }) => name)]
  const redo = second ? second.split(',') : names
  if (!second) await rm(CACHE, { recursive: true, force: true })
  await mkdir(CACHE, { recursive: true })
  const queue = [...redo]
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const child = spawn(process.execPath, ['run', process.argv[1], '--part', name], { stdio: 'inherit' })
      const code = await new Promise(done => child.on('exit', done))
      if (code !== 0) throw new Error(`${name} 没做成`)
    }
  }))
  const parts = await Promise.all(names.map(async name => deserialize(await readFile(pathJoin(CACHE, name))) as Built))
  await writeFile(target, pack(parts))
}
