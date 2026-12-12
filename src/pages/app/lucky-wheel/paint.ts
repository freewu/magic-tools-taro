// 转盘绘制（小程序 / H5）：用 canvas 画填满颜色的扇区 + 边框色外圈 + 沿半径的文字。
//
// 转动不靠 CSS transform（小程序 canvas 是原生组件，transform 不可靠），
// 而是每帧把旋转角叠加进绘制角度后重画一遍——720rpx 的盘面画十来个扇区，够快。
//
// RN 端没有 canvas，对应实现见 paint.rn.ts（react-native-svg 画同一套几何）。

import Taro from '@tarojs/taro'

import {
  TEXT_COLOR,
  WHEEL_R,
  WHEEL_RIM,
  labelFontSize,
  prizeFillColor,
  sectorAngle,
  sectorCenter,
  textMaxWidth,
  textRadius
} from './lib'
import type { Prize } from './lib'

/** canvas 节点在两端的最小公共能力（H5 是 HTMLCanvasElement，小程序是 canvas node） */
type CanvasNode = {
  width: number
  height: number
  getContext: (type: string) => Context2D | null
}

type Context2D = {
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  font: string
  textAlign: string
  textBaseline: string
  clearRect: (x: number, y: number, w: number, h: number) => void
  beginPath: () => void
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  arc: (x: number, y: number, r: number, start: number, end: number) => void
  closePath: () => void
  fill: () => void
  stroke: () => void
  save: () => void
  restore: () => void
  translate: (x: number, y: number) => void
  rotate: (rad: number) => void
  scale: (x: number, y: number) => void
  fillText: (text: string, x: number, y: number, maxWidth?: number) => void
}

/** 一块已经准备好的画布：节点 + 上下文 + CSS 边长 */
export type WheelSurface = {
  node: CanvasNode
  ctx: Context2D
  /** CSS 像素边长（正方形） */
  size: number
  /** 位图是否已按 dpr 放大（dpr 缩放只需做一次） */
  scaled: boolean
}

const DEG = Math.PI / 180

/** 取 canvas 的 2d 节点和它在 CSS 里的边长；节点还没挂载好时重试几次 */
function queryCanvas(
  canvasId: string,
  retries: number
): Promise<{ node: CanvasNode; size: number } | null> {
  return new Promise((resolve) => {
    const query = Taro.createSelectorQuery()
    // node 和 size 要分两次查：H5 端 fields({node:true}) 会提前返回，不带宽度
    query.select(`#${canvasId}`).fields({ node: true })
    query.select(`#${canvasId}`).fields({ size: true })
    query.exec((res) => {
      const nodeRes = res && res[0] ? (res[0] as { node?: unknown }) : null
      const sizeRes = res && res[1] ? (res[1] as { width?: number; height?: number }) : null
      const node = nodeRes != null && nodeRes.node != null ? (nodeRes.node as CanvasNode) : null
      let layoutWidth = sizeRes != null && typeof sizeRes.width === 'number' ? sizeRes.width : 0
      if (layoutWidth <= 0 && typeof node !== 'undefined' && node != null) {
        // 部分端（H5）拿到的就是 DOM canvas，可以直接量
        const dom = node as unknown as { getBoundingClientRect?: () => { width: number } }
        if (typeof dom.getBoundingClientRect === 'function') {
          layoutWidth = dom.getBoundingClientRect().width
        }
      }
      if (node != null && layoutWidth > 0) {
        resolve({ node, size: layoutWidth })
        return
      }
      if (retries <= 0) {
        resolve(null)
        return
      }
      setTimeout(() => {
        queryCanvas(canvasId, retries - 1).then(resolve)
      }, 100)
    })
  })
}

/** 拿到可绘制的画布（按 dpr 设置位图尺寸，只设一次以保住上下文状态） */
export async function acquireSurface(canvasId: string): Promise<WheelSurface | null> {
  const found = await queryCanvas(canvasId, 20)
  if (found == null) {
    return null
  }
  const ctx = found.node.getContext('2d')
  if (ctx == null) {
    return null
  }
  let dpr = 1
  try {
    dpr = Taro.getSystemInfoSync().pixelRatio || 1
    if (dpr < 1) {
      dpr = 1
    }
  } catch (e) {
    dpr = 1
  }
  const pxSize = Math.round(found.size * dpr)
  if (found.node.width !== pxSize || found.node.height !== pxSize) {
    // 重设位图尺寸会清空内容并重置变换，所以缩放也要跟着重来
    found.node.width = pxSize
    found.node.height = pxSize
    ctx.scale(dpr, dpr)
  }
  return { node: found.node, ctx, size: found.size, scaled: true }
}

/** 把整张转盘画出来：angle 是当前旋转角（顺时针，度） */
export function paintWheel(
  surface: WheelSurface,
  prizes: Prize[],
  borderColor: string,
  angle: number
): void {
  const { ctx, size } = surface
  const r = size / 2
  // rpx 设计稿 → CSS 像素的缩放比
  const k = r / WHEEL_R
  const count = prizes.length

  ctx.clearRect(0, 0, size, size)
  if (count < 2) {
    return
  }

  const step = sectorAngle(count)

  // 扇区：整块铺满颜色；描边带出扇区分割线（相邻扇区共用一条）
  ctx.lineWidth = Math.max(1, 2 * k)
  ctx.strokeStyle = borderColor
  for (let i = 0; i < count; i++) {
    const start = (i * step + angle - 90) * DEG
    const end = ((i + 1) * step + angle - 90) * DEG
    ctx.beginPath()
    ctx.moveTo(r, r)
    ctx.arc(r, r, r, start, end)
    ctx.closePath()
    ctx.fillStyle = prizeFillColor(prizes[i], i, count)
    ctx.fill()
    ctx.stroke()
  }

  // 外圈：边框色圆环，压在半径上（内侧不漏色）
  ctx.beginPath()
  ctx.arc(r, r, r - (WHEEL_RIM * k) / 2, 0, Math.PI * 2)
  ctx.lineWidth = WHEEL_RIM * k
  ctx.strokeStyle = borderColor
  ctx.stroke()

  // 文字：沿半径方向排布，从圆心向外读
  const font = Math.round(labelFontSize(prizes, count) * k)
  const mid = textRadius() * k
  const maxWidth = textMaxWidth() * k
  ctx.fillStyle = TEXT_COLOR
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${font}px sans-serif`
  for (let i = 0; i < count; i++) {
    ctx.save()
    ctx.translate(r, r)
    ctx.rotate((sectorCenter(i, count) + angle - 90) * DEG)
    ctx.fillText(prizes[i].name, mid, 0, maxWidth)
    ctx.restore()
  }
}
