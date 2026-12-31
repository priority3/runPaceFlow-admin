/** 整个人由哪些零件组成:什么时候穿、什么颜色、跟着哪根骨头、做多细。 */
import type { PersonaLook } from '../../src/app/dashboard/components/persona-shared'
import type { Slot } from '../../src/app/dashboard/figure/model'
import { ARM_REST, boneIndex, restPosition, type BoneName } from '../../src/app/dashboard/figure/rig'
import * as body from './body'
import type { Build } from './body'
import * as head from './head'
import { join, smooth, type P3, type Sdf } from './sdf'

type Outfit = PersonaLook['outfit']
export interface Part {
  name: string
  slot: Slot
  /** 哪些季节穿;不写就是一直在 */
  wear?: Outfit[]
  shape: (build: Build) => Sdf
  /** 跟着身体哪一块变胖变瘦;不写就不变 */
  bulk?: (build: Build) => Sdf
  weights: Weigh
  low: P3
  high: P3
  cell: number
  triangles: number
  scene: Outfit | 'head'
}
type Weights = Array<[bone: number, share: number]>
type Weigh = (x: number, y: number, z: number) => Weights

const AVERAGE: Build = { girth: 0, tone: 0 }
const always = (shape: Sdf) => () => shape

// ── 骨骼权重:按位置算,关节附近在上下两根骨头之间过渡 ──
const only = (name: BoneName): Weigh => () => [[boneIndex(name), 1]]
const chain = (height: number, stops: Array<[bone: BoneName, from: number, to: number]>, top: BoneName): Weights => {
  // stops 从下往上:过了 from..to 这一段,就从这根骨头交给上一根
  const out: Weights = []
  let left = 1
  for (const [bone, from, to] of stops) {
    const up = smooth(height, from, to)
    if (up < 1) out.push([boneIndex(bone), left * (1 - up)])
    left *= up
    if (left <= 0) return out
  }
  out.push([boneIndex(top), left])
  return out
}
const onNeck: Weigh = (_x, y) => chain(y, [['chest', 0.79, 0.83], ['neck', 0.865, 0.915]], 'head')
const trunk = (y: number) => chain(y, [['hips', 0.455, 0.54], ['spine', 0.575, 0.69]], 'chest')
const legOf = (side: 'L' | 'R', y: number) => chain(y, [[`foot${side}`, 0.055, 0.085], [`shin${side}`, 0.215, 0.275], [`thigh${side}`, 0.385, 0.475]], 'hips')
const onLeg: Weigh = (x, y) => {
  const left = smooth(x, -0.012, 0.012)
  if (left === 0) return legOf('R', y)
  if (left === 1) return legOf('L', y)
  const both = new Map<number, number>()
  for (const [side, share] of [['L', left], ['R', 1 - left]] as const) for (const [bone, w] of legOf(side, y)) both.set(bone, (both.get(bone) ?? 0) + w * share)
  return [...both]
}
const shoulder = restPosition('armL')
const onTop: Weigh = (x, y, _z) => {
  const side = x < 0 ? 'R' : 'L'
  // 换到胳膊自己的坐标:down 是离肩膀多远,inward 是往身体里面多深
  const [dx, dy] = [Math.abs(x) - shoulder.x, y - shoulder.y]
  const down = Math.sin(ARM_REST) * dx - Math.cos(ARM_REST) * dy
  const inward = -(Math.cos(ARM_REST) * dx + Math.sin(ARM_REST) * dy)
  const arm = smooth(down, -0.022, 0.05) * (1 - smooth(inward, 0.036, 0.075))
  const along = chain(-down, [[`hand${side}`, -0.275, -0.25], [`fore${side}`, -0.16, -0.108]], `arm${side}`)
  const rest = y > 0.79 ? onNeck(x, Math.min(y, 0.835), 0) : trunk(y)
  return [...along.map(([bone, w]): [number, number] => [bone, w * arm]), ...rest.map(([bone, w]): [number, number] => [bone, w * (1 - arm)])].filter(([, w]) => w > 0.004)
}
const onFoot: Weigh = x => [[boneIndex(x < 0 ? 'footR' : 'footL'), 1]]

// ── 零件表 ──
const HEAD = { low: [-0.24, 0.84, -0.27] as P3, high: [0.24, 1.36, 0.22] as P3 }
const TOP = { low: [-0.33, 0.38, -0.16] as P3, high: [0.33, 0.9, 0.17] as P3 }
const ARMS = { low: [-0.37, 0.44, -0.08] as P3, high: [0.37, 0.8, 0.08] as P3 }
const LEGS = { low: [-0.17, 0.02, -0.14] as P3, high: [0.17, 0.55, 0.14] as P3 }
const FEET = { low: [-0.14, -0.02, -0.09] as P3, high: [0.14, 0.15, 0.17] as P3 }
const bare: Outfit[] = ['summer', 'mild']

export const PARTS: Part[] = [
  { name: 'face', slot: 'skin', shape: always(head.face), bulk: ({ girth }) => head.faceOf(girth), weights: only('head'), ...HEAD, cell: 0.0045, triangles: 5200, scene: 'head' },
  { name: 'neck', slot: 'skin', shape: always(head.neck), weights: onNeck, low: [-0.1, 0.7, -0.12], high: [0.1, 0.98, 0.09], cell: 0.006, triangles: 700, scene: 'head' },
  { name: 'hair', slot: 'hair', shape: always(head.hair), weights: only('head'), ...HEAD, cell: 0.0037, triangles: 9500, scene: 'head' },
  { name: 'hairUnderHelmet', slot: 'hair', shape: always(head.hairUnderHelmet), weights: only('head'), ...HEAD, cell: 0.0042, triangles: 5200, scene: 'head' },
  { name: 'glasses', slot: 'black', shape: always(head.glasses), weights: only('head'), ...HEAD, cell: 0.0022, triangles: 3400, scene: 'head' },
  { name: 'lenses', slot: 'lens', shape: always(head.lenses), weights: only('head'), low: [-0.15, 0.99, 0.12], high: [0.15, 1.11, 0.19], cell: 0.003, triangles: 400, scene: 'head' },
  { name: 'helmet', slot: 'helmet', shape: always(head.helmet), weights: only('head'), ...HEAD, cell: 0.004, triangles: 4400, scene: 'head' },
  { name: 'helmetTrim', slot: 'black', shape: always(join(0.001, head.helmetTrim, head.helmetPads, head.strap)), weights: only('head'), ...HEAD, cell: 0.0032, triangles: 3400, scene: 'head' },
  { name: 'arms', slot: 'skin', wear: ['summer'], shape: body.arms, bulk: body.upperBulk, weights: onTop, ...ARMS, cell: 0.0035, triangles: 3800, scene: 'summer' },
  { name: 'hands', slot: 'skin', wear: ['mild'], shape: always(body.hands), weights: onTop, ...ARMS, cell: 0.0033, triangles: 2800, scene: 'mild' },
  { name: 'gloves', slot: 'dark', wear: ['winter'], shape: always(body.gloves), weights: onTop, ...ARMS, cell: 0.0036, triangles: 2600, scene: 'winter' },
  { name: 'tee', slot: 'top', wear: ['summer'], shape: body.tee, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0045, triangles: 3600, scene: 'summer' },
  { name: 'teeCollar', slot: 'trim', wear: ['summer'], shape: always(body.teeCollar), weights: onNeck, ...TOP, cell: 0.0036, triangles: 1100, scene: 'summer' },
  { name: 'long', slot: 'top', wear: ['mild'], shape: body.long, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0045, triangles: 4200, scene: 'mild' },
  { name: 'longTrim', slot: 'trim', wear: ['mild'], shape: body.longTrim, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0036, triangles: 1800, scene: 'mild' },
  { name: 'jacket', slot: 'top', wear: ['winter'], shape: body.jacket, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0045, triangles: 3400, scene: 'winter' },
  { name: 'yoke', slot: 'second', wear: ['winter'], shape: body.yoke, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0045, triangles: 2200, scene: 'winter' },
  { name: 'jacketTrim', slot: 'trim', wear: ['winter'], shape: body.jacketTrim, bulk: body.upperBulk, weights: onTop, ...TOP, cell: 0.0036, triangles: 2200, scene: 'winter' },
  { name: 'shorts', slot: 'bottom', wear: bare, shape: body.shorts, bulk: body.lowerBulk, weights: onLeg, ...LEGS, cell: 0.0045, triangles: 2400, scene: 'summer' },
  { name: 'shortsStripe', slot: 'accent', wear: bare, shape: body.shortsStripe, bulk: body.lowerBulk, weights: onLeg, ...LEGS, cell: 0.0036, triangles: 700, scene: 'summer' },
  { name: 'legs', slot: 'skin', wear: bare, shape: body.legs, bulk: body.lowerBulk, weights: onLeg, ...LEGS, cell: 0.0055, triangles: 1500, scene: 'summer' },
  { name: 'tights', slot: 'bottom', wear: ['winter'], shape: body.tights, bulk: body.lowerBulk, weights: onLeg, ...LEGS, cell: 0.0055, triangles: 2000, scene: 'winter' },
  { name: 'tightsStripe', slot: 'accent', wear: ['winter'], shape: body.tightsStripe, bulk: body.lowerBulk, weights: onLeg, ...LEGS, cell: 0.003, triangles: 900, scene: 'winter' },
  { name: 'socks', slot: 'white', shape: always(body.socks), weights: onLeg, ...FEET, cell: 0.004, triangles: 700, scene: 'summer' },
  { name: 'outsole', slot: 'black', shape: always(body.outsole), weights: onFoot, ...FEET, cell: 0.0036, triangles: 700, scene: 'summer' },
  { name: 'midsole', slot: 'white', shape: always(body.midsole), weights: onFoot, ...FEET, cell: 0.0036, triangles: 1000, scene: 'summer' },
  { name: 'uppers', slot: 'shoe', shape: always(body.uppers), weights: onFoot, ...FEET, cell: 0.0036, triangles: 2000, scene: 'summer' },
  { name: 'shoeStripes', slot: 'white', shape: always(body.shoeStripes), weights: onFoot, ...FEET, cell: 0.0024, triangles: 800, scene: 'summer' },
  { name: 'laces', slot: 'trim', shape: always(body.laces), weights: onFoot, ...FEET, cell: 0.0026, triangles: 1400, scene: 'summer' },
]

/** 算遮挡时周围都有些什么。 */
export function sceneFor(which: Part['scene']): Sdf {
  if (which === 'head') return join(0.0005, head.face, head.hair, head.glasses, head.neck, body.torsoPlain)
  const around = PARTS.filter(({ name, wear }) => wear?.includes(which) || ['neck', 'face', 'socks', 'midsole', 'uppers'].includes(name))
  return join(0.0005, ...around.map(({ shape }) => shape(AVERAGE)))
}
