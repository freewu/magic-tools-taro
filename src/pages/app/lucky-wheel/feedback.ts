// 震动反馈：taro-rn 的 vibrateShort 用的是 react-native 的 Vibration，各端都能用，
// 不需要按平台拆文件。

import Taro from '@tarojs/taro'

/** 转盘经过扇区 / 出结果时的短震动；关闭或失败都静默 */
export function vibrate(enabled: boolean, type: 'light' | 'medium' | 'heavy' = 'light'): void {
  if (!enabled) {
    return
  }
  try {
    const task = Taro.vibrateShort({ type })
    if (task != null && typeof task.catch === 'function') {
      task.catch(() => {
        // 忽略：部分端不支持或用户在系统里关了
      })
    }
  } catch (err) {
    // 忽略
  }
}
