/** 穿什么、什么颜色、有多亮,以及按身材把零件拼成一份几何体。 */
import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace } from 'three'

import type { PersonaLook } from '../components/persona-shared'
import { GROWTH_STEP, POSITION_STEP, type FigureModel, type PartEntry, type Piece, type Slot } from './model'

/** 单独画的零件:五官要贴图,镜片要透明。 */
const APART: Slot[] = ['face', 'lens']
/** 每种材料的颜色和粗糙度(越小越亮) */
type Dye = [hex: string, rough: number]
const BASE = {
  skin: ['#f0c2a2', 0.55], hair: ['#201e20', 0.46], black: ['#151518', 0.26], dark: ['#2b2d34', 0.75], white: ['#f6f4ef', 0.6], stripe: ['#f6f4ef', 0.6], helmet: ['#f7f6f2', 0.28],
} satisfies Partial<Record<Slot, Dye>>
type Outfit = PersonaLook['outfit']
type Wear = NonNullable<PersonaLook['wear']>
type Top = NonNullable<NonNullable<Wear['top']>['kind']>
type Bottom = NonNullable<NonNullable<Wear['bottom']>['kind']>
/** 没特别说过时,各个季节穿什么、鞋和鞋带什么颜色 */
const SEASONS: Record<Outfit, { top: Top; bottom: Bottom; shoe: Dye; lace: Dye }> = {
  summer: { top: 'tee', bottom: 'shorts', shoe: ['#ff6a47', 0.6], lace: ['#a3e635', 0.7] },
  mild: { top: 'long', bottom: 'shorts', shoe: ['#a3e635', 0.6], lace: ['#2c4f92', 0.8] },
  winter: { top: 'jacket', bottom: 'tights', shoe: ['#a3e635', 0.6], lace: ['#30323a', 0.6] },
}
const TOPS: Record<Top, Record<'top' | 'second' | 'trim', Dye>> = {
  tee: { top: ['#f4f2ec', 0.82], second: ['#f4f2ec', 0.82], trim: ['#a3e635', 0.7] },
  long: { top: ['#4674c4', 0.82], second: ['#4674c4', 0.82], trim: ['#2c4f92', 0.8] },
  jacket: { top: ['#f58a42', 0.62], second: ['#30323a', 0.66], trim: ['#30323a', 0.6] },
}
const BOTTOMS: Record<Bottom, Record<'bottom' | 'accent', Dye>> = {
  shorts: { bottom: ['#2b2d34', 0.8], accent: ['#a3e635', 0.7] },
  tights: { bottom: ['#26272d', 0.72], accent: ['#a3e635', 0.6] },
  pants: { bottom: ['#454b5c', 0.86], accent: ['#454b5c', 0.86] },
}

const hsl = { h: 0, s: 0, l: 0 }
/** 他说的颜色收一收:纯黑纯白和大红大绿打上灯会糊成一片。 */
function soften(hex: string): { hex: string; light: number } {
  const color = new Color(hex)
  color.getHSL(hsl, SRGBColorSpace)
  color.setHSL(hsl.h, Math.min(0.84, hsl.s), Math.min(0.94, Math.max(0.115, hsl.l)), SRGBColorSpace)
  return { hex: `#${color.getHexString()}`, light: hsl.l }
}
/** 同一个颜色深一点(本来就深的就浅一点),做领口、袖口、裤缝。 */
function shadeOf(hex: string): string {
  const color = new Color(hex)
  color.getHSL(hsl, SRGBColorSpace)
  color.setHSL(hsl.h, hsl.s, hsl.l > 0.34 ? hsl.l * 0.74 : hsl.l + 0.14, SRGBColorSpace)
  return `#${color.getHexString()}`
}

/** 这一身有哪几样东西,各是什么颜色。他说过的照他说的,没说的按季节。 */
function outfitOf({ outfit, pose, wear = {} }: PersonaLook): { pieces: Set<Piece>; dyes: Record<Slot, Dye> } {
  const season = SEASONS[outfit]
  const top = wear.top?.kind ?? season.top
  const bottom = wear.bottom?.kind ?? season.bottom
  const hair = wear.hair?.kind ?? 'fringe'
  const pieces = new Set<Piece>([top, bottom, hair === 'long' ? 'longHair' : hair])
  if (pose === 'ride') pieces.add('helmet')
  if (wear.glasses !== false) pieces.add('glasses')
  if (top !== 'tee') pieces.add(top === 'jacket' && outfit === 'winter' ? 'gloves' : 'hands')

  const dyes = { ...BASE, ...TOPS[top], ...BOTTOMS[bottom], shoe: season.shoe, lace: season.lace } as Record<Slot, Dye>
  const paint = (slot: Slot, hex: string) => { dyes[slot] = [hex, dyes[slot][1]] }
  if (wear.top?.color) {
    const { hex, light } = soften(wear.top.color)
    paint('top', hex)
    // 外套肩膀那块一直是深色;外套本身就深的话反过来
    const second = top !== 'jacket' ? hex : light < 0.3 ? shadeOf(hex) : dyes.second[0]
    paint('second', second)
    paint('trim', top === 'jacket' ? second : shadeOf(hex))
  }
  if (wear.bottom?.color) {
    const { hex } = soften(wear.bottom.color)
    paint('bottom', hex)
    paint('accent', shadeOf(hex))
  }
  if (wear.shoes?.color) {
    const { hex, light } = soften(wear.shoes.color)
    paint('shoe', hex)
    // 浅色的鞋配灰条,不然看不见
    paint('stripe', light > 0.78 ? '#b4b8c2' : BASE.stripe[0])
    paint('lace', light > 0.78 ? '#8b909c' : BASE.white[0])
  }
  // 顺滑的头发会反光,剃短的和烫卷的不会
  if (hair === 'buzz' || hair === 'curly') dyes.hair = [dyes.hair[0], 0.8]
  if (wear.hair?.color) paint('hair', soften(wear.hair.color).hex)
  return { pieces, dyes }
}
const worn = ({ wear, slot }: PartEntry, pieces: Set<Piece>) => !APART.includes(slot) && (!wear || wear.some(piece => pieces.has(piece)))

// ── 戴头盔时的头发 ──
/** 帽檐在前后 z 这里有多高:前面高、后面低 */
export const brimAt = (z: number) => {
  const s = Math.min(1, Math.max(0, (-z - 0.02) / 0.16))
  return 1.142 + z * 0.12 - 0.03 * s * s * (3 - 2 * s)
}
/** 头盔里面的空腔 */
const HOLLOW = { center: [0, 1.11, -0.028], half: [0.172, 0.184, 0.186] }
/** 帽檐以上的头发压进空腔里,整片都在上面的就不画了(反正看不见)。返回要画的三角面。 */
function tuck(position: Float32Array, [from, count]: [number, number], index: Uint32Array): Uint32Array {
  const under = (v: number) => position[v * 3 + 1] < brimAt(position[v * 3 + 2])
  const shown: number[] = []
  for (let i = 0; i < index.length; i += 3) {
    if (under(index[i]) || under(index[i + 1]) || under(index[i + 2])) shown.push(index[i], index[i + 1], index[i + 2])
  }
  for (let v = from; v < from + count; v++) {
    if (under(v)) continue
    const at = v * 3
    const away = HOLLOW.center.map((c, k) => position[at + k] - c)
    const near = Math.hypot(...away.map((d, k) => d / HOLLOW.half[k]))
    if (near > 1) for (let k = 0; k < 3; k++) position[at + k] = HOLLOW.center[k] + away[k] / near
  }
  return new Uint32Array(shown)
}

/** 身材:胖瘦和线条各往外挪一点,换样子时算一次就好,不用每帧算。 */
function place(model: FigureModel, v: number, look: PersonaLook, out: Float32Array, at: number) {
  const { position, normal, growth } = model
  const i = v * 4
  const girth = look.girth >= 0 ? growth[i] * look.girth : growth[i + 1] * -look.girth
  const push = (girth + growth[i + 2] * look.tone) * GROWTH_STEP / 127
  for (let k = 0; k < 3; k++) out[at + k] = position[i + k] * POSITION_STEP + normal[i * 2 + 4 + k] * push
}

/** 脸和脖子有两份明暗:一份按厚刘海加眼镜算的,一份按光头算的。换了发型或摘了眼镜就用后一份。 */
const bareSkin = (slot: Slot, { wear }: PersonaLook) => (slot === 'skin' || slot === 'face') && ((wear?.hair?.kind ?? 'fringe') !== 'fringe' || wear?.glasses === false)
const openness = (model: FigureModel, v: number, bare: boolean) => {
  const alone = bare ? model.normal[v * 8 + 3] : 0
  // 没有镜框挡着,眼窝里那点暗看着像眼影,减轻一半
  return alone > 0 ? (1 + alone / 126) / 2 : Math.max(0, model.position[v * 4 + 3]) / 32767
}

/** 除五官和镜片以外,全身并成一份:一次就画完。颜色第四位存粗糙度。 */
export function dress(model: FigureModel, look: PersonaLook): BufferGeometry {
  const { pieces, dyes } = outfitOf(look)
  const parts = model.parts.filter(part => worn(part, pieces))
  const vertices = parts.reduce((sum, { vertex }) => sum + vertex[1], 0)
  const [position, normal, color] = [new Float32Array(vertices * 3), new Int8Array(vertices * 4), new Float32Array(vertices * 4)]
  const [bones, shares] = [new Uint8Array(vertices * 4), new Uint8Array(vertices * 4)]
  const triangles: Uint32Array[] = []
  const tint = new Color()
  let nextVertex = 0
  for (const { slot, vertex: [from, count], index: [first, length] } of parts) {
    const [hex, rough] = dyes[slot]
    tint.set(hex)
    // 皮肤暗下去的地方偏红一点,才像皮肤
    const [red, blue] = slot === 'skin' ? [0.72, 1.12] : [1, 1]
    const bare = bareSkin(slot, look)
    for (let n = 0; n < count; n++) {
      const [v, to] = [from + n, nextVertex + n]
      place(model, v, look, position, to * 3)
      const light = 1 - (1 - openness(model, v, bare)) * 0.72
      color.set([tint.r * light ** red, tint.g * light, tint.b * light ** blue, rough], to * 4)
    }
    for (let n = 0; n < count; n++) {
      normal.set(model.normal.subarray((from + n) * 8, (from + n) * 8 + 4), (nextVertex + n) * 4)
      bones.set(model.skin.subarray((from + n) * 8, (from + n) * 8 + 4), (nextVertex + n) * 4)
      shares.set(model.skin.subarray((from + n) * 8 + 4, (from + n) * 8 + 8), (nextVertex + n) * 4)
    }
    const here = model.index.slice(first, first + length).map(v => v + nextVertex)
    triangles.push(slot === 'hair' && pieces.has('helmet') ? tuck(position, [nextVertex, count], here) : here)
    nextVertex += count
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true))
  geometry.setAttribute('color', new BufferAttribute(color, 4))
  geometry.setAttribute('skinIndex', new BufferAttribute(bones, 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(shares, 4, true))
  const index = new Uint32Array(triangles.reduce((sum, { length }) => sum + length, 0))
  let nextIndex = 0
  for (const list of triangles) { index.set(list, nextIndex); nextIndex += list.length }
  geometry.setIndex(new BufferAttribute(index, 1))
  return geometry
}

/** 单独取一个零件(五官、镜片)。uv 是正面投影,和画布上的坐标对应。 */
export function single(model: FigureModel, slot: Slot, look: PersonaLook, uv?: (x: number, y: number) => [number, number]): BufferGeometry {
  const part = model.parts.find(each => each.slot === slot) as PartEntry
  const [from, count] = part.vertex
  const [position, normal, color, map] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2)]
  const bare = bareSkin(slot, look)
  for (let n = 0; n < count; n++) {
    place(model, from + n, look, position, n * 3)
    for (let k = 0; k < 3; k++) normal[n * 3 + k] = model.normal[(from + n) * 8 + k] / 127
    color.fill(1 - (1 - openness(model, from + n, bare)) * 0.6, n * 3, n * 3 + 3)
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
