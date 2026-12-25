/**
 * 压缩数字分身用的 VRM 模型(VRM 0.x)。
 * 用法:bun run scripts/compress-avatar.ts <原始.vrm> <输出.vrm>
 *
 * 换模型时跑一次,输出放进 public/persona/ 并换个文件名(该目录是 immutable 长缓存,
 * 同名替换的话,看过旧模型的浏览器永远拿不到新的)。
 *
 * 做三件事:贴图转 WebP 并缩到够用的尺寸;删掉没有表情用到的变形和封面图;
 * 几何数据用 EXT_meshopt_compression 压缩(加载侧要给 GLTFLoader 设 MeshoptDecoder)。
 *
 * 不用 gltf-transform:它不认识 VRM 0.x 扩展,写回时会丢掉骨骼映射和表情。
 * sharp 随 next 安装、meshoptimizer 随 @types/three 安装,只有这个脚本用,所以没有单独列依赖。
 */
import { readFile, writeFile } from 'node:fs/promises'

import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

interface Accessor { bufferView?: number; componentType: number; type: string; count: number }
interface BufferView { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, unknown> }
interface Primitive { attributes: Record<string, number>; indices?: number; targets?: Array<Record<string, number>>; extras?: { targetNames?: string[] } }
interface Mesh { primitives: Primitive[]; weights?: number[]; extras?: { targetNames?: string[] } }
interface Texture { source?: number; extensions?: Record<string, { source: number }> }
interface MToon { textureProperties: Record<string, number> }
interface Gltf {
  accessors: Accessor[]
  bufferViews: BufferView[]
  buffers: Array<{ byteLength: number; extensions?: Record<string, unknown> }>
  images: Array<{ name?: string; mimeType: string; bufferView: number }>
  textures: Texture[]
  meshes: Mesh[]
  extensionsUsed: string[]
  extensionsRequired?: string[]
  extensions: {
    VRM: {
      meta: { texture?: number }
      materialProperties: MToon[]
      blendShapeMaster: { blendShapeGroups: Array<{ binds: Array<{ mesh: number; index: number }> }> }
    }
  }
}

const GLB_MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942
const FLOAT = 5126
const COMPONENT_BYTES: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }
const TYPE_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
/** 浮点保留的尾数位数。15 位相当于 1.7 米的人误差不到 0.1 毫米。 */
const POSITION_BITS = 15
const OTHER_BITS = 12
/** 颜色贴图保留原尺寸;法线、高光这类辅助贴图在面板的显示大小下 1024 足够。 */
const HELPER_MAX_SIZE = 1024

function readGlb(file: Buffer): { json: Gltf; bin: Buffer } {
  if (file.readUInt32LE(0) !== GLB_MAGIC) throw new Error('不是 GLB/VRM 文件')
  const jsonLength = file.readUInt32LE(12)
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8')) as Gltf
  const binStart = 20 + jsonLength + 8
  return { json, bin: file.subarray(binStart, binStart + file.readUInt32LE(20 + jsonLength)) }
}

function writeGlb(json: Gltf, bin: Buffer): Buffer {
  const pad = (data: Buffer, fill: number) => Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, fill)])
  const jsonBytes = pad(Buffer.from(JSON.stringify(json)), 0x20)
  const binBytes = pad(bin, 0)
  const head = Buffer.alloc(20)
  head.writeUInt32LE(GLB_MAGIC, 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + jsonBytes.length + binBytes.length, 8)
  head.writeUInt32LE(jsonBytes.length, 12)
  head.writeUInt32LE(JSON_CHUNK, 16)
  const binHead = Buffer.alloc(8)
  binHead.writeUInt32LE(binBytes.length, 0)
  binHead.writeUInt32LE(BIN_CHUNK, 4)
  return Buffer.concat([head, jsonBytes, binHead, binBytes])
}

/** 只留有表情绑定的变形,并把绑定里的序号改成新的位置。返回删掉的个数。 */
function dropUnusedMorphs(json: Gltf): number {
  const binds = json.extensions.VRM.blendShapeMaster.blendShapeGroups.flatMap(group => group.binds)
  let dropped = 0
  json.meshes.forEach((mesh, meshIndex) => {
    const total = mesh.primitives[0].targets?.length ?? 0
    if (!total) return
    const own = binds.filter(bind => bind.mesh === meshIndex)
    const kept = [...new Set(own.map(bind => bind.index))].sort((a, b) => a - b)
    const pick = <T>(list: T[] | undefined) => list && kept.map(i => list[i])
    for (const primitive of mesh.primitives) {
      primitive.targets = pick(primitive.targets)
      if (primitive.extras?.targetNames) primitive.extras.targetNames = pick(primitive.extras.targetNames)
    }
    if (mesh.weights) mesh.weights = pick(mesh.weights)
    if (mesh.extras?.targetNames) mesh.extras.targetNames = pick(mesh.extras.targetNames)
    for (const bind of own) bind.index = kept.indexOf(bind.index)
    dropped += total - kept.length
  })
  return dropped
}

/**
 * 贴图 → WebP。
 *
 * Reason: 编码器会把全透明像素的颜色抹成黑色,而显卡在边缘取样时会把它混进来,
 * 衣服和皮肤边上就出现一圈黑边。先把透明度 0 改成 1(肉眼看不出),颜色就会被保留。
 */
async function compressImage(png: Buffer, isColor: boolean): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) data[i] = 1
  const image = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
  if (!isColor) image.resize(HELPER_MAX_SIZE, HELPER_MAX_SIZE, { fit: 'inside', withoutEnlargement: true })
  return image.webp({ quality: 90, alphaQuality: 100, smartSubsample: true, effort: 6 }).toBuffer()
}

/** 一段几何数据 → meshopt 压缩后的字节和对应的扩展描述。 */
function compressGeometry(data: Buffer, accessor: Accessor, isIndex: boolean, bits: number) {
  const stride = COMPONENT_BYTES[accessor.componentType] * TYPE_SIZE[accessor.type]
  const mode = isIndex ? 'TRIANGLES' : 'ATTRIBUTES'
  let source = new Uint8Array(data)
  let filter: string | undefined
  if (accessor.componentType === FLOAT) {
    source = new Uint8Array(MeshoptEncoder.encodeFilterExp(
      new Float32Array(source.buffer, 0, source.byteLength / 4), accessor.count, stride, bits, 'SharedVector',
    ))
    filter = 'EXPONENTIAL'
  }
  const bytes = Buffer.from(MeshoptEncoder.encodeGltfBuffer(source, accessor.count, stride, mode))
  return { bytes, stride, mode, filter }
}

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('用法:bun run scripts/compress-avatar.ts <原始.vrm> <输出.vrm>')
const original = await readFile(input)
const { json, bin } = readGlb(original)
if (!json.extensions.VRM) throw new Error('只支持 VRM 0.x')
await MeshoptEncoder.ready

const vrm = json.extensions.VRM
delete vrm.meta.texture
const droppedMorphs = dropUnusedMorphs(json)

// 哪些数据还有人用,顺便记下怎么压
const colorTextures = new Set(vrm.materialProperties.flatMap(m => [m.textureProperties._MainTex, m.textureProperties._ShadeTexture]))
const usedTextures = new Set(vrm.materialProperties.flatMap(m => Object.values(m.textureProperties)))
const indexAccessors = new Set<number>()
const positionAccessors = new Set<number>()
const meshAccessors = new Set<number>()
for (const primitive of json.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.indices !== undefined) indexAccessors.add(primitive.indices)
  for (const attributes of [primitive.attributes, ...(primitive.targets ?? [])]) {
    for (const [name, accessor] of Object.entries(attributes)) {
      meshAccessors.add(accessor)
      if (name === 'POSITION') positionAccessors.add(accessor)
    }
  }
}
// 其余 accessor 里,骨骼的 inverseBindMatrices 要原样留着;被删掉的变形不再写入
const droppedAccessors = new Set(
  json.accessors.flatMap((accessor, i) => (meshAccessors.has(i) || indexAccessors.has(i) || accessor.type === 'MAT4' ? [] : [i])),
)

const parts: Buffer[] = []
let offset = 0
let rawLength = 0
const views: BufferView[] = []
function push(bytes: Buffer): number {
  const start = offset
  const padding = (4 - (bytes.length % 4)) % 4
  parts.push(bytes, Buffer.alloc(padding))
  offset += bytes.length + padding
  return start
}
const viewBytes = (index: number) => {
  const view = json.bufferViews[index]
  return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
}

for (const [i, image] of json.images.entries()) {
  const textures = json.textures.flatMap((texture, t) => (texture.source === i ? [t] : []))
  const used = textures.some(t => usedTextures.has(t))
  // 没人用的贴图换成 1 像素占位,不删条目:删了后面所有贴图序号都要跟着改
  const bytes = used
    ? await compressImage(viewBytes(image.bufferView), textures.some(t => colorTextures.has(t)))
    : await sharp({ create: { width: 1, height: 1, channels: 3, background: '#000' } }).webp().toBuffer()
  image.bufferView = views.push({ buffer: 0, byteOffset: push(bytes), byteLength: bytes.length }) - 1
  image.mimeType = 'image/webp'
}
json.textures.forEach(texture => {
  texture.extensions = { ...texture.extensions, EXT_texture_webp: { source: texture.source as number } }
  delete texture.source
})

let kept = 0
const accessorIds = new Map<number, number>()
const accessors: Accessor[] = []
for (const [i, accessor] of json.accessors.entries()) {
  if (droppedAccessors.has(i)) continue
  accessorIds.set(i, accessors.push(accessor) - 1)
  kept++
  const raw = viewBytes(accessor.bufferView as number)
  if (accessor.type === 'MAT4') {
    accessor.bufferView = views.push({ buffer: 0, byteOffset: push(raw), byteLength: raw.length }) - 1
    continue
  }
  const isIndex = indexAccessors.has(i)
  const { bytes, stride, mode, filter } = compressGeometry(raw, accessor, isIndex, positionAccessors.has(i) ? POSITION_BITS : OTHER_BITS)
  accessor.bufferView = views.push({
    buffer: 1,
    byteOffset: rawLength,
    byteLength: raw.length,
    ...(isIndex ? {} : { byteStride: stride }),
    extensions: {
      EXT_meshopt_compression: {
        buffer: 0, byteOffset: push(bytes), byteLength: bytes.length, byteStride: stride, count: accessor.count, mode,
        ...(filter ? { filter } : {}),
      },
    },
  }) - 1
  rawLength += raw.length
}

const remap = (record: Record<string, number>) => {
  for (const key of Object.keys(record)) record[key] = accessorIds.get(record[key]) as number
}
for (const primitive of json.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.indices !== undefined) primitive.indices = accessorIds.get(primitive.indices)
}
// UniGLTF 的多个 primitive 共用同一份 attributes 数据,但 JSON 里是各自独立的对象,逐个改即可
for (const primitive of json.meshes.flatMap(mesh => mesh.primitives)) {
  remap(primitive.attributes)
  primitive.targets?.forEach(remap)
}
for (const skin of (json as unknown as { skins?: Array<{ inverseBindMatrices?: number }> }).skins ?? []) {
  if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = accessorIds.get(skin.inverseBindMatrices)
}

json.accessors = accessors
json.bufferViews = views
json.buffers = [
  { byteLength: offset },
  // 规范要求压缩前的数据指向一个「不存在」的 buffer;解码器从扩展里取真正的数据
  { byteLength: rawLength, extensions: { EXT_meshopt_compression: { fallback: true } } },
]
const added = ['EXT_texture_webp', 'EXT_meshopt_compression']
json.extensionsUsed = [...new Set([...json.extensionsUsed, ...added])]
json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), ...added])]

const result = writeGlb(json, Buffer.concat(parts))
await writeFile(output, result)
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`
console.log(`${kb(original.length)} → ${kb(result.length)}(贴图 ${kb(json.images.reduce((sum, image) => sum + views[image.bufferView].byteLength, 0))})`)
console.log(`删掉没用到的变形 ${droppedMorphs} 个;保留 ${kept} 段数据`)
