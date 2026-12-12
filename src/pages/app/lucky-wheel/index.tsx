// 抽奖转盘：canvas 画填满颜色的扇区，奖项可设权重与颜色，中奖记录留在本机
//
// 转动不重排 DOM：小程序 / H5 每帧把角度叠进绘制后重画，RN 端只改 SVG 的 rotation。

import { useEffect, useRef, useState } from 'react'
import { Input, Switch, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'

import {
  BORDER_PRESETS,
  MAX_PRIZES,
  MAX_WEIGHT,
  MIN_WEIGHT,
  SECTOR_PRESETS,
  SOUND_KEY,
  VIBRATE_KEY,
  addRecord,
  appendPrize,
  bumpWeight,
  clearRecords,
  formatRecordTime,
  indexAtPointer,
  loadBorderColor,
  loadFlag,
  loadPrizes,
  loadRecords,
  percentOf,
  pickPrizeIndex,
  prizeFillColor,
  removePrizeAt,
  samplePrizes,
  saveBorderColor,
  saveFlag,
  savePrizes,
  saveRecords,
  setPrizeColor,
  targetAngle
} from './lib'
import type { Prize, WheelRecord } from './lib'
import { WHEEL_AUDIO_SUPPORTED, playTick, playWin, prepareWheelAudio, releaseWheelAudio } from './audio'
import { vibrate } from './feedback'
import { acquireSurface, paintWheel } from './paint'
import type { WheelSurface } from './paint'
import WheelView from './wheel-view'

import './index.scss'

/** RN 端没有 canvas，转盘由 wheel-view.rn.tsx 用 SVG 画，这里不取 canvas 节点 */
const isRN = process.env.TARO_ENV === 'rn'

const CANVAS_ID = 'lucky-wheel-canvas'

/** 转动时长与插值步长（约 25fps） */
const SPIN_DURATION_MS = 3600
const SPIN_TICK_MS = 40

export default function LuckyWheel() {
  const [prizes, setPrizes] = useState<Prize[]>(loadPrizes)
  // 有奖项就停在「抽奖」，否则默认进「设置」（和源项目一致）
  const [tab, setTab] = useState(prizes.length >= 2 ? 0 : 1)
  const [borderColor, setBorderColor] = useState<string>(loadBorderColor)
  const [cursor, setCursor] = useState(-1)
  const [spinning, setSpinning] = useState(false)
  const [angle, setAngle] = useState(0)
  const [resultText, setResultText] = useState('')
  const [records, setRecords] = useState<WheelRecord[]>(loadRecords)
  const [soundOn, setSoundOn] = useState(() => loadFlag(SOUND_KEY))
  const [vibrateOn, setVibrateOn] = useState(() => loadFlag(VIBRATE_KEY))
  const [newName, setNewName] = useState('')
  const [colorIndex, setColorIndex] = useState(-1)
  const [canvasReady, setCanvasReady] = useState(false)

  const surfaceRef = useRef<WheelSurface | null>(null)
  const spinTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const spinningRef = useRef(false)
  const angleRef = useRef(0)
  const prizesRef = useRef(prizes)
  const soundRef = useRef(soundOn)
  const vibrateRef = useRef(vibrateOn)

  const count = prizes.length
  const wheelVisible = count >= 2

  // ------------------------------------------------------------ 状态镜像 / 自动保存

  useEffect(() => {
    prizesRef.current = prizes
    if (cursor >= prizes.length) {
      setCursor(prizes.length - 1)
    }
    if (colorIndex >= prizes.length) {
      setColorIndex(-1)
    }
  }, [prizes])

  useEffect(() => {
    soundRef.current = soundOn
  }, [soundOn])

  useEffect(() => {
    vibrateRef.current = vibrateOn
  }, [vibrateOn])

  useEffect(() => {
    savePrizes(prizes)
  }, [prizes])

  useEffect(() => {
    saveBorderColor(borderColor)
  }, [borderColor])

  useEffect(() => {
    saveRecords(records)
  }, [records])

  useEffect(() => {
    saveFlag(SOUND_KEY, soundOn)
  }, [soundOn])

  useEffect(() => {
    saveFlag(VIBRATE_KEY, vibrateOn)
  }, [vibrateOn])

  // ------------------------------------------------------------ 画布

  // 画布只在「盘面显示出来」时才有布局尺寸（设置页 / 空状态里量到 0x0），
  // 所以跟着可见性取节点；拿到后一直复用（页签切换不销毁 canvas）。
  useEffect(() => {
    if (isRN || !wheelVisible || tab !== 0 || surfaceRef.current != null) {
      return
    }
    let cancelled = false
    acquireSurface(CANVAS_ID).then((surface) => {
      if (cancelled || surface == null) {
        return
      }
      surfaceRef.current = surface
      setCanvasReady(true)
      paintWheel(surface, prizesRef.current, borderColor, angleRef.current)
    })
    return () => {
      cancelled = true
    }
  }, [wheelVisible, tab])

  useEffect(() => {
    return () => {
      surfaceRef.current = null
    }
  }, [])

  // 奖项 / 边框色 / 旋转角任一变化都重画（转动时就是每帧一次）
  useEffect(() => {
    const surface = surfaceRef.current
    if (surface == null) {
      return
    }
    paintWheel(surface, prizes, borderColor, angle)
  }, [canvasReady, prizes, borderColor, angle])

  // ------------------------------------------------------------ 音效

  useEffect(() => {
    prepareWheelAudio()
    return () => {
      if (spinTimerRef.current != null) {
        clearInterval(spinTimerRef.current)
        spinTimerRef.current = null
      }
      spinningRef.current = false
      releaseWheelAudio()
    }
  }, [])

  // ------------------------------------------------------------ 转动

  const stopSpin = () => {
    if (spinTimerRef.current != null) {
      clearInterval(spinTimerRef.current)
      spinTimerRef.current = null
    }
    spinningRef.current = false
    setSpinning(false)
  }

  const onSpin = () => {
    if (spinningRef.current) {
      return
    }
    const list = prizesRef.current
    if (list.length < 2) {
      Taro.showToast({ title: '至少添加 2 个奖项', icon: 'none' })
      return
    }
    stopSpin()
    spinningRef.current = true
    setSpinning(true)
    setResultText('')
    setColorIndex(-1)

    // 按权重抽：权重越大越容易中
    const target = pickPrizeIndex(list)
    const from = angleRef.current
    const end = targetAngle(from, target, list.length, list.length > 8 ? 5 : 4)
    const startedAt = Date.now()
    let tickCursor = indexAtPointer(list.length, from)

    spinTimerRef.current = setInterval(() => {
      let t = (Date.now() - startedAt) / SPIN_DURATION_MS
      if (t > 1) {
        t = 1
      }
      // 先快后慢：末段速度接近 0，停下来时正好压在指针下
      const eased = 1 - (1 - t) * (1 - t) * (1 - t)
      const next = from + (end - from) * eased
      angleRef.current = next
      setAngle(next)

      // 指针换了扇区就「哒」一声，转速慢下来时声音也跟着稀
      const live = prizesRef.current
      if (live.length >= 2) {
        const now = indexAtPointer(live.length, next)
        setCursor(now)
        if (now !== tickCursor) {
          tickCursor = now
          playTick(soundRef.current)
        }
      }

      if (t >= 1) {
        stopSpin()
        // 停下后把角度归一化到 0~360，避免多次抽奖后角度无限变大
        const settled = end % 360
        angleRef.current = settled
        setAngle(settled)
        // 转动过程中奖项可能被改过，中奖项还在才算有效
        const won = target >= 0 && target < live.length ? live[target].name : ''
        if (won !== '') {
          setCursor(target)
          setResultText('🎉 ' + won)
          setRecords((prev) => addRecord(prev, won))
          playWin(soundRef.current)
          vibrate(vibrateRef.current)
        }
      }
    }, SPIN_TICK_MS)
  }

  // ------------------------------------------------------------ 奖池编辑

  const onAddPrize = () => {
    const name = newName.trim()
    if (name === '') {
      Taro.showToast({ title: '先输入奖项名称', icon: 'none' })
      return
    }
    if (count >= MAX_PRIZES) {
      Taro.showToast({ title: `最多 ${MAX_PRIZES} 个奖项`, icon: 'none' })
      return
    }
    const next = appendPrize(prizes, name)
    if (next.length === count) {
      Taro.showToast({ title: '这个奖项已经有了', icon: 'none' })
      return
    }
    setPrizes(next)
    setNewName('')
    setResultText('')
    // 加满 2 个就直接切到抽奖页，省得再点一次
    if (next.length >= 2 && tab === 1) {
      setTab(0)
    }
  }

  const onRemovePrize = (index: number) => {
    if (spinningRef.current) {
      Taro.showToast({ title: '转动中不能改奖池', icon: 'none' })
      return
    }
    setPrizes(removePrizeAt(prizes, index))
    setResultText('')
    if (colorIndex === index) {
      setColorIndex(-1)
    }
  }

  const onChangeWeight = (index: number, delta: number) => {
    const current = prizes[index]
    if (current == null) {
      return
    }
    const limit = delta > 0 ? MAX_WEIGHT : MIN_WEIGHT
    if (delta > 0 ? current.weight >= limit : current.weight <= limit) {
      Taro.showToast({ title: `权重范围 ${MIN_WEIGHT}–${MAX_WEIGHT}`, icon: 'none' })
      return
    }
    setPrizes(bumpWeight(prizes, index, delta))
  }

  const onPickPrizeColor = (index: number, color: string) => {
    setPrizes(setPrizeColor(prizes, index, color))
  }

  const onToggleColorPanel = (index: number) => {
    setColorIndex(colorIndex === index ? -1 : index)
  }

  const onFillSample = () => {
    if (spinningRef.current) {
      Taro.showToast({ title: '转动中不能改奖池', icon: 'none' })
      return
    }
    setPrizes(samplePrizes())
    setColorIndex(-1)
    setResultText('')
  }

  const onClearPrizes = () => {
    if (spinningRef.current) {
      Taro.showToast({ title: '转动中不能改奖池', icon: 'none' })
      return
    }
    setPrizes([])
    setCursor(-1)
    setColorIndex(-1)
    setResultText('')
  }

  const onSoundChange = (event) => {
    const checked = Boolean(event.detail.value)
    setSoundOn(checked)
    saveFlag(SOUND_KEY, checked)
    if (checked) {
      playTick(true)
    }
  }

  const onVibrateChange = (event) => {
    const checked = Boolean(event.detail.value)
    setVibrateOn(checked)
    saveFlag(VIBRATE_KEY, checked)
    if (checked) {
      vibrate(true)
    }
  }

  const onClearRecords = () => {
    setRecords(clearRecords())
  }

  const onSwitchTab = (index: number) => {
    if (tab === index) {
      return
    }
    setTab(index)
    if (index === 1) {
      setColorIndex(-1)
    }
  }

  // ------------------------------------------------------------ 渲染

  return (
    <PageWithMenu>
      <NavBar title='抽奖转盘' />
      <View className='wheel-shell'>
        <View className='container'>
          {/* 抽奖 */}
          <View className={tab === 0 ? '' : 'panel-hidden'}>
            <View className='card wheel-card'>
              {/* canvas 一旦挂载就不再销毁（重建后取不到上下文），所以空状态用 display:none 切换 */}
              <View className={wheelVisible ? 'wheel-stage' : 'wheel-stage wheel-stage-hidden'}>
                <WheelView canvasId={CANVAS_ID} prizes={prizes} borderColor={borderColor} angle={angle} />
                <View className='wheel-hub' hoverClass='wheel-hub-hover' onClick={onSpin}>
                  <Text className='wheel-hub-text'>{spinning ? '转动中' : '开始'}</Text>
                </View>
                <Text className='wheel-pointer' style={{ color: borderColor }}>
                  ▼
                </Text>
              </View>

              {!wheelVisible && (
                <View className='wheel-empty'>
                  <Text className='empty-title'>还没有奖项</Text>
                  <Text className='empty-text'>先去右侧「设置」里添加奖项，至少 2 项才能抽奖</Text>
                  <View className='btn' hoverClass='btn-hover' onClick={() => onSwitchTab(1)}>
                    <Text className='btn-text'>去设置</Text>
                  </View>
                </View>
              )}

              {resultText !== '' ? (
                <Text className='result-title'>{resultText}</Text>
              ) : (
                <Text className='result-sub'>
                  {wheelVisible ? '点中间的「开始」，转盘就会转起来' : '添加奖项后开始抽奖'}
                </Text>
              )}
            </View>

            <View className='card'>
              <View className='card-head'>
                <Text className='card-title'>中奖记录</Text>
                <Text className='card-count'>最近 {records.length} 条</Text>
              </View>
              {records.map((item) => (
                <View className='record-row' key={`${item.time}-${item.name}`}>
                  <Text className='record-name'>{item.name}</Text>
                  <Text className='record-time'>{formatRecordTime(item.time)}</Text>
                </View>
              ))}
              {records.length === 0 && (
                <Text className='hint-text'>还没有中奖记录，点「开始」转一把</Text>
              )}
              {records.length > 0 && (
                <View className='chips'>
                  <View className='chip' hoverClass='chip-hover' onClick={onClearRecords}>
                    <Text className='chip-text'>清空记录</Text>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* 设置 */}
          <View className={tab === 1 ? '' : 'panel-hidden'}>
            <View className='card'>
              <View className='card-head'>
                <Text className='card-title'>奖池</Text>
                <Text className='card-count'>
                  共 {count} / {MAX_PRIZES} 项
                </Text>
              </View>

              {prizes.map((prize, index) => (
                <View className='prize-item' key={`${prize.name}-${index}`}>
                  <View className={index === cursor ? 'prize-row prize-row-active' : 'prize-row'}>
                    {/* 色点：点一下展开该行的配色板 */}
                    <View
                      className='prize-color'
                      style={{ backgroundColor: prizeFillColor(prize, index, count) }}
                      onClick={() => onToggleColorPanel(index)}
                    />
                    <Text className='prize-name'>{prize.name}</Text>
                    <View className='stepper'>
                      <View
                        className='step-btn'
                        hoverClass='step-btn-hover'
                        onClick={() => onChangeWeight(index, -1)}
                      >
                        <Text className='step-btn-text'>−</Text>
                      </View>
                      <Text className='step-value'>{prize.weight}</Text>
                      <View
                        className='step-btn'
                        hoverClass='step-btn-hover'
                        onClick={() => onChangeWeight(index, 1)}
                      >
                        <Text className='step-btn-text'>+</Text>
                      </View>
                    </View>
                    <Text className='prize-percent'>{percentOf(prizes, index)}</Text>
                    <View
                      className='del-btn'
                      hoverClass='del-btn-hover'
                      onClick={() => onRemovePrize(index)}
                    >
                      <Text className='del-btn-text'>×</Text>
                    </View>
                  </View>

                  {colorIndex === index && (
                    <View className='color-panel'>
                      {SECTOR_PRESETS.map((color) => (
                        <View
                          key={color}
                          className={prize.color === color ? 'swatch swatch-active' : 'swatch'}
                          style={{ backgroundColor: color }}
                          onClick={() => onPickPrizeColor(index, color)}
                        />
                      ))}
                      <View
                        className={
                          prize.color === '' ? 'swatch swatch-empty swatch-active' : 'swatch swatch-empty'
                        }
                        onClick={() => onPickPrizeColor(index, '')}
                      >
                        <Text className='swatch-empty-text'>默认</Text>
                      </View>
                    </View>
                  )}
                </View>
              ))}

              {count === 0 && <Text className='hint-text'>还没有奖项，先在下面添加，至少 2 项</Text>}

              {/* 添加奖项 */}
              <View className='add-row'>
                <Input
                  className='add-input'
                  value={newName}
                  maxlength={20}
                  confirmType='done'
                  placeholder='输入奖项名，如「100 积分」'
                  placeholderClass='add-placeholder'
                  onInput={(event) => setNewName(String(event.detail.value ?? ''))}
                  onConfirm={onAddPrize}
                />
                <View className='add-btn' hoverClass='add-btn-hover' onClick={onAddPrize}>
                  <Text className='add-btn-text'>添加</Text>
                </View>
              </View>
              <View className='chips'>
                <View className='chip' hoverClass='chip-hover' onClick={onFillSample}>
                  <Text className='chip-text'>填入示例</Text>
                </View>
                <View className='chip' hoverClass='chip-hover' onClick={onClearPrizes}>
                  <Text className='chip-text'>清空</Text>
                </View>
              </View>
              <Text className='tip-text'>
                权重 {MIN_WEIGHT}~{MAX_WEIGHT}，越大中奖概率越高（右侧是实时概率）；点左侧色点可改扇区颜色。
              </Text>
            </View>

            <View className='card'>
              <View className='card-head'>
                <Text className='card-title'>外观与体验</Text>
              </View>
              <View className='setting-row'>
                <Text className='setting-label'>边框颜色</Text>
                <View className='swatches'>
                  {BORDER_PRESETS.map((color) => (
                    <View
                      key={color}
                      className={borderColor === color ? 'swatch swatch-active' : 'swatch'}
                      style={{ backgroundColor: color }}
                      onClick={() => setBorderColor(color)}
                    />
                  ))}
                </View>
              </View>
              <View className='setting-row'>
                <Text className='setting-label'>转动音效</Text>
                {WHEEL_AUDIO_SUPPORTED ? (
                  <Switch className='setting-switch' checked={soundOn} color='#007AFF' onChange={onSoundChange} />
                ) : (
                  <Text className='setting-disabled'>Android 端暂不支持</Text>
                )}
              </View>
              <View className='setting-row'>
                <Text className='setting-label'>中奖震动</Text>
                <Switch
                  className='setting-switch'
                  checked={vibrateOn}
                  color='#007AFF'
                  onChange={onVibrateChange}
                />
              </View>
              <Text className='tip-text'>
                奖项、颜色与开关都会自动保存在本机，下次打开仍在。
                {WHEEL_AUDIO_SUPPORTED ? '' : '（Android 端播放音效需要额外原生模块，暂只保留震动）'}
              </Text>
            </View>

            <View className='card'>
              <View className='btn' hoverClass='btn-hover' onClick={() => onSwitchTab(0)}>
                <Text className='btn-text'>保存并去抽奖</Text>
              </View>
            </View>
          </View>
        </View>

        {/* 右侧贴边页签：抽奖 / 设置 */}
        <View className='side-tabs'>
          <View
            className={tab === 0 ? 'side-tab side-tab-active' : 'side-tab'}
            hoverClass='side-tab-hover'
            onClick={() => onSwitchTab(0)}
          >
            <Text className={tab === 0 ? 'side-tab-text side-tab-text-active' : 'side-tab-text'}>抽</Text>
            <Text className={tab === 0 ? 'side-tab-text side-tab-text-active' : 'side-tab-text'}>奖</Text>
          </View>
          <View
            className={tab === 1 ? 'side-tab side-tab-active' : 'side-tab'}
            hoverClass='side-tab-hover'
            onClick={() => onSwitchTab(1)}
          >
            <Text className={tab === 1 ? 'side-tab-text side-tab-text-active' : 'side-tab-text'}>设</Text>
            <Text className={tab === 1 ? 'side-tab-text side-tab-text-active' : 'side-tab-text'}>置</Text>
          </View>
        </View>
      </View>
    </PageWithMenu>
  )
}
