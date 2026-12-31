/** 骨架:17 根骨头,建模时的位置,以及「手脚该在哪」反推关节角度。 */
import { Bone, Matrix4, Quaternion, Vector3 } from 'three'

/** 建模时胳膊往外张开的角度(弧度)。Reason: 贴着身体捏的话,袖子和衣服会粘成一片。 */
export const ARM_REST = 0.7
const UPPER_ARM = 0.135
const WHOLE_ARM = 0.265
const SHOULDER = [0.114, 0.742, -0.01] as const
const onArm = (side: number, down: number) => [side * (SHOULDER[0] + Math.sin(ARM_REST) * down), SHOULDER[1] - Math.cos(ARM_REST) * down, SHOULDER[2]] as const

/** 名字 → [父级, x, y, z](米,建模时的位置)。L 是人物自己的左边。整个人 1.3 高,三头身。 */
const LAYOUT = {
  hips: [null, 0, 0.46, 0],
  spine: ['hips', 0, 0.52, 0],
  chest: ['spine', 0, 0.62, 0],
  neck: ['chest', 0, 0.815, -0.015],
  head: ['neck', 0, 0.875, -0.012],
  armL: ['chest', ...onArm(1, 0)], foreL: ['armL', ...onArm(1, UPPER_ARM)], handL: ['foreL', ...onArm(1, WHOLE_ARM)],
  armR: ['chest', ...onArm(-1, 0)], foreR: ['armR', ...onArm(-1, UPPER_ARM)], handR: ['foreR', ...onArm(-1, WHOLE_ARM)],
  thighL: ['hips', 0.063, 0.43, 0], shinL: ['thighL', 0.063, 0.245, 0], footL: ['shinL', 0.063, 0.065, -0.006],
  thighR: ['hips', -0.063, 0.43, 0], shinR: ['thighR', -0.063, 0.245, 0], footR: ['shinR', -0.063, 0.065, -0.006],
} as const satisfies Record<string, readonly [string | null, number, number, number]>

export type BoneName = keyof typeof LAYOUT
export const BONE_NAMES = Object.keys(LAYOUT) as BoneName[]
export const boneIndex = (name: BoneName) => BONE_NAMES.indexOf(name)
export const restPosition = (name: BoneName) => new Vector3(LAYOUT[name][1], LAYOUT[name][2], LAYOUT[name][3])

/** 离父级多远。 */
const offset = (name: BoneName) => {
  const parent = LAYOUT[name][0]
  return restPosition(name).sub(parent ? restPosition(parent) : new Vector3())
}
const AXIS_Z = new Vector3(0, 0, 1)
/** 建模时这根骨头自己歪了多少:只有胳膊是斜着的。 */
const TILT = Object.fromEntries((['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'] as const).map(name =>
  [name, new Quaternion().setFromAxisAngle(AXIS_Z, name.endsWith('L') ? ARM_REST : -ARM_REST)])) as Partial<Record<BoneName, Quaternion>>
const spare = new Quaternion()

export class Rig {
  readonly bones = Object.fromEntries(BONE_NAMES.map(name => [name, new Bone()])) as Record<BoneName, Bone>

  constructor() {
    for (const name of BONE_NAMES) {
      const parent = LAYOUT[name][0]
      if (parent) this.bones[parent].add(this.bones[name])
    }
    for (const name of BONE_NAMES) this.bones[name].position.copy(offset(name))
  }

  /** 回到站直、胳膊垂下。(刚建好时是建模的姿势,胳膊张着,绑定网格要在那时候做。) */
  reset() {
    for (const name of BONE_NAMES) {
      this.bones[name].position.copy(offset(name))
      this.turn(name, 0)
    }
  }

  /** 从「站直、胳膊垂下」的样子转多少。 */
  turn(name: BoneName, x: number, y = 0, z = 0) {
    const bone = this.bones[name]
    bone.rotation.set(x, y, z)
    const parent = TILT[LAYOUT[name][0] as BoneName]
    const own = TILT[name]
    if (parent) bone.quaternion.premultiply(parent)
    if (own) bone.quaternion.multiply(spare.copy(own).invert())
  }

  where(name: BoneName): Vector3 {
    this.bones[name].updateWorldMatrix(true, false)
    return new Vector3().setFromMatrixPosition(this.bones[name].matrixWorld)
  }

  /** 直接指定某根骨头朝向(相对地面,不管父级怎么转;不转就是竖直垂下)。 */
  aim(name: BoneName, world: Quaternion) {
    const bone = this.bones[name]
    bone.parent?.updateWorldMatrix(true, false)
    const parent = new Quaternion().setFromRotationMatrix(bone.parent?.matrixWorld ?? new Matrix4())
    bone.quaternion.copy(parent.invert().multiply(world))
    const own = TILT[name]
    if (own) bone.quaternion.multiply(spare.copy(own).invert())
  }

  /**
   * 让手腕 / 脚踝落在 target,膝盖或手肘往 toward 那边弯。够不着就伸直。
   * Reason: 踩脚踏、手扶膝盖这些动作,给出落点比一个个关节去调角度可靠得多。
   */
  reach(limb: 'armL' | 'armR' | 'thighL' | 'thighR', target: Vector3, toward: Vector3) {
    const isArm = limb.startsWith('arm')
    const side = limb.at(-1) as 'L' | 'R'
    const [middle, end] = (isArm ? [`fore${side}`, `hand${side}`] : [`shin${side}`, `foot${side}`]) as [BoneName, BoneName]
    const start = this.where(limb)
    const upper = this.bones[middle].position.length()
    const lower = this.bones[end].position.length()
    const direction = target.clone().sub(start)
    const distance = Math.min(upper + lower - 1e-3, Math.max(Math.abs(upper - lower) + 1e-3, direction.length()))
    direction.normalize()
    const bend = toward.clone().addScaledVector(direction, -toward.dot(direction)).normalize()
    const cos = (upper ** 2 + distance ** 2 - lower ** 2) / (2 * upper * distance)
    const joint = start.clone().addScaledVector(direction, upper * cos).addScaledVector(bend, upper * Math.sqrt(Math.max(0, 1 - cos * cos)))
    const goal = start.clone().addScaledVector(direction, distance)
    // 膝盖朝前弯、手肘朝后弯,正面都要保持朝前
    const front = isArm ? bend.negate() : bend
    const orient = (from: Vector3, to: Vector3) => {
      const y = from.clone().sub(to).normalize()
      const x = y.clone().cross(front).normalize()
      return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
    }
    this.aim(limb, orient(start, joint))
    this.aim(middle, orient(joint, goal))
  }
}
