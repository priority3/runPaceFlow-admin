/** 读人物模型。文件由 scripts/build-figure.ts 生成:一段 JSON 目录 + 五段压缩过的数组。 */
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

/** 换内容就换文件名:这个目录是长缓存,同名替换的话浏览器会一直用旧的。 */
export const MODEL_FILE = '/persona/figure.2.bin'
/** 位置和「身材变化」都存成 16 位整数,乘上这两个数还原成米 */
export const POSITION_STEP = 1 / 9000
export const GROWTH_STEP = 1 / 50000

export type Slot = 'skin' | 'hair' | 'black' | 'dark' | 'white' | 'lens' | 'face' | 'helmet' | 'top' | 'second' | 'trim' | 'bottom' | 'accent' | 'shoe' | 'stripe' | 'lace'
/** 能穿戴的东西,一样对应一个或几个零件 */
export type Piece = 'tee' | 'long' | 'jacket' | 'shorts' | 'tights' | 'pants' | 'hands' | 'gloves' | 'glasses' | 'helmet' | 'fringe' | 'buzz' | 'parted' | 'longHair' | 'curly'

export interface PartEntry {
  name: string
  slot: Slot
  /** 穿戴哪几样的时候出现;不写就是一直在 */
  wear?: Piece[]
  /** 在大数组里从哪开始、有多少 */
  vertex: [from: number, count: number]
  index: [from: number, count: number]
}
export interface ModelHeader { parts: PartEntry[]; vertices: number; indices: number; streams: Array<[offset: number, length: number]> }

export interface FigureModel {
  parts: PartEntry[]
  /** 每点 4 个:x、y、z、敞亮程度(0..32767) */
  position: Int16Array
  /** 每点 8 个:法线 x、y、z,光头不戴眼镜时的敞亮程度(只有脸和脖子有);变胖时往哪边走 x、y、z,空 */
  normal: Int8Array
  /** 每点 4 个:胖到头、瘦到头、线条练满各要往外挪多少,空 */
  growth: Int16Array
  /** 每点 8 个:四根骨头、四份权重 */
  skin: Uint8Array
  index: Uint32Array
}

export const STRIDES = [8, 8, 8, 8] as const

export async function readModel(file: ArrayBuffer): Promise<FigureModel> {
  await MeshoptDecoder.ready
  const size = new DataView(file).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))) as ModelHeader
  const start = 4 + size
  const packed = header.streams.map(([offset, length]) => new Uint8Array(file, start + offset, length))
  const [position, normal, growth, skin] = STRIDES.map((stride, i) => {
    const target = new Uint8Array(header.vertices * stride)
    MeshoptDecoder.decodeVertexBuffer(target, header.vertices, stride, packed[i])
    return target
  })
  const index = new Uint8Array(header.indices * 4)
  MeshoptDecoder.decodeIndexBuffer(index, header.indices, 4, packed[4])
  return {
    parts: header.parts,
    position: new Int16Array(position.buffer), normal: new Int8Array(normal.buffer), growth: new Int16Array(growth.buffer),
    skin, index: new Uint32Array(index.buffer),
  }
}

export async function loadModel(signal?: AbortSignal): Promise<FigureModel> {
  const response = await fetch(MODEL_FILE, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return readModel(await response.arrayBuffer())
}
