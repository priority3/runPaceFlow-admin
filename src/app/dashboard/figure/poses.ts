/** 五种动作。每个动作给一个时刻 t(秒),把骨架摆到那一刻的样子。 */
import { Quaternion, Vector3 } from 'three'

import type { PersonaLook } from '../components/persona-shared'
import { BENCH, CRANK, CRANK_LENGTH, HOODS, SADDLE } from './props'
import type { Rig } from './rig'

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const SIDES = [['L', 1], ['R', -1]] as const
const AXIS_X = v(1, 0, 0)
/** 脚踝离地高度,和 rig 里站立时一致 */
const ANKLE = 0.065
const RUN_STEPS = 1.32
const CADENCE = 1.15

const pitch = (angle: number) => new Quaternion().setFromAxisAngle(AXIS_X, angle)

function stand(rig: Rig, t: number) {
  const sway = Math.sin(t * 0.9)
  const breath = Math.sin(t * 1.7)
  rig.bones.hips.position.set(0.006 * sway, 0.456, 0)
  rig.turn('hips', 0, 0.03 * sway, 0.018 * sway)
  rig.turn('spine', 0.01, 0, -0.014 * sway)
  rig.turn('chest', -0.03 + 0.012 * breath, 0, -0.01 * sway)
  rig.turn('head', 0.03, 0.2 * Math.sin(t * 0.45), 0.025 * Math.sin(t * 0.6))
  for (const [side, sign] of SIDES) {
    rig.turn(`arm${side}`, 0.05 + 0.03 * sway * sign, 0, sign * (0.2 + 0.012 * breath))
    rig.turn(`fore${side}`, -0.34, 0, -sign * 0.12)
    rig.reach(`thigh${side}`, v(sign * 0.076, ANKLE, side === 'L' ? 0.014 : -0.012), v(sign * 0.14, 0, 1))
    rig.aim(`foot${side}`, new Quaternion().setFromAxisAngle(v(0, 1, 0), sign * 0.24))
  }
}

function run(rig: Rig, t: number) {
  const phase = t * Math.PI * 2 * RUN_STEPS
  const twist = Math.sin(phase)
  rig.bones.hips.position.set(0, 0.46, 0)
  rig.turn('hips', 0.08, 0.12 * twist, 0)
  rig.turn('spine', 0.06, -0.1 * twist, 0)
  rig.turn('chest', 0.05, -0.18 * twist, 0)
  rig.turn('neck', -0.05)
  rig.turn('head', -0.1, 0.15 * twist)
  let lowest = Infinity
  for (const [side, sign] of SIDES) {
    // 左腿往前时右臂往前
    const p = phase + (side === 'L' ? Math.PI : 0)
    const swing = Math.max(0, Math.cos(p - 0.2))
    rig.turn(`thigh${side}`, -(0.3 + 0.78 * Math.sin(p)), 0, sign * 0.02)
    rig.turn(`shin${side}`, 0.26 + 1.4 * swing ** 1.4)
    rig.turn(`foot${side}`, 0.12 + 0.5 * Math.max(0, -Math.sin(p)))
    rig.turn(`arm${side}`, 0.2 + 0.8 * Math.sin(p), 0, sign * 0.26)
    rig.turn(`fore${side}`, -1.6 - 0.22 * Math.sin(p), 0, -sign * 0.32)
    rig.turn(`hand${side}`, 0, 0, -sign * 0.1)
    lowest = Math.min(lowest, rig.where(`foot${side}`).y)
  }
  // 着地的脚贴着地面,两脚都离地的瞬间腾空一点
  const flight = 0.04 * Math.max(0, Math.abs(Math.sin(phase)) - 0.55) / 0.45
  rig.bones.hips.position.y += ANKLE - lowest + flight
}

function ride(rig: Rig, t: number) {
  const angle = crankAngle(t)
  const rock = Math.sin(angle)
  rig.bones.hips.position.set(0.004 * rock, SADDLE.y + 0.066, SADDLE.z + 0.004)
  rig.turn('hips', 0.36, 0, 0.012 * rock)
  rig.turn('spine', 0.16)
  rig.turn('chest', 0.14, 0, -0.01 * rock)
  rig.turn('neck', -0.28)
  rig.turn('head', -0.3, 0.06 * Math.sin(t * 0.5))
  for (const [side, sign] of SIDES) {
    const at = angle + (sign > 0 ? 0 : Math.PI)
    const pedal = CRANK.clone().add(v(sign * 0.068, -Math.sin(at) * CRANK_LENGTH, Math.cos(at) * CRANK_LENGTH))
    // 踩到底时脚尖微微朝下
    const foot = pitch(0.1 + 0.16 * Math.sin(at))
    // 前脚掌踩在脚踏上,反推脚踝在哪
    rig.reach(`thigh${side}`, pedal.add(v(0, ANKLE + 0.009, -0.062).applyQuaternion(foot)), v(sign * 0.1, 0.3, 1))
    rig.aim(`foot${side}`, foot)
    rig.reach(`arm${side}`, HOODS.clone().multiply(v(sign, 1, 1)).add(v(sign * 0.008, 0.026, -0.05)), v(sign * 0.5, -0.6, -0.4))
    rig.turn(`hand${side}`, -0.5)
  }
}

/** 坐在长凳上歇着,手搭在腿上;胸前空着,号码布和奖牌都看得见。 */
function rest(rig: Rig, t: number) {
  const breath = Math.sin(t * 1.3)
  const swing = Math.sin(t * 0.8)
  rig.bones.hips.position.set(0, BENCH.top + 0.066, BENCH.z - 0.012)
  rig.turn('hips', -0.06, 0, 0.012 * swing)
  rig.turn('spine', 0.06 + 0.01 * breath)
  rig.turn('chest', 0.03 + 0.014 * breath, 0, -0.012 * swing)
  rig.turn('neck', 0.02)
  rig.turn('head', 0.04 + 0.02 * breath, 0.24 * Math.sin(t * 0.4), 0.06 * Math.sin(t * 0.5))
  for (const [side, sign] of SIDES) {
    rig.reach(`thigh${side}`, v(sign * 0.088, ANKLE, side === 'L' ? 0.132 : 0.105), v(sign * 0.12, 1, 0.6))
    rig.aim(`foot${side}`, new Quaternion().setFromAxisAngle(v(0, 1, 0), sign * 0.2))
    // 手掌落在大腿靠近膝盖的地方
    const [hip, knee] = [rig.where(`thigh${side}`), rig.where(`shin${side}`)]
    rig.reach(`arm${side}`, hip.lerp(knee, 0.8).add(v(sign * 0.022, 0.075, -0.004)), v(sign * 0.9, -0.3, -0.7))
    rig.turn(`hand${side}`, -0.55, 0, 0)
  }
}

function tired(rig: Rig, t: number) {
  const breath = Math.sin(t * 2.6)
  rig.bones.hips.position.set(0, 0.41, -0.075)
  rig.turn('hips', 0.46)
  rig.turn('spine', 0.2 + 0.02 * breath)
  rig.turn('chest', 0.16 + 0.035 * breath)
  rig.turn('neck', -0.05)
  rig.turn('head', -0.22 + 0.03 * breath, 0.05 * Math.sin(t * 0.6))
  for (const [side, sign] of SIDES) {
    rig.reach(`thigh${side}`, v(sign * 0.094, ANKLE, -0.01), v(sign * 0.16, 0, 1))
    rig.aim(`foot${side}`, new Quaternion().setFromAxisAngle(v(0, 1, 0), sign * 0.24))
    // 手撑在膝盖上
    rig.reach(`arm${side}`, rig.where(`shin${side}`).add(v(sign * 0.01, 0.1, 0.05)), v(sign * 0.9, -0.1, -0.5))
    rig.turn(`hand${side}`, 0.25)
  }
}

/** 曲柄转到哪了;车和脚用同一个角度才踩得上。 */
export const crankAngle = (t: number) => t * Math.PI * 2 * CADENCE

interface PoseStyle {
  place: (rig: Rig, t: number) => void
  /** 从哪个角度看(弧度,0 = 正面) */
  view: number
  /** 镜头对着多高的地方、离多远 */
  focus: number
  distance: number
  /** 影子的宽和长 */
  shadow: [number, number]
}

export const POSES: Record<PersonaLook['pose'], PoseStyle> = {
  stand: { place: stand, view: 0.32, focus: 0.65, distance: 4.1, shadow: [0.62, 0.5] },
  run: { place: run, view: 0.62, focus: 0.67, distance: 4.2, shadow: [0.6, 0.7] },
  ride: { place: ride, view: 0.78, focus: 0.68, distance: 4.7, shadow: [0.5, 1.3] },
  rest: { place: rest, view: 0.3, focus: 0.58, distance: 3.75, shadow: [0.95, 0.75] },
  tired: { place: tired, view: 0.55, focus: 0.56, distance: 3.8, shadow: [0.66, 0.7] },
}
