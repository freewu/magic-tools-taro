// 带宽时延积（BDP, Bandwidth-Delay Product）计算，纯逻辑，不依赖界面。
//
// BDP = 带宽 (bit/s) × 往返时延 RTT (s)，单位是比特；
// 换算成字节要再 ÷ 8：这就是「链路在途数据量」，
// 也就是 TCP 接收窗口 / 发送窗口至少要开多大才能跑满带宽。
//
// 例：100 Mbit/s × 40 ms → 100,000,000 × 0.04 = 4,000,000 bit = 500,000 字节 ≈ 488.28 KB。

import { formatFixed, formatMoney } from '../../../common/format'
import { readStorage, writeStorage } from '../../../common/storage'

export type BdpUnit = {
  code: string
  label: string
  /** 换算到 bit/s 的倍数 */
  factor: number
}

export const BDP_UNITS: BdpUnit[] = [
  { code: 'bit/s', label: 'bit/s', factor: 1 },
  { code: 'Kbit/s', label: 'Kbit/s', factor: 1000 },
  { code: 'Mbit/s', label: 'Mbit/s', factor: 1000000 },
  { code: 'Gbit/s', label: 'Gbit/s', factor: 1000000000 }
]

/** 按代码取单位，未知代码退回 Mbit/s */
export function bdpUnitOf(code: string): BdpUnit {
  for (let i = 0; i < BDP_UNITS.length; i++) {
    if (BDP_UNITS[i].code === code) {
      return BDP_UNITS[i]
    }
  }
  return BDP_UNITS[2]
}

/** 按代码取下标（chip 选中用），未知代码返回 Mbit/s 的下标 */
export function bdpUnitIndexOf(code: string): number {
  for (let i = 0; i < BDP_UNITS.length; i++) {
    if (BDP_UNITS[i].code === code) {
      return i
    }
  }
  return 2
}

export type BdpInput = {
  /** 带宽数值（单位见 unit） */
  bandwidth: number
  /** 'bit/s' / 'Kbit/s' / 'Mbit/s' / 'Gbit/s' */
  unit: string
  /** 往返时延（毫秒） */
  rttMs: number
}

/** 整数 + 千分位（比特 / 字节这类大整数） */
function intGroup(value: number): string {
  return formatMoney(value, 0)
}

export type BdpRow = {
  label: string
  value: string
}

export type BdpResult = {
  ok: boolean
  error: string
  /** 带宽（bit/s） */
  bps: number
  /** BDP（比特） */
  bits: number
  /** BDP（字节） */
  bytes: number
  /** 字节按 1024 进制折算 */
  kilobytes: number
  megabytes: number
  gigabytes: number
  /** 展示文本 */
  bandwidthText: string
  bitsText: string
  bytesText: string
  kilobytesText: string
  megabytesText: string
  gigabytesText: string
  /** 建议窗口（1× 与 2× BDP，字节） */
  windowText: string
  windowDoubleText: string
  suggestionText: string
  /** 公式拆解 */
  stepText1: string
  stepText2: string
  stepText3: string
}

/** 空结果（错误时字段也齐全，界面不必判空） */
function emptyResult(bps: number): BdpResult {
  return {
    ok: false,
    error: '',
    bps,
    bits: 0,
    bytes: 0,
    kilobytes: 0,
    megabytes: 0,
    gigabytes: 0,
    bandwidthText: '',
    bitsText: '0',
    bytesText: '0',
    kilobytesText: '0',
    megabytesText: '0',
    gigabytesText: '0',
    windowText: '0 字节',
    windowDoubleText: '0 字节',
    suggestionText: '',
    stepText1: '',
    stepText2: '',
    stepText3: ''
  }
}

/** 计算结果：bits = 带宽(bit/s) × RTT(ms) ÷ 1000，bytes = bits ÷ 8 */
export function computeBdp(input: BdpInput): BdpResult {
  const unit = bdpUnitOf(input.unit)
  const bps = input.bandwidth * unit.factor
  const result = emptyResult(isFinite(bps) ? bps : 0)
  if (!isFinite(input.bandwidth) || input.bandwidth <= 0) {
    result.error = '带宽需大于 0'
    return result
  }
  if (!isFinite(input.rttMs) || input.rttMs <= 0) {
    result.error = '往返时延需大于 0'
    return result
  }
  const bits = bps * (input.rttMs / 1000)
  const bytes = bits / 8
  const kilobytes = bytes / 1024
  const megabytes = kilobytes / 1024
  const gigabytes = megabytes / 1024

  result.ok = true
  result.bits = bits
  result.bytes = bytes
  result.kilobytes = kilobytes
  result.megabytes = megabytes
  result.gigabytes = gigabytes
  result.bandwidthText = `${formatFixed(input.bandwidth, 3)} ${unit.label}（${intGroup(bps)} bit/s）`
  result.bitsText = intGroup(bits)
  result.bytesText = intGroup(bytes)
  result.kilobytesText = formatFixed(kilobytes, 2)
  result.megabytesText = formatFixed(megabytes, 2)
  result.gigabytesText = formatFixed(gigabytes, 2)
  result.windowText = `${intGroup(bytes)} 字节（${formatFixed(kilobytes, 2)} KB）`
  result.windowDoubleText = `${intGroup(bytes * 2)} 字节（${formatFixed(kilobytes * 2, 2)} KB）`
  result.suggestionText =
    `要跑满这条链路，TCP 接收窗口至少应设为 ${intGroup(bytes)} 字节（${formatFixed(kilobytes, 2)} KB）；` +
    `实际建议按 2 × BDP = ${intGroup(bytes * 2)} 字节来吸收 ACK 时序与重传。`
  result.stepText1 = `${formatFixed(input.bandwidth, 3)} ${unit.label} = ${intGroup(bps)} bit/s`
  result.stepText2 = `BDP = ${intGroup(bps)} × ${formatFixed(input.rttMs, 3)} ÷ 1000 = ${intGroup(bits)} 比特`
  result.stepText3 = `= ${intGroup(bits)} ÷ 8 = ${intGroup(bytes)} 字节`
  return result
}

/** 结果明细行（点行复制） */
export function buildRows(result: BdpResult): BdpRow[] {
  const rows: BdpRow[] = []
  if (!result.ok) {
    return rows
  }
  rows.push({ label: '以比特计', value: `${result.bitsText} bit` })
  rows.push({ label: '以字节计', value: `${result.bytesText} 字节` })
  rows.push({ label: '以千字节计', value: `${result.kilobytesText} KB` })
  rows.push({ label: '以兆字节计', value: `${result.megabytesText} MB` })
  if (result.megabytes >= 1) {
    rows.push({ label: '以吉字节计', value: `${result.gigabytesText} GB` })
  }
  rows.push({ label: '建议窗口 1×', value: result.windowText })
  rows.push({ label: '建议窗口 2×', value: result.windowDoubleText })
  return rows
}

export type BdpPreset = {
  label: string
  bandwidth: number
  unit: string
  rtt: number
}

/** 常见链路，一键填入 */
export const BDP_PRESETS: BdpPreset[] = [
  { label: '100M 宽带 40ms', bandwidth: 100, unit: 'Mbit/s', rtt: 40 },
  { label: '千兆局域网 1ms', bandwidth: 1, unit: 'Gbit/s', rtt: 1 },
  { label: '跨洋连接 150ms', bandwidth: 100, unit: 'Mbit/s', rtt: 150 },
  { label: '卫星链路 500ms', bandwidth: 50, unit: 'Mbit/s', rtt: 500 }
]

export type BdpRefRow = {
  name: string
  value: string
  note: string
}

/** 典型 RTT 参考 */
export const BDP_RTT_REFS: BdpRefRow[] = [
  { name: '局域网 / 数据中心', value: '< 1 ms', note: '交换以太网、本地子网' },
  { name: '城域 / ISP', value: '1 – 10 ms', note: '本地对等互联、地区服务器' },
  { name: '同国家跨地区', value: '10 – 40 ms', note: '跨地区陆地光纤' },
  { name: '跨大陆 / 洲际', value: '80 – 150 ms', note: '例如美国–欧洲、美国–亚洲' },
  { name: '地球同步卫星', value: '500 – 700 ms', note: '单跳往返约 36,000 km' }
]

/** 典型带宽参考 */
export const BDP_BANDWIDTH_REFS: BdpRefRow[] = [
  { name: 'ADSL', value: '5 – 24 Mbit/s', note: '老式电话线接入' },
  { name: 'VDSL / 固定无线', value: '25 – 100 Mbit/s', note: '中近距离铜线或无线' },
  { name: '有线电视（DOCSIS）', value: '100 – 1000 Mbit/s', note: '同轴电缆共享带宽' },
  { name: '光纤到户（FTTH）', value: '100 Mbit/s – 10 Gbit/s', note: 'PON 接入' },
  { name: '4G LTE', value: '10 – 100 Mbit/s', note: '移动网络' },
  { name: '5G', value: '100 Mbit/s – 1 Gbit/s+', note: '移动网络' },
  { name: '千兆以太网', value: '1 Gbit/s', note: '1000BASE-T' },
  { name: '万兆以太网', value: '10 Gbit/s', note: '10GBASE-T / 光模块' }
]

// ---------------------------------------------------------------- 记住上次输入

const DRAFT_KEY = 'bdp-calc-input'

export type BdpDraft = {
  bandwidth: string
  unit: string
  rtt: string
}

/** 默认 100 Mbit/s / 40 ms */
export function defaultBdpDraft(): BdpDraft {
  return { bandwidth: '100', unit: 'Mbit/s', rtt: '40' }
}

/** 读取上次输入（坏数据一律回到默认） */
export function loadBdpDraft(): BdpDraft {
  const draft = defaultBdpDraft()
  const raw = readStorage(DRAFT_KEY)
  if (raw === '') {
    return draft
  }
  const parts = raw.split('\n')
  if (parts.length < 3) {
    return draft
  }
  // 逐个字段校验，坏数据只回落该字段
  const bandwidth = parseFloat(parts[0])
  if (isFinite(bandwidth) && bandwidth > 0) {
    draft.bandwidth = parts[0]
  }
  draft.unit = bdpUnitOf(parts[1]).code
  const rtt = parseFloat(parts[2])
  if (isFinite(rtt) && rtt > 0) {
    draft.rtt = parts[2]
  }
  return draft
}

/** 保存输入 */
export function saveBdpDraft(draft: BdpDraft): void {
  writeStorage(DRAFT_KEY, `${draft.bandwidth}\n${draft.unit}\n${draft.rtt}`)
}
