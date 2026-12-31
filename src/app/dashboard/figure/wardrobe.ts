/** 穿什么、什么颜色、有多亮,以及按身材把零件拼成一份几何体。 */
import { BufferAttribute, BufferGeometry, Color } from 'three'

import type { PersonaLook } from '../components/persona-shared'
import { GROWTH_STEP, POSITION_STEP, type FigureModel, type PartEntry, type Slot } from './model'

/** 单独画的零件:五官要贴图,镜片要透明。 */
const APART: Slot[] = ['face', 'lens']
/** 每种材料的颜色和粗糙度(越小越亮) */
type Dye = [hex: string, rough: number]
const BASE: Record<'skin' | 'hair' | 'black' | 'dark' | 'white' | 'helmet', Dye> = {
  skin: ['#f0c2a2', 0.55], hair: ['#201e20', 0.46], black: ['#151518', 0.26], dark: ['#2b2d34', 0.75], white: ['#f6f4ef', 0.6], helmet: ['#f7f6f2', 0.28],
}
type Cloth = 'top' | 'second' | 'trim' | 'bottom' | 'accent' | 'shoe'
const CLOTHES: Record<PersonaLook['outfit'], Record<Cloth, Dye>> = {
  summer: { top: ['#f4f2ec', 0.82], second: ['#f4f2ec', 0.82], trim: ['#a3e635', 0.7], bottom: ['#2b2d34', 0.8], accent: ['#a3e635', 0.7], shoe: ['#ff6a47', 0.6] },
  mild: { top: ['#4674c4', 0.82], second: ['#4674c4', 0.82], trim: ['#2c4f92', 0.8], bottom: ['#2b2d34', 0.8], accent: ['#a3e635', 0.7], shoe: ['#a3e635', 0.6] },
  winter: { top: ['#f58a42', 0.62], second: ['#30323a', 0.66], trim: ['#30323a', 0.6], bottom: ['#26272d', 0.72], accent: ['#a3e635', 0.6], shoe: ['#a3e635', 0.6] },
}

const worn = ({ wear, name, slot }: PartEntry, { outfit, pose }: PersonaLook) => {
  if (APART.includes(slot)) return false
  if (wear && !wear.includes(outfit)) return false
  const helmet = pose === 'ride'
  if (name === 'hair') return !helmet
  if (name === 'hairUnderHelmet' || name === 'helmet' || name === 'helmetTrim') return helmet
  return true
}

/** 身材:胖瘦和线条各往外挪一点,换样子时算一次就好,不用每帧算。 */
function place(model: FigureModel, v: number, look: PersonaLook, out: Float32Array, at: number) {
  const { position, normal, growth } = model
  const i = v * 4
  const girth = look.girth >= 0 ? growth[i] * look.girth : growth[i + 1] * -look.girth
  const push = (girth + growth[i + 2] * look.tone) * GROWTH_STEP / 127
  for (let k = 0; k < 3; k++) out[at + k] = position[i + k] * POSITION_STEP + normal[i * 2 + 4 + k] * push
}

const openness = (model: FigureModel, v: number) => Math.max(0, model.position[v * 4 + 3]) / 32767

/** 除五官和镜片以外,全身并成一份:一次就画完。颜色第四位存粗糙度。 */
export function dress(model: FigureModel, look: PersonaLook): BufferGeometry {
  const parts = model.parts.filter(part => worn(part, look))
  const vertices = parts.reduce((sum, { vertex }) => sum + vertex[1], 0)
  const [position, normal, color] = [new Float32Array(vertices * 3), new Int8Array(vertices * 4), new Float32Array(vertices * 4)]
  const [bones, shares] = [new Uint8Array(vertices * 4), new Uint8Array(vertices * 4)]
  const index = new Uint32Array(parts.reduce((sum, part) => sum + part.index[1], 0))
  const dyes = { ...BASE, ...CLOTHES[look.outfit] } as Record<Slot, Dye>
  const tint = new Color()
  let [nextVertex, nextIndex] = [0, 0]
  for (const { slot, vertex: [from, count], index: [first, length] } of parts) {
    const [hex, rough] = dyes[slot]
    tint.set(hex)
    // 皮肤暗下去的地方偏红一点,才像皮肤
    const [red, blue] = slot === 'skin' ? [0.72, 1.12] : [1, 1]
    for (let n = 0; n < count; n++) {
      const [v, to] = [from + n, nextVertex + n]
      place(model, v, look, position, to * 3)
      const light = 1 - (1 - openness(model, v)) * 0.72
      color.set([tint.r * light ** red, tint.g * light, tint.b * light ** blue, rough], to * 4)
    }
    for (let n = 0; n < count; n++) {
      normal.set(model.normal.subarray((from + n) * 8, (from + n) * 8 + 4), (nextVertex + n) * 4)
      bones.set(model.skin.subarray((from + n) * 8, (from + n) * 8 + 4), (nextVertex + n) * 4)
      shares.set(model.skin.subarray((from + n) * 8 + 4, (from + n) * 8 + 8), (nextVertex + n) * 4)
    }
    for (let n = 0; n < length; n++) index[nextIndex + n] = model.index[first + n] + nextVertex
    nextVertex += count
    nextIndex += length
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true))
  geometry.setAttribute('color', new BufferAttribute(color, 4))
  geometry.setAttribute('skinIndex', new BufferAttribute(bones, 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(shares, 4, true))
  geometry.setIndex(new BufferAttribute(index, 1))
  return geometry
}

/** 单独取一个零件(五官、镜片)。uv 是正面投影,和画布上的坐标对应。 */
export function single(model: FigureModel, slot: Slot, look: PersonaLook, uv?: (x: number, y: number) => [number, number]): BufferGeometry {
  const part = model.parts.find(each => each.slot === slot) as PartEntry
  const [from, count] = part.vertex
  const [position, normal, color, map] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2)]
  for (let n = 0; n < count; n++) {
    place(model, from + n, look, position, n * 3)
    for (let k = 0; k < 3; k++) normal[n * 3 + k] = model.normal[(from + n) * 8 + k] / 127
    color.fill(1 - (1 - openness(model, from + n)) * 0.6, n * 3, n * 3 + 3)
    if (uv) map.set(uv(model.position[(from + n) * 4] * POSITION_STEP, model.position[(from + n) * 4 + 1] * POSITION_STEP), n * 2)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('color', new BufferAttribute(color, 3))
  geometry.setAttribute('uv', new BufferAttribute(map, 2))
  geometry.setIndex(new BufferAttribute(model.index.slice(part.index[0], part.index[0] + part.index[1]), 1))
  return geometry
}
