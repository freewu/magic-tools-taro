// 转盘音效（小程序 / H5）：转动时每经过一个扇区响一声滴答，停下时放胜利音。
//
// 两个 wav 由 scripts/gen-wheel-audio.py 生成，走静态资源（不要内联 base64：
// config/index.ts 里 mediaUrlLoaderOption limit: true 就是为了这件事）。
// 播放失败一律静默忽略——没声音不能影响抽奖。
//
// RN 端见 audio.rn.ts：taro-rn 的 createInnerAudioContext 依赖未安装的 expo-av。

import Taro from '@tarojs/taro'

import tickSource from '../../../static/audio/tick.wav'
import winSource from '../../../static/audio/win.wav'

/** 当前端是否支持播放音效（页面据此决定要不要显示音效开关的说明） */
export const WHEEL_AUDIO_SUPPORTED = true

let tickAudio: Taro.InnerAudioContext | null = null
let winAudio: Taro.InnerAudioContext | null = null

function createPlayer(source: string): Taro.InnerAudioContext | null {
  try {
    const player = Taro.createInnerAudioContext()
    player.src = source
    player.autoplay = false
    // 安卓上音量偏小，稍微给一点
    player.volume = 1
    player.onError(() => {
      // 文件缺失 / 解码失败：静默
    })
    return player
  } catch (err) {
    return null
  }
}

/** 预热播放器：首次点击前调用，避免第一次转动的声音延迟 */
export function prepareWheelAudio(): void {
  if (tickAudio == null) {
    tickAudio = createPlayer(tickSource)
  }
  if (winAudio == null) {
    winAudio = createPlayer(winSource)
  }
}

/** 扇区切换的滴答声：每次都从头播（wav 只有 30ms） */
export function playTick(enabled: boolean): void {
  if (!enabled) {
    return
  }
  prepareWheelAudio()
  if (tickAudio == null) {
    return
  }
  try {
    tickAudio.stop()
    tickAudio.play()
  } catch (err) {
    // 忽略
  }
}

/** 中奖音效 */
export function playWin(enabled: boolean): void {
  if (!enabled) {
    return
  }
  prepareWheelAudio()
  if (winAudio == null) {
    return
  }
  try {
    winAudio.stop()
    winAudio.play()
  } catch (err) {
    // 忽略
  }
}

/** 离开页面时释放播放器 */
export function releaseWheelAudio(): void {
  if (tickAudio != null) {
    try {
      tickAudio.stop()
      tickAudio.destroy()
    } catch (err) {
      // 忽略
    }
    tickAudio = null
  }
  if (winAudio != null) {
    try {
      winAudio.stop()
      winAudio.destroy()
    } catch (err) {
      // 忽略
    }
    winAudio = null
  }
}
