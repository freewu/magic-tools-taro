// RN 端的绘制占位：Android 上没有 canvas（@tarojs/components-rn 与 taro-rn 都没有
// canvas 节点能力，canvasToTempFilePath 一类 API 还依赖未安装的原生模块），
// 转盘改由 wheel-view.rn.tsx 用 react-native-svg 直接画，因此这里的 canvas 通路整体空转。

import type { Prize } from './lib'

/** 一块已经准备好的画布（RN 端永远拿不到） */
export type WheelSurface = {
  size: number
}

export function acquireSurface(_canvasId: string): Promise<WheelSurface | null> {
  return Promise.resolve(null)
}

export function paintWheel(
  _surface: WheelSurface,
  _prizes: Prize[],
  _borderColor: string,
  _angle: number
): void {
  // RN 端不画 canvas，忽略
}
