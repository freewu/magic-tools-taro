// 转盘（RN 端）：Android 上没有 canvas，用 react-native-svg 画同一套扇区几何。
//
// - 静态盘面（扇区 + 外圈 + 文字）用 memo 缓存，只有奖项 / 边框色变化才重算；
// - 每帧的旋转交给外层 View 的 transform，避免 25fps 重建几十个节点。

import { memo, useMemo } from 'react'
import { View } from '@tarojs/components'
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg'

import {
  TEXT_COLOR,
  WHEEL_R,
  WHEEL_RIM,
  labelFontSize,
  labelPointOf,
  prizeFillColor,
  sectorPathOf,
  textRadius
} from './lib'
import type { Prize } from './lib'

/** 盘面边长（px）：小程序 / H5 是 540rpx，RN 端 1rpx = 0.5px */
const WHEEL_PX = 270

const Graphic = memo(function Graphic({
  prizes,
  borderColor
}: {
  prizes: Prize[]
  borderColor: string
}) {
  const count = prizes.length
  const c = WHEEL_PX / 2
  const k = c / WHEEL_R
  if (count < 2) {
    return <Svg width={WHEEL_PX} height={WHEEL_PX} />
  }
  const step = 360 / count
  const font = Math.round(labelFontSize(prizes, count) * k)
  const mid = textRadius() * k
  const lineWidth = Math.max(1, 2 * k)
  const rimWidth = WHEEL_RIM * k
  return (
    <Svg width={WHEEL_PX} height={WHEEL_PX}>
      {prizes.map((prize, index) => (
        <Path
          key={`sector-${index}`}
          d={sectorPathOf(c, c, c, index * step, (index + 1) * step)}
          fill={prizeFillColor(prize, index, count)}
          stroke={borderColor}
          strokeWidth={lineWidth}
        />
      ))}
      <Circle
        cx={c}
        cy={c}
        r={c - rimWidth / 2}
        stroke={borderColor}
        strokeWidth={rimWidth}
        fill='none'
      />
      {prizes.map((prize, index) => {
        const point = labelPointOf(c, c, index, count, mid, 0)
        return (
          <SvgText
            key={`label-${index}`}
            x={point.x}
            y={point.y}
            fill={TEXT_COLOR}
            fontSize={font}
            textAnchor='middle'
            alignmentBaseline='middle'
            transform={`rotate(${point.rotate} ${point.x} ${point.y})`}
          >
            {prize.name}
          </SvgText>
        )
      })}
    </Svg>
  )
})

type Props = {
  canvasId: string
  prizes: Prize[]
  borderColor: string
  angle: number
}

export default function WheelView({ prizes, borderColor, angle }: Props) {
  // 盘面只在奖项 / 边框色变化时重建，转动只是外层 G 的 rotation 在一次帧里改一个数值
  const wheel = useMemo(
    () => <Graphic prizes={prizes} borderColor={borderColor} />,
    [prizes, borderColor]
  )
  return (
    <View className='wheel-canvas'>
      <Svg width={WHEEL_PX} height={WHEEL_PX}>
        <G rotation={angle} origin={`${WHEEL_PX / 2}, ${WHEEL_PX / 2}`}>
          {wheel}
        </G>
      </Svg>
    </View>
  )
}
