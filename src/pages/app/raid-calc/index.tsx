// RAID 容量：RAID0/1/5/6/10/50/60/JBOD 可用容量与冗余开销计算，支持热备盘扣除与分组校验

import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import { sanitizeDecimal, sanitizeInt } from '../../../common/format'
import {
  RAID_LEVELS,
  RAID_PRESETS,
  buildRows,
  computeRaid,
  hasGroupSize,
  levelMetaText,
  loadRaidDraft,
  raidLevelIndexOf,
  saveRaidDraft
} from './lib'

import './index.scss'

const UNITS: string[] = ['TB', 'GB']

const TIPS: string[] = [
  '· 系统内按 1024 进制显示，因此 1 TB 硬盘实际显示约 931 GiB，采购与系统内看到的容量必然有差值。',
  '· 热备盘不参与阵列容量，仅在故障时顶替，计算时已从数据盘中扣除。',
  '· RAID50 / RAID60 按完整分组计算，不足一组的磁盘不会计入容量，可考虑作为热备。',
  '· RAID 只解决磁盘故障导致的可用性问题，不是备份；仍需要独立的数据备份与快照策略。',
  '· 大容量盘重建 RAID5 耗时长，期间再坏一块盘即丢数据，生产环境建议 RAID6 或 RAID10。'
]

/** 留空交给 lib 判断（空容量会提示「请填写单盘容量」） */
function parseNum(text: string): number {
  if (text === '') {
    return NaN
  }
  return parseFloat(text)
}

export default function RaidCalc() {
  // 只读一次本地草稿（loadRaidDraft 走同步存储，别每帧调用）
  const [saved] = useState(loadRaidDraft)

  const [levelIndex, setLevelIndex] = useState(() => raidLevelIndexOf(saved.level))
  const [disksText, setDisksText] = useState(() => saved.disks)
  const [capacityText, setCapacityText] = useState(() => saved.capacity)
  const [unitIndex, setUnitIndex] = useState(() => (saved.unit === 'GB' ? 1 : 0))
  const [spareText, setSpareText] = useState(() => saved.spare)
  const [groupSizeText, setGroupSizeText] = useState(() => saved.groupSize)

  const level = RAID_LEVELS[levelIndex]
  const unit = UNITS[unitIndex]
  // RAID50 / RAID60 才需要每组盘数
  const showGroupSize = hasGroupSize(level.code)

  useEffect(() => {
    saveRaidDraft({
      level: level.code,
      disks: disksText,
      capacity: capacityText,
      unit,
      spare: spareText,
      groupSize: groupSizeText
    })
  }, [level.code, disksText, capacityText, unit, spareText, groupSizeText])

  const result = useMemo(
    () =>
      computeRaid({
        level: level.code,
        disks: parseNum(disksText),
        capacity: parseNum(capacityText),
        unit,
        spare: parseNum(spareText),
        groupSize: parseNum(groupSizeText)
      }),
    [level.code, disksText, capacityText, unit, spareText, groupSizeText]
  )

  const detailRows = useMemo(() => buildRows(result), [result])

  const pickLevel = (index: number) => {
    if (index < 0 || index >= RAID_LEVELS.length) {
      return
    }
    setLevelIndex(index)
    // RAID50 / RAID60 每组盘数不够时补默认值（与参考实现一致）
    const picked = RAID_LEVELS[index]
    if (hasGroupSize(picked.code)) {
      const group = parseNum(groupSizeText)
      if (!isFinite(group) || group < picked.minGroupSize) {
        setGroupSizeText(`${picked.defaultGroupSize}`)
      }
    }
  }

  // 常见配置：一次填好级别 / 盘数 / 容量 / 热备 / 每组盘数
  const pickPreset = (index: number) => {
    if (index < 0 || index >= RAID_PRESETS.length) {
      return
    }
    const preset = RAID_PRESETS[index]
    setDisksText(`${preset.disks}`)
    setUnitIndex(preset.unit === 'GB' ? 1 : 0)
    setSpareText(`${preset.spare}`)
    if (preset.groupSize > 0) {
      setGroupSizeText(`${preset.groupSize}`)
    }
    setLevelIndex(raidLevelIndexOf(preset.level))
    setCapacityText(`${preset.capacity}`)
  }

  const reset = () => {
    setLevelIndex(raidLevelIndexOf('RAID5'))
    setDisksText('8')
    setCapacityText('4')
    setUnitIndex(0)
    setSpareText('0')
    setGroupSizeText('5')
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
      <NavBar title='RAID 容量' />
      <View className='container'>
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>RAID 级别</Text>
            <Text className='head-action' onClick={reset}>
              重置
            </Text>
          </View>

          <View className='chip-wrap'>
            {RAID_LEVELS.map((item, index) => (
              <View
                className={index === levelIndex ? 'chip chip-active' : 'chip'}
                key={item.code}
                hoverClass='chip-hover'
                onClick={() => pickLevel(index)}
              >
                <Text className={index === levelIndex ? 'chip-text chip-text-active' : 'chip-text'}>{item.code}</Text>
              </View>
            ))}
          </View>

          <View className='field-row'>
            <Text className='field-label'>磁盘数量</Text>
            <Input
              className='input-box'
              type='number'
              maxlength={3}
              placeholder='8'
              value={disksText}
              onInput={(event) => setDisksText(sanitizeInt(String(event.detail.value ?? '')).substring(0, 3))}
            />
            <Text className='unit-text'>块（含热备）</Text>
          </View>

          <View className='field-row'>
            <Text className='field-label'>单盘容量</Text>
            <Input
              className='input-box'
              type='digit'
              maxlength={10}
              placeholder='4'
              value={capacityText}
              onInput={(event) => setCapacityText(sanitizeDecimal(String(event.detail.value ?? '')))}
            />
            <Text className='unit-text'>{unit}</Text>
          </View>

          <View className='chip-wrap chip-wrap-tight'>
            {UNITS.map((item, index) => (
              <View
                className={index === unitIndex ? 'chip chip-small chip-active' : 'chip chip-small'}
                key={item}
                hoverClass='chip-hover'
                onClick={() => setUnitIndex(index)}
              >
                <Text className={index === unitIndex ? 'chip-text chip-text-active' : 'chip-text'}>{item}</Text>
              </View>
            ))}
          </View>

          <View className='field-row'>
            <Text className='field-label'>热备盘</Text>
            <Input
              className='input-box'
              type='number'
              maxlength={3}
              placeholder='0'
              value={spareText}
              onInput={(event) => setSpareText(sanitizeInt(String(event.detail.value ?? '')).substring(0, 3))}
            />
            <Text className='unit-text'>块</Text>
          </View>

          {showGroupSize && (
            <View className='field-row'>
              <Text className='field-label'>每组盘数</Text>
              <Input
                className='input-box'
                type='number'
                maxlength={3}
                placeholder={`${level.defaultGroupSize}`}
                value={groupSizeText}
                onInput={(event) => setGroupSizeText(sanitizeInt(String(event.detail.value ?? '')).substring(0, 3))}
              />
              <Text className='unit-text'>块 / 组</Text>
            </View>
          )}

          <Text className='sub-label'>常见配置</Text>
          <View className='chip-wrap'>
            {RAID_PRESETS.map((preset, index) => (
              <View className='chip' key={preset.label} hoverClass='chip-hover' onClick={() => pickPreset(index)}>
                <Text className='chip-text'>{preset.label}</Text>
              </View>
            ))}
          </View>
          <Text className='hint-text'>容量按厂商标称的十进制换算（1 TB = 1000 GB），热备盘不计入阵列容量。</Text>
        </View>

        {result.ok ? (
          <View className='card'>
            <Text className='result-label'>{result.level} 可用容量</Text>
            <Text className='result-value'>{result.usableText}</Text>
            <Text className='result-note'>系统内显示约 {result.tibText}（1 TB 标称 ≈ 0.909 TiB）</Text>

            <View className='stat-row'>
              <View className='stat-cell'>
                <Text className='stat-label'>裸容量</Text>
                <Text className='stat-value'>{result.rawText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>冗余 + 热备</Text>
                <Text className='stat-value'>{result.overheadText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>容量利用率</Text>
                <Text className='stat-value stat-value-ok'>{result.efficiencyPercentText}</Text>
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
              <Text className='empty-icon'>💽</Text>
              <Text className={result.error !== '' ? 'empty-text empty-warn' : 'empty-text'}>
                {result.error !== '' ? result.error : '填写磁盘数量与单盘容量后自动计算'}
              </Text>
            </View>
          </View>
        )}

        <View className='card'>
          <Text className='card-title'>RAID 级别对照</Text>
          {RAID_LEVELS.map((item) => (
            <View className='lv-row' key={item.code}>
              <View className='lv-head'>
                <Text className='lv-code'>{item.code}</Text>
                <Text className='lv-meta'>{levelMetaText(item)}</Text>
              </View>
              <Text className='lv-formula'>{item.formula}</Text>
              <Text className='lv-scene'>{item.scene}</Text>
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
