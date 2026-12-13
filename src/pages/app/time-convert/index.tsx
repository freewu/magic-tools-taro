// 时间转换：时间戳 / 日期字符串 ⇄ 各种时间格式（含卫星导航与天文时间系统）

import { useEffect, useMemo, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { Text, Textarea, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import {
  buildQuickItems,
  buildReport,
  formatLocalDateTime,
  loadTimeConvertDraft,
  saveTimeConvertDraft
} from './lib'

import './index.scss'

const PLACEHOLDER = '输入 10 位时间戳 / 13 位时间戳 / 2024-01-02 03:04:05 / 2024-01-02T03:04:05Z'

const TIPS: string[] = [
  '· 不带时区的写法（含 10 / 13 位时间戳）按本机时区理解；带 Z 或 ±HH:MM 的写法按该时区换算。',
  '· 时间戳支持 10 位（秒）、13 位（毫秒）、16 位（微秒）；13 位是毫秒，也是 JavaScript / Java 默认的毫秒时间戳。',
  '· GPS 历元 1980-01-06，北斗历元 2006-01-01；伽利略历元为 GPS 第 1024 周（1999-08-22），周数与 GPS 对齐。',
  '· 格洛纳斯时间与 UTC 同步闰秒，这里展示其 UTC+3 的墙上时间；儒略日 JD 以公元前 4713-01-01 正午为起点。'
]

export default function TimeConvert() {
  // 首次进入：回填上次输入，没有就用当前时间
  const [inputText, setInputText] = useState(() => {
    const draft = loadTimeConvertDraft()
    return draft !== '' ? draft : formatLocalDateTime(Date.now())
  })
  // 「距今」与快捷时间都按此刻算，页面重新显示时刷新一次
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [quickItems, setQuickItems] = useState(() => buildQuickItems(Date.now()))

  useEffect(() => {
    saveTimeConvertDraft(inputText)
  }, [inputText])

  useDidShow(() => {
    const now = Date.now()
    setNowMs(now)
    setQuickItems(buildQuickItems(now))
  })

  const report = useMemo(() => buildReport(inputText, nowMs), [inputText, nowMs])

  const refreshNow = (): number => {
    const now = Date.now()
    setNowMs(now)
    setQuickItems(buildQuickItems(now))
    return now
  }

  const pickQuick = (index: number) => {
    // 快捷时间每次都按「此刻」重算，避免页面停留久了仍是旧值
    const items = buildQuickItems(refreshNow())
    if (index < 0 || index >= items.length) {
      return
    }
    setInputText(items[index].value)
  }

  const copy = (value: string) => {
    if (value === '') {
      Taro.showToast({ title: '没有可复制的内容', icon: 'none' })
      return
    }
    Taro.setClipboardData({ data: value })
      .then(() => Taro.showToast({ title: '已复制', icon: 'none' }))
      .catch(() => Taro.showToast({ title: '复制失败', icon: 'none' }))
  }

  return (
    <PageWithMenu>
      <NavBar title='时间转换' />
      <View className='container'>
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>输入时间</Text>
            <Text className='head-action' onClick={() => setInputText('')}>
              清空
            </Text>
          </View>

          <View className='chip-wrap'>
            {quickItems.map((item, index) => (
              <View className='chip' key={item.label} hoverClass='chip-hover' onClick={() => pickQuick(index)}>
                <Text className='chip-text'>{item.label}</Text>
              </View>
            ))}
          </View>

          <Textarea
            className='input-area'
            maxlength={-1}
            value={inputText}
            placeholder={PLACEHOLDER}
            onInput={(event) => setInputText(String(event.detail.value ?? ''))}
          />

          <Text className='hint-text'>
            支持 10 位时间戳（秒）、13 位时间戳（毫秒）、2024-01-02 03:04:05、2024-01-02T03:04:05Z、2024/1/2
            3:4:5 等写法；点任意结果行即可复制。
          </Text>
          {report.error !== '' && <Text className='warn-text'>{report.error}</Text>}
        </View>

        {report.mainText !== '' && (
          <View className='card'>
            <View className='hero-box'>
              <Text className='hero-time'>{report.mainText}</Text>
              <Text className='hero-sub'>{report.subText}</Text>
              <Text className='hero-mode'>已识别为 {report.mode}</Text>
            </View>
          </View>
        )}

        {report.formatRows.length > 0 && (
          <View className='card'>
            <View className='card-head'>
              <Text className='card-title'>常用格式</Text>
              <Text className='head-action' onClick={() => copy(report.mainText)}>
                复制本地时间
              </Text>
            </View>
            {report.formatRows.map((row) => (
              <View className='row' key={row.label} hoverClass='row-hover' onClick={() => copy(row.value)}>
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
          </View>
        )}

        {report.navRows.length > 0 && (
          <View className='card'>
            <Text className='card-title'>卫星导航时间</Text>
            <Text className='hint-text'>
              GPS / 北斗 / 伽利略都按「周 + 周内秒」计数（不含闰秒），已按闰秒表统一到 TAI 口径。
            </Text>
            {report.navRows.map((row) => (
              <View className='row' key={row.label} hoverClass='row-hover' onClick={() => copy(row.value)}>
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
          </View>
        )}

        {report.astroRows.length > 0 && (
          <View className='card'>
            <Text className='card-title'>天文 / 其他系统</Text>
            {report.astroRows.map((row) => (
              <View className='row' key={row.label} hoverClass='row-hover' onClick={() => copy(row.value)}>
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
          </View>
        )}

        {inputText === '' && (
          <View className='card'>
            <View className='empty-box'>
              <Text className='empty-icon'>⏱️</Text>
              <Text className='empty-text'>输入时间戳或日期字符串，或点上面的快捷时间</Text>
            </View>
          </View>
        )}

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
