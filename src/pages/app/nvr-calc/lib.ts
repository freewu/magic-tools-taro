// NVR / DVR 监控录像存储容量估算，纯逻辑，不依赖界面。
//
// 单路每天容量 (GB) = 码率 (Mbit/s) ÷ 8 × 3600 × 每天录像小时数 ÷ 1000
//   码率 Mbps ÷ 8 → MB/s；× 3600 → 每小时 MB；÷ 1000 → GB（厂商十进制：1 GB = 1000 MB）
// 总容量 (GB) = 单路每天 × 保存天数 × 摄像头数量
//
// 例：4 路 × 4 Mbps × 24 h/天 × 30 天 → 43.2 GB/路/天 × 30 × 4 = 5,184 GB ≈ 5.18 TB。

import { formatFixed, formatMoney } from '../../../common/format'
import { readStorage, writeStorage } from '../../../common/storage'

/** 1 GB（十进制 10^9 字节）折合多少 TiB（1024 进制） */
const GB_TO_TIB = 0.0009094947017729282

export type NvrInput = {
  /** 摄像头数量 */
  cameras: number
  /** 每台码率（Mbit/s） */
  bitrate: number
  /** 每天录像小时数 */
  hours: number
  /** 录像保存天数 */
  days: number
}

export type NvrRow = {
  label: string
  value: string
}

export type NvrResult = {
  ok: boolean
  error: string
  /** 总容量（GB，厂商十进制） */
  totalGB: number
  totalTB: number
  /** 系统内 1024 进制显示 */
  totalTiB: number
  /** 单路每天 / 单路保存期总容量（GB） */
  perCameraPerDay: number
  perCameraTotal: number
  /** 全部路数每天容量（GB） */
  allPerDay: number
  /** 全部路数写入速率（MB/s） */
  writeMBps: number
  /** 展示文本 */
  totalGBText: string
  totalTBText: string
  totalTiBText: string
  perCameraPerDayText: string
  perCameraTotalText: string
  allPerDayText: string
  writeText: string
  /** 公式拆解 */
  stepText1: string
  stepText2: string
}

/** 取整并夹在范围内 */
function clampInt(value: number, min: number, max: number): number {
  if (!isFinite(value)) {
    return min
  }
  const v = Math.floor(value)
  if (v < min) {
    return min
  }
  if (v > max) {
    return max
  }
  return v
}

/** GB 文本：千分位 + 去掉多余的 0，如 5184 → 5,184、1296.5 → 1,296.5 */
function gbText(value: number): string {
  const text = formatMoney(value, 2)
  let end = text.length
  while (end > 0 && text.substring(end - 1, end) === '0') {
    end--
  }
  if (end > 0 && text.substring(end - 1, end) === '.') {
    end--
  }
  return text.substring(0, end)
}

/** 磁盘块数（向上取整，至少 1 块） */
export function diskCount(totalTB: number, diskTB: number): number {
  if (!isFinite(totalTB) || totalTB <= 0 || diskTB <= 0) {
    return 0
  }
  return Math.max(1, Math.ceil(totalTB / diskTB))
}

/** 空结果（错误时字段也齐全，界面不必判空） */
function emptyResult(): NvrResult {
  return {
    ok: false,
    error: '',
    totalGB: 0,
    totalTB: 0,
    totalTiB: 0,
    perCameraPerDay: 0,
    perCameraTotal: 0,
    allPerDay: 0,
    writeMBps: 0,
    totalGBText: '0',
    totalTBText: '0',
    totalTiBText: '0',
    perCameraPerDayText: '0',
    perCameraTotalText: '0',
    allPerDayText: '0',
    writeText: '0',
    stepText1: '',
    stepText2: ''
  }
}

export function computeNvr(input: NvrInput): NvrResult {
  const result = emptyResult()
  if (!isFinite(input.cameras) || input.cameras < 1 || input.cameras > 512) {
    result.error = '摄像头数量需在 1 - 512 之间'
    return result
  }
  if (!isFinite(input.bitrate) || input.bitrate <= 0) {
    result.error = '码率需大于 0'
    return result
  }
  if (input.bitrate > 1000) {
    result.error = '码率需小于 1000 Mbps'
    return result
  }
  if (!isFinite(input.hours) || input.hours <= 0 || input.hours > 24) {
    result.error = '每天录像小时数需在 0 - 24 之间'
    return result
  }
  if (!isFinite(input.days) || input.days < 1 || input.days > 3650) {
    result.error = '保存天数需在 1 - 3650 之间'
    return result
  }

  const cameras = clampInt(input.cameras, 1, 512)
  const perCameraPerDay = ((input.bitrate / 8) * 3600 * input.hours) / 1000
  const perCameraTotal = perCameraPerDay * input.days
  const totalGB = perCameraTotal * cameras
  const totalTB = totalGB / 1000
  const totalTiB = totalGB * GB_TO_TIB

  result.ok = true
  result.totalGB = totalGB
  result.totalTB = totalTB
  result.totalTiB = totalTiB
  result.perCameraPerDay = perCameraPerDay
  result.perCameraTotal = perCameraTotal
  result.allPerDay = perCameraPerDay * cameras
  result.writeMBps = (cameras * input.bitrate) / 8
  result.totalGBText = `${gbText(totalGB)} GB`
  result.totalTBText = `${formatFixed(totalTB, 3)} TB`
  result.totalTiBText = `${formatFixed(totalTiB, 2)} TiB`
  result.perCameraPerDayText = `${gbText(perCameraPerDay)} GB`
  result.perCameraTotalText = `${gbText(perCameraTotal)} GB`
  result.allPerDayText = `${gbText(result.allPerDay)} GB`
  result.writeText = `${formatFixed(result.writeMBps, 2)} MB/s`
  result.stepText1 = `${formatFixed(cameras, 0)} 台 × ${formatFixed(input.bitrate, 2)} Mbps × ${formatFixed(
    input.hours,
    0
  )} h/天 × ${formatFixed(input.days, 0)} 天`
  result.stepText2 =
    `= ${formatFixed(input.bitrate, 2)} ÷ 8 × 3600 × ${formatFixed(input.hours, 0)} × ${formatFixed(
      input.days,
      0
    )} × ${formatFixed(cameras, 0)} ÷ 1000 = ${result.totalGBText} ≈ ${result.totalTBText}`
  return result
}

/** 结果明细行（点行复制） */
export function buildRows(result: NvrResult): NvrRow[] {
  const rows: NvrRow[] = []
  if (!result.ok) {
    return rows
  }
  rows.push({ label: '总容量', value: `${result.totalGBText}（${result.totalTBText}）` })
  rows.push({ label: '系统内显示', value: `约 ${result.totalTiBText}` })
  rows.push({ label: '单路每天', value: result.perCameraPerDayText })
  rows.push({ label: '单路总计', value: result.perCameraTotalText })
  rows.push({ label: '全部每天', value: result.allPerDayText })
  rows.push({ label: '写入速率', value: result.writeText })
  rows.push({ label: '8 TB 硬盘', value: `${diskCount(result.totalTB, 8)} 块` })
  rows.push({ label: '16 TB 硬盘', value: `${diskCount(result.totalTB, 16)} 块` })
  rows.push({ label: '18 TB 硬盘', value: `${diskCount(result.totalTB, 18)} 块` })
  return rows
}

export type NvrPreset = {
  label: string
  cameras: number
  bitrate: number
  hours: number
  days: number
}

/** 常见配置，一键填入 */
export const NVR_PRESETS: NvrPreset[] = [
  { label: '4 路 1080P 全天', cameras: 4, bitrate: 4, hours: 24, days: 30 },
  { label: '8 路 4MP 全天', cameras: 8, bitrate: 6, hours: 24, days: 30 },
  { label: '16 路移动侦测', cameras: 16, bitrate: 4, hours: 12, days: 15 },
  { label: '4 路 4K 一周', cameras: 4, bitrate: 8, hours: 24, days: 7 }
]

export type NvrRateRow = {
  /** 分辨率 */
  name: string
  /** H.264 典型码率（Mbit/s） */
  h264: string
  /** H.265 典型码率（Mbit/s） */
  h265: string
}

/** 分辨率 / 编码的典型码率参考 */
export const NVR_RATE_REFS: NvrRateRow[] = [
  { name: '720P / 1MP', h264: '2', h265: '1' },
  { name: '1080P / 2MP', h264: '4', h265: '2' },
  { name: '4MP / 2K', h264: '6', h265: '3' },
  { name: '5MP / 3K', h264: '8', h265: '4' },
  { name: '4K / 8MP', h264: '12 - 16', h265: '6 - 8' }
]

// ---------------------------------------------------------------- 记住上次输入

const DRAFT_KEY = 'nvr-calc-input'

export type NvrDraft = {
  cameras: string
  bitrate: string
  hours: string
  days: string
}

/** 默认 4 路 × 4 Mbps × 24 h × 30 天 */
export function defaultNvrDraft(): NvrDraft {
  return { cameras: '4', bitrate: '4', hours: '24', days: '30' }
}

/** 读取上次输入（坏数据一律回到默认） */
export function loadNvrDraft(): NvrDraft {
  const draft = defaultNvrDraft()
  const raw = readStorage(DRAFT_KEY)
  if (raw === '') {
    return draft
  }
  const parts = raw.split('\n')
  if (parts.length < 4) {
    return draft
  }
  // 逐个字段校验，坏数据只回落该字段
  const cameras = parseFloat(parts[0])
  if (isFinite(cameras) && cameras >= 1) {
    draft.cameras = parts[0]
  }
  const bitrate = parseFloat(parts[1])
  if (isFinite(bitrate) && bitrate > 0) {
    draft.bitrate = parts[1]
  }
  const hours = parseFloat(parts[2])
  if (isFinite(hours) && hours > 0) {
    draft.hours = parts[2]
  }
  const days = parseFloat(parts[3])
  if (isFinite(days) && days > 0) {
    draft.days = parts[3]
  }
  return draft
}

/** 保存输入 */
export function saveNvrDraft(draft: NvrDraft): void {
  writeStorage(DRAFT_KEY, `${draft.cameras}\n${draft.bitrate}\n${draft.hours}\n${draft.days}`)
}
