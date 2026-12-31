/** 用画布画的小图:五官、号码布、脚下的影子。只有这几样用贴图,都很小。 */
import { CanvasTexture, SRGBColorSpace } from 'three'

import type { PersonaLook } from '../components/persona-shared'

const FACE = 512
/** 脸上那块画布盖住的范围(米):左右各多宽、最高到哪。建模脚本按同样的范围切出这块面。 */
export const FACE_PATCH = { half: 0.125, top: 1.135, bottom: 0.885 } as const
const SCALE = FACE / (FACE_PATCH.half * 2)
const DARK = '#1d1512'

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, pen: canvas.getContext('2d') as CanvasRenderingContext2D }
}

function textureOf(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** 五官。坐标是「离鼻梁中线多远、多高」(米),和模型上的位置对得上。眨眼时重画一次。 */
export class Face {
  private readonly surface = canvasOf(FACE, FACE)
  readonly texture = textureOf(this.surface.canvas)
  private drawn = ''

  draw(mood: PersonaLook['mood'], closed: boolean) {
    const key = `${mood}${closed}`
    if (key === this.drawn) return
    this.drawn = key
    const { pen } = this.surface
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, FACE, FACE)
    pen.lineCap = pen.lineJoin = 'round'
    for (const side of [-1, 1]) {
      // 以每只眼睛为中心画,外眼角都在 +x 那边
      pen.setTransform(side * SCALE, 0, 0, -SCALE, (FACE_PATCH.half + side * 0.068) * SCALE, (FACE_PATCH.top - 1.061) * SCALE)
      this.blush(mood)
      this.brow(mood)
      if (closed) this.shutEye()
      else this.eye(mood)
    }
    pen.setTransform(SCALE, 0, 0, -SCALE, FACE_PATCH.half * SCALE, FACE_PATCH.top * SCALE)
    this.mouth(mood)
    pen.fillStyle = '#5b3a2c'
    this.dot(0.036, 0.9085, 0.0021)
    this.texture.needsUpdate = true
  }

  private dot(x: number, y: number, r: number) {
    const { pen } = this.surface
    pen.beginPath()
    pen.arc(x, y, r, 0, Math.PI * 2)
    pen.fill()
  }

  private line(width: number, color: string, path: () => void) {
    const { pen } = this.surface
    pen.lineWidth = width
    pen.strokeStyle = color
    pen.beginPath()
    path()
    pen.stroke()
  }

  private blush(mood: PersonaLook['mood']) {
    const { pen } = this.surface
    const glow = pen.createRadialGradient(0.02, -0.066, 0.002, 0.02, -0.066, 0.036)
    glow.addColorStop(0, `rgba(226, 92, 70, ${mood === 'happy' ? 0.34 : mood === 'tired' ? 0.1 : 0.18})`)
    glow.addColorStop(1, 'rgba(226, 92, 70, 0)')
    pen.fillStyle = glow
    pen.fillRect(-0.03, -0.11, 0.1, 0.09)
  }

  private brow(mood: PersonaLook['mood']) {
    const { pen } = this.surface
    // 累的时候眉头往上、眉尾往下
    const [inner, outer] = mood === 'tired' ? [0.006, -0.008] : mood === 'happy' ? [0.003, 0.004] : [0, 0]
    pen.fillStyle = '#2f2724'
    pen.beginPath()
    pen.moveTo(-0.0345, 0.04 + inner)
    pen.quadraticCurveTo(-0.036, 0.054 + inner, -0.025, 0.0555 + inner)
    pen.bezierCurveTo(-0.005, 0.062, 0.02, 0.0605, 0.04, 0.0475 + outer)
    pen.quadraticCurveTo(0.043, 0.0445 + outer, 0.039, 0.0438 + outer)
    pen.bezierCurveTo(0.02, 0.0505, 0, 0.047, -0.0345, 0.04 + inner)
    pen.fill()
  }

  /** 上眼皮的弧线,从内眼角到外眼角。open 是睁多大。 */
  private lid(open: number) {
    const { pen } = this.surface
    pen.moveTo(-0.029, -0.0035)
    pen.bezierCurveTo(-0.017, 0.0155 * open, 0.012, 0.0185 * open, 0.0315, 0.0015)
  }

  private eye(mood: PersonaLook['mood']) {
    const { pen } = this.surface
    const open = mood === 'tired' ? 0.55 : 1
    const outline = () => {
      this.lid(open)
      pen.bezierCurveTo(0.018, -0.0135, -0.013, -0.0165, -0.029, -0.0035)
    }
    pen.save()
    pen.beginPath()
    outline()
    pen.clip()
    pen.fillStyle = '#f6f1ec'
    pen.fillRect(-0.04, -0.03, 0.08, 0.06)
    // 上眼皮投下来的影子
    const shade = pen.createLinearGradient(0, 0.013, 0, -0.004)
    shade.addColorStop(0, 'rgba(96, 62, 48, .5)')
    shade.addColorStop(1, 'rgba(96, 62, 48, 0)')
    pen.fillStyle = shade
    pen.fillRect(-0.04, -0.03, 0.08, 0.06)
    pen.fillStyle = '#2a1a13'
    this.dot(0.0005, 0.0005, 0.0148)
    const iris = pen.createRadialGradient(0.0005, -0.007, 0.001, 0.0005, 0, 0.0135)
    iris.addColorStop(0, '#6a4632')
    iris.addColorStop(1, '#2a1a13')
    pen.fillStyle = iris
    this.dot(0.0005, 0.0005, 0.0134)
    pen.fillStyle = '#0c0807'
    this.dot(0.0005, 0.001, 0.0082)
    pen.restore()
    pen.fillStyle = 'rgba(255, 255, 255, .95)'
    // 高光都在同一边,左右眼镜像画的,所以要翻回来
    const flip = Math.sign(pen.getTransform().a)
    this.dot(0.0005 - flip * 0.0045, 0.006 * open, 0.0034)
    pen.fillStyle = 'rgba(255, 255, 255, .45)'
    this.dot(0.0005 + flip * 0.005, -0.0065, 0.0017)
    this.line(0.0034, DARK, () => this.lid(open))
    this.line(0.003, DARK, () => { pen.moveTo(0.026, 0.0055 * open); pen.quadraticCurveTo(0.032, 0.002, 0.0355, 0.0035) })
    this.line(0.0011, 'rgba(150, 88, 66, .6)', () => { pen.moveTo(-0.024, 0.0068); pen.bezierCurveTo(-0.012, 0.0215, 0.014, 0.0235, 0.034, 0.0085) })
    this.line(0.0012, 'rgba(150, 88, 66, .38)', () => { pen.moveTo(-0.022, -0.0165); pen.quadraticCurveTo(0.002, -0.0265, 0.026, -0.0135) })
  }

  private shutEye() {
    const { pen } = this.surface
    this.line(0.0036, DARK, () => { pen.moveTo(-0.029, -0.001); pen.quadraticCurveTo(0.002, -0.0155, 0.033, 0.001) })
  }

  private mouth(mood: PersonaLook['mood']) {
    const { pen } = this.surface
    const lip = mood === 'tired' ? '#cf9079' : '#d9937b'
    if (mood === 'happy') {
      // 笑开了:上牙露出来
      const shape = () => {
        pen.moveTo(-0.05, 0.9555)
        pen.quadraticCurveTo(0, 0.9425, 0.05, 0.9555)
        pen.bezierCurveTo(0.04, 0.9235, -0.04, 0.9235, -0.05, 0.9555)
      }
      this.line(0.0085, lip, shape)
      pen.save()
      pen.beginPath()
      shape()
      pen.clip()
      pen.fillStyle = '#6d2320'
      pen.fillRect(-0.06, 0.92, 0.12, 0.05)
      pen.fillStyle = '#e08277'
      pen.beginPath()
      pen.ellipse(0, 0.9265, 0.021, 0.0075, 0, 0, Math.PI * 2)
      pen.fill()
      pen.fillStyle = '#fbf8f4'
      pen.beginPath()
      pen.moveTo(-0.052, 0.957)
      pen.quadraticCurveTo(0, 0.944, 0.052, 0.957)
      pen.lineTo(0.042, 0.946)
      pen.quadraticCurveTo(0, 0.9315, -0.042, 0.946)
      pen.fill()
      pen.restore()
      return
    }
    const corner = mood === 'tired' ? 0.9455 : 0.9548
    const middle = mood === 'tired' ? 0.9475 : 0.9445
    pen.fillStyle = lip
    pen.beginPath()
    pen.moveTo(-0.053, corner)
    pen.bezierCurveTo(-0.03, 0.9565, -0.014, 0.961, 0, 0.9575)
    pen.bezierCurveTo(0.014, 0.961, 0.03, 0.9565, 0.053, corner)
    pen.bezierCurveTo(0.034, 0.9225, -0.034, 0.9225, -0.053, corner)
    pen.fill()
    pen.fillStyle = 'rgba(240, 168, 146, .55)'
    pen.beginPath()
    pen.ellipse(0, 0.937, 0.024, 0.0052, 0, 0, Math.PI * 2)
    pen.fill()
    this.line(0.0024, '#7d3d30', () => {
      pen.moveTo(-0.0575, corner + (mood === 'tired' ? -0.001 : 0.0015))
      pen.bezierCurveTo(-0.028, middle, -0.012, middle, 0, middle - 0.0005)
      pen.bezierCurveTo(0.012, middle, 0.028, middle, 0.0575, corner + (mood === 'tired' ? -0.001 : 0.0015))
    })
  }
}

/** 号码布:距离最大,下面是比赛名和还剩几天。 */
export function bibTexture({ name, distanceKm, daysLeft }: NonNullable<PersonaLook['bib']>) {
  const { canvas, pen } = canvasOf(384, 288)
  pen.fillStyle = '#fdfdfb'
  pen.beginPath()
  pen.roundRect(4, 4, 376, 280, 14)
  pen.fill()
  pen.fillStyle = '#a3e635'
  pen.fillRect(4, 26, 376, 52)
  pen.textAlign = 'center'
  pen.fillStyle = '#1a2e05'
  const font = (size: number, weight = 700) => `${weight} ${size}px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif`
  let size = 36
  do pen.font = font(size)
  while (pen.measureText(name).width > 340 && --size > 16)
  pen.fillText(name, 192, 64, 350)
  pen.fillStyle = '#111114'
  pen.font = font(120, 800)
  pen.fillText(distanceKm ? `${Math.floor(distanceKm)}K` : 'RUN', 192, 192)
  pen.font = font(38, 600)
  pen.fillStyle = '#545456'
  pen.fillText(daysLeft === null ? '日期待定' : daysLeft === 0 ? '就是今天' : `还有 ${daysLeft} 天`, 192, 254)
  pen.fillStyle = '#c8c8cc'
  for (const x of [22, 362]) for (const y of [16, 272]) { pen.beginPath(); pen.arc(x, y, 6, 0, Math.PI * 2); pen.fill() }
  return textureOf(canvas)
}

export function shadowTexture() {
  const { canvas, pen } = canvasOf(128, 128)
  const fade = pen.createRadialGradient(64, 64, 4, 64, 64, 64)
  fade.addColorStop(0, 'rgba(0,0,0,.34)')
  fade.addColorStop(0.55, 'rgba(0,0,0,.14)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 128, 128)
  return textureOf(canvas)
}
