// 景深计算器：画幅 / 焦距 / 光圈 / 对焦距离算超焦距、近远景深点与总景深

import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import { formatFixed, sanitizeDecimal } from '../../../common/format'
import {
  APERTURE_PRESETS,
  DISTANCE_PRESETS,
  FOCAL_PRESETS,
  SENSOR_FORMATS,
  buildRows,
  cocLabel,
  computeDof,
  defaultDofDraft,
  loadDofDraft,
  makeDofInput,
  saveDofDraft,
  sensorIndexOf,
  type DofDraft
} from './lib'

import './index.scss'

const TIPS: string[] = [
  '· 超焦距 H = f² ÷ (N × c) + f；对焦在 H 处时，从 H ÷ 2 到无穷远都算清晰。',
  '· 近景深点 = s × (H - f) ÷ (H + s - 2f)；远景深点 = s × (H - f) ÷ (H - s)，当对焦距离 s ≥ H - f 时后景深到无穷远。',
  '· 总景深 = 远景深点 - 近景深点；前景深 = s - 近点，后景深 = 远点 - s。',
  '· 焦距、光圈、画幅都用同一支镜头时：焦距越长、光圈越大（F 值越小）、画幅越大、对焦越近，景深越浅。',
  '· 计算为薄透镜几何近似，未考虑镜头的近摄呼吸、非对称镜头瞳径（微距时实际景深略有偏差）。',
  '· 视频 / 电影镜头常按 1/1500 ~ 1/2000 画幅对角线取弥散圆，更严格；全画幅照片常规取 0.03 mm。'
]

/** 留空交给 lib 判断 */
function parseNum(text: string): number {
  if (text === '') {
    return NaN
  }
  return parseFloat(text)
}

export default function DepthOfField() {
  // 只读一次本地草稿（loadDofDraft 走同步存储，别每帧调用）
  const [saved] = useState(loadDofDraft)

  const [formatIndex, setFormatIndex] = useState(() => sensorIndexOf(SENSOR_FORMATS, saved.formatId))
  const [focalText, setFocalText] = useState(() => saved.focal)
  const [apertureText, setApertureText] = useState(() => saved.aperture)
  const [distanceText, setDistanceText] = useState(() => saved.distance)

  const format = SENSOR_FORMATS[formatIndex]

  useEffect(() => {
    saveDofDraft({
      formatId: format.id,
      focal: focalText,
      aperture: apertureText,
      distance: distanceText
    })
  }, [format.id, focalText, apertureText, distanceText])

  const result = useMemo(
    () =>
      computeDof(
        makeDofInput(
          parseNum(focalText),
          parseNum(apertureText),
          parseNum(distanceText),
          format.coc
        )
      ),
    [focalText, apertureText, distanceText, format.coc]
  )

  const detailRows = useMemo(() => buildRows(result), [result])
  const cocText = cocLabel(format)

  const applyDraft = (draft: DofDraft) => {
    setFormatIndex(sensorIndexOf(SENSOR_FORMATS, draft.formatId))
    setFocalText(draft.focal)
    setApertureText(draft.aperture)
    setDistanceText(draft.distance)
  }

  const onPickFormat = (index: number) => {
    if (index < 0 || index >= SENSOR_FORMATS.length) {
      return
    }
    setFormatIndex(index)
  }

  const onPickFocal = (focal: string) => setFocalText(focal)
  const onPickAperture = (aperture: string) => setApertureText(aperture)
  const onPickDistance = (distance: string) => setDistanceText(distance)

  const onReset = () => applyDraft(defaultDofDraft())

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
      <NavBar title='景深计算器' />
      <View className='container'>
        {/* 相机参数 */}
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>相机参数</Text>
            <Text className='head-action' onClick={onReset}>
              重置
            </Text>
          </View>

          <Text className='sub-label'>画幅格式</Text>
          <View className='chip-wrap'>
            {SENSOR_FORMATS.map((item, index) => (
              <View
                className={formatIndex === index ? 'chip chip-active' : 'chip'}
                key={item.id}
                hoverClass='chip-hover'
                onClick={() => onPickFormat(index)}
              >
                <Text className={formatIndex === index ? 'chip-text chip-text-active' : 'chip-text'}>
                  {item.name}
                </Text>
              </View>
            ))}
          </View>
          <Text className='hint-text'>{cocText}（按画幅对角线的约 1/1500 取值）</Text>

          <View className='field-row'>
            <Text className='field-label'>镜头焦距</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={6}
              placeholder='50'
              value={focalText}
              onInput={(event) => setFocalText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>mm</Text>
          </View>
          <View className='chip-wrap'>
            {FOCAL_PRESETS.map((focal) => (
              <View
                className={focalText === focal ? 'chip chip-active' : 'chip'}
                key={focal}
                hoverClass='chip-hover'
                onClick={() => onPickFocal(focal)}
              >
                <Text className={focalText === focal ? 'chip-text chip-text-active' : 'chip-text'}>
                  {focal}mm
                </Text>
              </View>
            ))}
          </View>

          <View className='field-row'>
            <Text className='field-label'>镜头光圈</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={5}
              placeholder='8'
              value={apertureText}
              onInput={(event) =>
                setApertureText(sanitizeDecimal(String(event.detail.value ?? '')))
              }
            />
            <Text className='unit-text'>F 值</Text>
          </View>
          <View className='chip-wrap'>
            {APERTURE_PRESETS.map((aperture) => (
              <View
                className={apertureText === aperture ? 'chip chip-active' : 'chip'}
                key={aperture}
                hoverClass='chip-hover'
                onClick={() => onPickAperture(aperture)}
              >
                <Text
                  className={apertureText === aperture ? 'chip-text chip-text-active' : 'chip-text'}
                >
                  {`f/${aperture}`}
                </Text>
              </View>
            ))}
          </View>

          <View className='field-row'>
            <Text className='field-label'>对焦距离</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={8}
              placeholder='5'
              value={distanceText}
              onInput={(event) =>
                setDistanceText(sanitizeDecimal(String(event.detail.value ?? '')))
              }
            />
            <Text className='unit-text'>米</Text>
          </View>
          <View className='chip-wrap'>
            {DISTANCE_PRESETS.map((distance) => (
              <View
                className={distanceText === distance ? 'chip chip-active' : 'chip'}
                key={distance}
                hoverClass='chip-hover'
                onClick={() => onPickDistance(distance)}
              >
                <Text
                  className={distanceText === distance ? 'chip-text chip-text-active' : 'chip-text'}
                >
                  {`${distance} m`}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* 结果 */}
        {result.ok ? (
          <View className='card'>
            <Text className='result-label'>总景深范围</Text>
            <Text className='result-value'>{result.totalText}</Text>
            <Text className='result-note'>
              近 {result.nearText} → 远 {result.farText}
            </Text>

            <View className='stat-row'>
              <View className='stat-cell'>
                <Text className='stat-label'>超焦距</Text>
                <Text className='stat-value'>{result.hyperfocalText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>前景深</Text>
                <Text className='stat-value'>{result.frontText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>后景深</Text>
                <Text className='stat-value'>{result.backText}</Text>
              </View>
            </View>

            <Text className='hint-text'>{result.hintText}</Text>

            <View className='formula-box'>
              <Text className='formula-line formula-line-muted'>{result.stepText1}</Text>
              <Text className='formula-line formula-line-muted'>{result.stepText2}</Text>
              <Text className='formula-line'>{result.stepText3}</Text>
            </View>

            {detailRows.map((row) => (
              <View
                className='row'
                key={row.label}
                hoverClass='row-hover'
                onClick={() => copy(`${row.label}：${row.value}`)}
              >
                <Text className='row-label'>{row.label}</Text>
                <Text className='row-value'>{row.value}</Text>
              </View>
            ))}
            <Text className='hint-text'>点任意一行可复制结果。</Text>
          </View>
        ) : (
          <View className='card'>
            <View className='empty-box'>
              <Text className='empty-icon'>📷</Text>
              <Text className={result.error !== '' ? 'empty-text empty-warn' : 'empty-text'}>
                {result.error !== ''
                  ? result.error
                  : '填写画幅、焦距、光圈与对焦距离后自动计算'}
              </Text>
            </View>
          </View>
        )}

        {/* 常用画幅参数 */}
        <View className='card'>
          <Text className='card-title'>常用画幅参数</Text>
          <View className='table-head'>
            <Text className='th th-name'>画幅</Text>
            <Text className='th th-size'>尺寸 (mm)</Text>
            <Text className='th th-coc'>弥散圆 (mm)</Text>
          </View>
          {SENSOR_FORMATS.map((item, ri) => (
            <View
              className={formatIndex === ri ? 'table-row table-row-active' : 'table-row'}
              key={item.id}
              hoverClass='row-hover'
              onClick={() => onPickFormat(ri)}
            >
              <Text className='td td-name'>{item.name}</Text>
              <Text className='td td-size'>{item.size}</Text>
              <Text className='td td-coc'>{formatFixed(item.coc, 3)}</Text>
            </View>
          ))}
          <Text className='hint-text'>
            弥散圆是「看起来还算清晰」的允许模糊直径：画幅越大，标准越宽松。点击某行可直接切换画幅。
          </Text>
        </View>

        {/* 说明 */}
        <View className='card'>
          <Text className='card-title'>公式与说明</Text>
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
