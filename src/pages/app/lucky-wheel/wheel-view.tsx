// 转盘画布（小程序 / H5）：canvas 常驻挂载，绘制由 paint.ts 一次性画好整张盘面。
//
// 单独抽成组件是为了让 RN 端换成 wheel-view.rn.tsx：
// @tarojs/components-rn 里没有 Canvas，直接 import 会让 Metro 解析失败。

import { Canvas } from '@tarojs/components'

import type { Prize } from './lib'

type Props = {
  /** 画布 id：取 canvas node 时用 */
  canvasId: string
  /** 以下三项只在 RN 端（SVG）使用，这里由 paint.ts 直接绘制 */
  prizes: Prize[]
  borderColor: string
  angle: number
}

export default function WheelView({ canvasId }: Props) {
  return <Canvas className='wheel-canvas' id={canvasId} canvasId={canvasId} type='2d' />
}
