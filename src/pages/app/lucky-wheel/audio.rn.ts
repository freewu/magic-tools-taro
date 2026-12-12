// 转盘音效（RN 端）：taro-rn 的 createInnerAudioContext 走 expo-av，本仓库没装
// （装上还要改 Android 原生工程），所以 Android 端直接静音，页面按
// WHEEL_AUDIO_SUPPORTED 给出提示，触摸震动仍然可用。

/** Android 端暂不支持播放音效 */
export const WHEEL_AUDIO_SUPPORTED = false

export function prepareWheelAudio(): void {
  // 空实现
}

export function playTick(_enabled: boolean): void {
  // 空实现
}

export function playWin(_enabled: boolean): void {
  // 空实现
}

export function releaseWheelAudio(): void {
  // 空实现
}
