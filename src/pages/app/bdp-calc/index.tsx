// 带宽时延积：带宽 × RTT 算 BDP，给出字节 / KB / MB / GB 折算与 TCP 窗口下限建议

import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import { sanitizeDecimal } from '../../../common/format'
import {
  BDP_BANDWIDTH_REFS,
  BDP_PRESETS,
  BDP_RTT_REFS,
  BDP_UNITS,
  bdpUnitIndexOf,
  buildRows,
  computeBdp,
  loadBdpDraft,
  saveBdpDraft
} from './lib'
import './index.scss'
const TIPS: string[] = [
  '· 带宽时延积描述「管道里同时在途的比特数」，是被忽略得最厉害的容量：100 Mbit/s × 40 ms 就有 50 万字节在路上。',
  '· 要想跑满高速长肥链路（LFN），TCP 窗口至少要不小于 BDP，否则吞吐量被窗口 ÷ RTT 卡住，与应用无关。',
  '· 千字节 / 兆字节按 1024 进制折算，而带宽按十进制（1 Mbit/s = 1,000,000 bit/s），所以两者不能直接相乘取整。',
  '· 卫星链路 RTT 常达 500 ms 以上，BDP 会非常大，通常需要窗口缩放（Window Scaling）或 BBR 这类拥塞控制才跑得动。',
  '· 这里算的是单条连接的窗口下限；多连接并发会把可用带宽分走，实际每连接需求按并发数折算。'
]

/** 留空交给 lib 判断（空值会提示「带宽需大于 0」） */
function parseNum(text: string): number {
  if (text === '') {
    return NaN
  }
  return parseFloat(text)
}

export default function BdpCalc() {
  // 只读一次本地草稿（loadBdpDraft 走同步存储，别每帧调用）
  const [saved] = useState(loadBdpDraft)

  const [bandwidthText, setBandwidthText] = useState(() => saved.bandwidth)
  const [rttText, setRttText] = useState(() => saved.rtt)
  const [unitIndex, setUnitIndex] = useState(() => bdpUnitIndexOf(saved.unit))

  const unitCode = BDP_UNITS[unitIndex].code

  useEffect(() => {
    saveBdpDraft({ bandwidth: bandwidthText, unit: unitCode, rtt: rttText })
  }, [bandwidthText, rttText, unitCode])

  const result = useMemo(
    () => computeBdp({ bandwidth: parseNum(bandwidthText), unit: unitCode, rttMs: parseNum(rttText) }),
    [bandwidthText, rttText, unitCode]
  )

  const detailRows = useMemo(() => buildRows(result), [result])

  const pickUnit = (index: number) => {
    if (index < 0 || index >= BDP_UNITS.length) {
      return
    }
    setUnitIndex(index)
  }

  const pickPreset = (index: number) => {
    if (index < 0 || index >= BDP_PRESETS.length) {
      return
    }
    const preset = BDP_PRESETS[index]
    setBandwidthText(`${preset.bandwidth}`)
    setUnitIndex(bdpUnitIndexOf(preset.unit))
    setRttText(`${preset.rtt}`)
  }

  const reset = () => {
    setBandwidthText('100')
    setUnitIndex(bdpUnitIndexOf('Mbit/s'))
    setRttText('40')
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
      <NavBar title='带宽时延积' />
      <View className='container'>
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>链路参数</Text>
            <Text className='head-action' onClick={reset}>
              重置
            </Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>带宽</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={10}
              placeholder='100'
              value={bandwidthText}
              onInput={(event) => setBandwidthText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>{unitCode}</Text>
          </View>

          <View className='chip-wrap chip-wrap-tight'>
            {BDP_UNITS.map((u, index) => (
              <View
                className={index === unitIndex ? 'chip chip-small chip-active' : 'chip chip-small'}
                key={u.code}
                hoverClass='chip-hover'
                onClick={() => pickUnit(index)}
              >
                <Text className={index === unitIndex ? 'chip-text chip-text-active' : 'chip-text'}>{u.label}</Text>
              </View>
            ))}
          </View>

          <View className='field-row'>
            <Text className='field-label'>往返时延</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={8}
              placeholder='40'
              value={rttText}
              onInput={(event) => setRttText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>ms（RTT）</Text>
          </View>

          <Text className='sub-label'>快速示例</Text>
          <View className='chip-wrap'>
            {BDP_PRESETS.map((preset, index) => (
              <View className='chip' key={preset.label} hoverClass='chip-hover' onClick={() => pickPreset(index)}>
                <Text className='chip-text'>{preset.label}</Text>
              </View>
            ))}
          </View>
          <Text className='hint-text'>
            带宽按 bit/s 计算（100 Mbit/s = 100,000,000 bit/s），往返时延即 RTT，不是单向延迟。
          </Text>
        </View>

        {result.ok ? (
          <View className='card'>
            <Text className='result-label'>带宽时延积（BDP）</Text>
            <Text className='result-value'>{result.bitsText}</Text>
            <Text className='result-note'>比特 · {result.bandwidthText}</Text>

            <View className='stat-row'>
              <View className='stat-cell'>
                <Text className='stat-label'>字节</Text>
                <Text className='stat-value'>{result.bytesText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>千字节</Text>
                <Text className='stat-value'>{result.kilobytesText} KB</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>兆字节</Text>
                <Text className='stat-value'>{result.megabytesText} MB</Text>
              </View>
            </View>

            <View className='tip-box'>
              <Text className='tip-title'>TCP 窗口建议</Text>
              <Text className='tip-body'>{result.suggestionText}</Text>
            </View>

            {detailRows.map((row) => (
              <View className='row' key={row.label} hoverClass='row-hover' onClick={() => copy(row.value)}>
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
            <Text className='hint-text'>点任意一行可复制。</Text>
          </View>
        ) : (
          <View className='card'>
            <View className='empty-box'>
              <Text className='empty-icon'>⚡</Text>
              <Text className={result.error !== '' ? 'empty-text empty-warn' : 'empty-text'}>
                {result.error !== '' ? result.error : '填写带宽与往返时延后自动计算'}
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
              <Text className='formula-line'>{result.stepText3}</Text>
            </View>
            <Text className='hint-text'>
              BDP (bit) = 带宽 (bit/s) × RTT (ms) ÷ 1000；换算成字节再 ÷ 8。接收窗口小于 BDP 时，吞吐量上限 = 窗口 ÷
              RTT，链路再快也跑不满。
            </Text>
          </View>
        )}

        <View className='card'>
          <Text className='card-title'>典型 RTT 参考值</Text>
          {BDP_RTT_REFS.map((ref) => (
            <View className='row' key={ref.name}>
              <View className='ref-cell'>
                <Text className='ref-name'>{ref.name}</Text>
                <Text className='ref-note'>{ref.note}</Text>
              </View>
              <Text className='ref-value'>{ref.value}</Text>
            </View>
          ))}
        </View>

        <View className='card'>
          <Text className='card-title'>典型带宽参考值</Text>
          {BDP_BANDWIDTH_REFS.map((ref) => (
            <View className='row' key={ref.name}>
              <View className='ref-cell'>
                <Text className='ref-name'>{ref.name}</Text>
                <Text className='ref-note'>{ref.note}</Text>
              </View>
              <Text className='ref-value'>{ref.value}</Text>
            </View>
          ))}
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
