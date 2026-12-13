// NVR 存储：按路数 / 码率 / 每天小时数 / 保存天数估算录像存储容量与硬盘块数

import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import { sanitizeDecimal, sanitizeInt } from '../../../common/format'
import {
  NVR_PRESETS,
  NVR_RATE_REFS,
  buildRows,
  computeNvr,
  loadNvrDraft,
  saveNvrDraft
} from './lib'

import './index.scss'

const TIPS: string[] = [
  '· 码率用的是「主码流」。录像机实际还会写子码流索引，容量按主码流估算已足够。',
  '· H.265 相比 H.264 在同等画质下码率通常减半，硬盘容量需求也相应减半。',
  '· 移动侦测 / 事件录像不连续写盘，实际占用会明显低于全天连续录像的估算值。',
  '· 计算结果按厂商十进制（1 GB = 1000 MB）折算，系统内按 1024 进制显示会小约 7%。',
  '· 硬盘建议预留 10% - 20% 余量，并考虑 RAID / 热备带来的容量损失。'
]

/** 码率之类的输入上限（超过就交给 lib 报错） */
const MAX_INPUT = '999999'

function parseNum(text: string): number {
  if (text === '') {
    return NaN
  }
  return parseFloat(text)
}

export default function NvrCalc() {
  // 只读一次本地草稿（loadNvrDraft 走同步存储，别每帧调用）
  const [saved] = useState(loadNvrDraft)

  const [camerasText, setCamerasText] = useState(() => saved.cameras)
  const [bitrateText, setBitrateText] = useState(() => saved.bitrate)
  const [hoursText, setHoursText] = useState(() => saved.hours)
  const [daysText, setDaysText] = useState(() => saved.days)

  useEffect(() => {
    saveNvrDraft({ cameras: camerasText, bitrate: bitrateText, hours: hoursText, days: daysText })
  }, [camerasText, bitrateText, hoursText, daysText])

  const result = useMemo(
    () =>
      computeNvr({
        cameras: parseNum(camerasText),
        bitrate: parseNum(bitrateText),
        hours: parseNum(hoursText),
        days: parseNum(daysText)
      }),
    [camerasText, bitrateText, hoursText, daysText]
  )

  const detailRows = useMemo(() => buildRows(result), [result])

  const pickPreset = (index: number) => {
    if (index < 0 || index >= NVR_PRESETS.length) {
      return
    }
    const preset = NVR_PRESETS[index]
    setCamerasText(`${preset.cameras}`)
    setBitrateText(`${preset.bitrate}`)
    setHoursText(`${preset.hours}`)
    setDaysText(`${preset.days}`)
  }

  const reset = () => {
    setCamerasText('4')
    setBitrateText('4')
    setHoursText('24')
    setDaysText('30')
  }

  const copy = (value: string) => {
    if (value === '') {
      return
    }
    Taro.setClipboardData({ data: value })
      .then(() => Taro.showToast({ title: '已复制', icon: 'none' }))
      .catch(() => Taro.showToast({ title: '复制失败', icon: 'none' }))
  }

  return (
    <PageWithMenu>
      <NavBar title='NVR 存储' />
      <View className='container'>
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>录像参数</Text>
            <Text className='head-action' onClick={reset}>
              重置
            </Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>摄像头</Text>
            <Input
              className='input-box'
              type='number'
              maxlength={3}
              placeholder='4'
              value={camerasText}
              onInput={(event) => setCamerasText(sanitizeInt(String(event.detail.value ?? '')).substring(0, 3))}
            />
            <Text className='unit-text'>路</Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>每路码率</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={MAX_INPUT.length}
              placeholder='4'
              value={bitrateText}
              onInput={(event) => setBitrateText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>Mbps</Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>每天录像</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={5}
              placeholder='24'
              value={hoursText}
              onInput={(event) => setHoursText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>小时</Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>保存天数</Text>
            <Input
              className='input-box'
              type='number'
              maxlength={4}
              placeholder='30'
              value={daysText}
              onInput={(event) => setDaysText(sanitizeInt(String(event.detail.value ?? '')).substring(0, 4))}
            />
            <Text className='unit-text'>天</Text>
          </View>

          <Text className='sub-label'>常见配置</Text>
          <View className='chip-wrap'>
            {NVR_PRESETS.map((preset, index) => (
              <View className='chip' key={preset.label} hoverClass='chip-hover' onClick={() => pickPreset(index)}>
                <Text className='chip-text'>{preset.label}</Text>
              </View>
            ))}
          </View>
          <Text className='hint-text'>码率取主码流；移动侦测录像的实际占用会明显低于全天连续录像。</Text>
        </View>

        {result.ok ? (
          <View className='card'>
            <Text className='result-label'>预计总存储需求</Text>
            <Text className='result-value'>{result.totalTBText}</Text>
            <Text className='result-note'>{result.totalGBText}（系统内显示约 {result.totalTiBText}）</Text>

            <View className='stat-row'>
              <View className='stat-cell'>
                <Text className='stat-label'>单路每天</Text>
                <Text className='stat-value'>{result.perCameraPerDayText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>单路总计</Text>
                <Text className='stat-value'>{result.perCameraTotalText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>写入速率</Text>
                <Text className='stat-value stat-value-ok'>{result.writeText}</Text>
              </View>
            </View>

            {detailRows.map((row) => (
              <View className='row' key={row.label} hoverClass='row-hover' onClick={() => copy(row.value)}>
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
            <Text className='hint-text'>点任意一行可复制该行内容。</Text>
          </View>
        ) : (
          <View className='card'>
            <View className='empty-box'>
              <Text className='empty-icon'>🎥</Text>
              <Text className={result.error !== '' ? 'empty-text empty-warn' : 'empty-text'}>
                {result.error !== '' ? result.error : '填写录像参数后自动估算存储容量'}
              </Text>
            </View>
          </View>
        )}

        {result.ok && (
          <View className='card'>
            <Text className='card-title'>计算过程</Text>
            <View className='formula-box'>
              <Text className='formula-line'>{result.stepText1}</Text>
              <Text className='formula-line'>{result.stepText2}</Text>
            </View>
            <Text className='hint-text'>
              单路每天 (GB) = 码率 (Mbps) ÷ 8 × 3600 × 每天小时数 ÷ 1000；总容量再 × 保存天数 × 路数。
            </Text>
          </View>
        )}

        <View className='card'>
          <Text className='card-title'>典型码率参考（主码流）</Text>
          <View className='ref-head'>
            <Text className='ref-col-name'>分辨率</Text>
            <Text className='ref-col'>H.264</Text>
            <Text className='ref-col'>H.265</Text>
          </View>
          {NVR_RATE_REFS.map((ref) => (
            <View className='ref-row' key={ref.name}>
              <Text className='ref-col-name'>{ref.name}</Text>
              <Text className='ref-col'>{ref.h264} Mbps</Text>
              <Text className='ref-col'>{ref.h265} Mbps</Text>
            </View>
          ))}
          <Text className='hint-text'>实际码率取决于画质设置、场景复杂度和编码器厂商策略，可按上表取近似值。</Text>
        </View>

        <View className='card'>
          <Text className='card-title'>说明</Text>
          {TIPS.map((tip) => (
            <Text className='tip-text' key={tip}>
              {tip}
            </Text>
          ))}
        </View>
      </View>
    </PageWithMenu>
  )
}
