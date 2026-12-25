// 景深（Depth of Field）计算，纯逻辑，不依赖界面。
//
// 以毫米为单位：
//   超焦距 H = f² ÷ (N × c) + f
//   近景深点 = s × (H - f) ÷ (H + s - 2f)
//   远景深点 = s × (H - f) ÷ (H - s)（当对焦距离 s ≥ H - f 时后景深到无穷远）
//   总景深 = 远景深点 - 近景深点
// 其中 f 为焦距（mm）、N 为光圈 F 值、c 为弥散圆直径（mm）、s 为对焦距离（mm）。
//
// 例：全画幅（c = 0.03 mm）、50 mm、f/8、对焦 5 m
//   H = 2500 ÷ (8 × 0.03) + 50 = 10466.7 mm ≈ 10.47 m
//   近 = 5000 × 10416.7 ÷ (10466.7 + 5000 - 100) ≈ 3.39 m
//   远 = 5000 × 10416.7 ÷ (10466.7 - 5000) ≈ 9.53 m，总景深 ≈ 6.14 m。

import { formatFixed } from '../../../common/format'
import { readStorage, writeStorage } from '../../../common/storage'

export type SensorFormat = {
  id: string
  name: string
  /** 画幅尺寸（mm） */
  size: string
  /** 弥散圆直径（mm） */
  coc: number
}

/** 常用画幅（弥散圆取画幅对角线约 1/1500 的常规取值） */
export const SENSOR_FORMATS: SensorFormat[] = [
  { id: '35mm', name: '35mm 全画幅', size: '36 × 24', coc: 0.03 },
  { id: 'half', name: 'APS-C 半画幅', size: '23.5 × 15.6', coc: 0.02 },
  { id: 'm43', name: 'M4/3', size: '17.3 × 13', coc: 0.015 },
  { id: '1inch', name: '1 英寸', size: '13.2 × 8.8', coc: 0.011 },
  { id: '645', name: '645 中画幅', size: '56 × 41.5', coc: 0.053 },
  { id: '66', name: '6×6 中画幅', size: '56 × 56', coc: 0.06 },
  { id: '67', name: '6×7 中画幅', size: '56 × 68', coc: 0.06 },
  { id: '69', name: '6×9 中画幅', size: '56 × 84', coc: 0.075 },
  { id: '4x5', name: '4×5 大画幅', size: '102 × 127', coc: 0.15 },
  { id: '8x10', name: '8×10 大画幅', size: '203 × 254', coc: 0.3 }
]

/** 常见焦距（mm） */
export const FOCAL_PRESETS: string[] = ['14', '24', '35', '50', '85', '135', '200']

/** 常见光圈（F 值） */
export const APERTURE_PRESETS: string[] = ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16']

/** 常见对焦距离（m） */
export const DISTANCE_PRESETS: string[] = ['0.5', '1', '2', '5', '10', '20']

export type DofInput = {
  /** 焦距（mm） */
  focalMm: number
  /** 光圈 F 值 */
  aperture: number
  /** 对焦距离（m） */
  focusMeters: number
  /** 弥散圆直径（mm） */
  cocMm: number
}

export function makeDofInput(
  focalMm: number,
  aperture: number,
  focusMeters: number,
  cocMm: number
): DofInput {
  return { focalMm, aperture, focusMeters, cocMm }
}

export type DofResult = {
  ok: boolean
  error: string
  /** 超焦距（mm） */
  hyperfocalMm: number
  /** 近景深点 / 远景深点 / 总景深（mm） */
  nearMm: number
  farMm: number
  totalMm: number
  /** 前景深 / 后景深（mm） */
  frontMm: number
  backMm: number
  /** 后景深是否到无穷远 */
  farInfinite: boolean
  /** 展示文本 */
  hyperfocalText: string
  nearText: string
  farText: string
  totalText: string
  frontText: string
  backText: string
  /** 公式拆解 */
  stepText1: string
  stepText2: string
  stepText3: string
  /** 提示 */
  hintText: string
}

/** 空结果（错误时字段也齐全，界面不必判空） */
function emptyResult(): DofResult {
  return {
    ok: false,
    error: '',
    hyperfocalMm: 0,
    nearMm: 0,
    farMm: 0,
    totalMm: 0,
    frontMm: 0,
    backMm: 0,
    farInfinite: false,
    hyperfocalText: '-',
    nearText: '-',
    farText: '-',
    totalText: '-',
    frontText: '-',
    backText: '-',
    stepText1: '',
    stepText2: '',
    stepText3: '',
    hintText: ''
  }
}

/** 距离文本：km / m / cm 自动选单位 */
export function formatDistance(meters: number): string {
  if (!isFinite(meters) || meters <= 0) {
    return '-'
  }
  if (meters >= 1000) {
    return `${formatFixed(meters / 1000, 2)} km`
  }
  if (meters >= 1) {
    return `${formatFixed(meters, 2)} m`
  }
  return `${formatFixed(meters * 100, 1)} cm`
}

/** 计算结果 */
export function computeDof(input: DofInput): DofResult {
  const result = emptyResult()
  if (!isFinite(input.focalMm) || input.focalMm <= 0 || input.focalMm > 5000) {
    result.error = '焦距需在 0 - 5000 mm 之间'
    return result
  }
  if (!isFinite(input.aperture) || input.aperture <= 0 || input.aperture > 500) {
    result.error = '光圈需在 0 - 500 之间（如 2.8）'
    return result
  }
  if (!isFinite(input.focusMeters) || input.focusMeters <= 0 || input.focusMeters > 100000) {
    result.error = '对焦距离需大于 0 米'
    return result
  }
  if (!isFinite(input.cocMm) || input.cocMm <= 0) {
    result.error = '弥散圆需大于 0'
    return result
  }
  const focal = input.focalMm
  const aperture = input.aperture
  const coc = input.cocMm
  const focusMm = input.focusMeters * 1000
  if (focusMm <= focal) {
    result.error = `对焦距离需大于焦距（当前焦距 ${formatFixed(focal, 1)} mm）`
    return result
  }

  // 超焦距与近 / 远景深点
  const hyperfocal = (focal * focal) / (aperture * coc) + focal
  const near = (focusMm * (hyperfocal - focal)) / (hyperfocal + focusMm - 2 * focal)
  let far = 0
  let farInfinite = false
  if (focusMm < hyperfocal - focal) {
    far = (focusMm * (hyperfocal - focal)) / (hyperfocal - focusMm)
  } else {
    farInfinite = true
  }

  result.ok = true
  result.hyperfocalMm = hyperfocal
  result.nearMm = near
  result.farMm = far
  result.farInfinite = farInfinite
  result.frontMm = focusMm - near
  result.backMm = farInfinite ? 0 : far - focusMm
  result.totalMm = farInfinite ? 0 : far - near

  result.hyperfocalText = formatDistance(hyperfocal / 1000)
  result.nearText = formatDistance(near / 1000)
  result.farText = farInfinite ? '无穷远' : formatDistance(far / 1000)
  result.totalText = farInfinite
    ? `${result.nearText} — 无穷远`
    : formatDistance((far - near) / 1000)
  result.frontText = formatDistance((focusMm - near) / 1000)
  result.backText = farInfinite ? '无穷远' : formatDistance((far - focusMm) / 1000)

  const apertureText = `f/${formatFixed(aperture, 1)}`
  result.stepText1 =
    `超焦距 H = ${formatFixed(focal, 1)}² ÷ (${formatFixed(aperture, 1)} × ` +
    `${formatFixed(coc, 3)}) + ${formatFixed(focal, 1)} = ${formatFixed(hyperfocal, 1)} mm ≈ ` +
    `${result.hyperfocalText}`
  result.stepText2 =
    `近景深点 = ${formatFixed(focusMm, 0)} × (H - f) ÷ (H + s - 2f) = ` +
    `${formatFixed(near, 1)} mm ≈ ${result.nearText}`
  result.stepText3 =
    `远景深点 = ` +
    (farInfinite
      ? 's ≥ H - f，后景深到无穷远'
      : `${formatFixed(focusMm, 0)} × (H - f) ÷ (H - s) = ${formatFixed(far, 1)} mm ≈ ${result.farText}`)

  // 实用提示
  const hyperfocalMeters = hyperfocal / 1000
  const farPoint = (hyperfocal - focal) / 1000
  if (farInfinite) {
    result.hintText = `对焦距离已不小于 H - f（${formatDistance(farPoint)}），后景深已到无穷远。`
  } else if (focusMm < focal * 10) {
    result.hintText = `微距 / 近摄时景深极浅，收小光圈（如 ${apertureText} → f/11 以上）或适当拉远距离能明显增加景深。`
  } else {
    result.hintText =
      focusMm >= hyperfocal * 0.95
        ? '已接近超焦距，再远一点后景深就无穷远了。'
        : `把对焦距离设到 ${formatDistance(hyperfocalMeters)}（超焦距）或稍远，后景深可到无穷远。`
  }
  return result
}

/** 提示里用到的弥散圆说明 */
export function cocLabel(format: SensorFormat): string {
  return `弥散圆 ${formatFixed(format.coc, 3)} mm`
}

export type DofRow = {
  label: string
  value: string
}

/** 结果明细行（点行复制） */
export function buildRows(result: DofResult): DofRow[] {
  const rows: DofRow[] = []
  if (!result.ok) {
    return rows
  }
  rows.push({ label: '超焦距', value: result.hyperfocalText })
  rows.push({ label: '近景深点', value: result.nearText })
  rows.push({ label: '远景深点', value: result.farText })
  rows.push({ label: '总景深范围', value: result.totalText })
  rows.push({ label: '前景深', value: result.frontText })
  rows.push({ label: '后景深', value: result.backText })
  return rows
}

/** 按 id 找画幅序号（找不到退回 0） */
export function sensorIndexOf(formats: SensorFormat[], id: string): number {
  for (let i = 0; i < formats.length; i++) {
    if (formats[i].id === id) {
      return i
    }
  }
  return 0
}

// ==================== 输入草稿（记住上次输入） ====================

const DRAFT_KEY = 'dof-calc-input'
const DRAFT_HEADER = 'v1'

export type DofDraft = {
  formatId: string
  focal: string
  aperture: string
  distance: string
}

/** 默认：全画幅 + 50 mm + f/8 + 对焦 5 m */
export function defaultDofDraft(): DofDraft {
  return { formatId: '35mm', focal: '50', aperture: '8', distance: '5' }
}

/** 读取上次输入（坏数据一律回到默认） */
export function loadDofDraft(): DofDraft {
  const text = readStorage(DRAFT_KEY)
  if (text === '') {
    return defaultDofDraft()
  }
  const parts = text.split('|')
  if (parts.length < 5 || parts[0] !== DRAFT_HEADER) {
    return defaultDofDraft()
  }
  const draft = defaultDofDraft()
  draft.formatId = parts[1]
  draft.focal = parts[2]
  draft.aperture = parts[3]
  draft.distance = parts[4]
  return draft
}

/** 保存输入 */
export function saveDofDraft(draft: DofDraft): void {
  writeStorage(
    DRAFT_KEY,
    `${DRAFT_HEADER}|${draft.formatId}|${draft.focal}|${draft.aperture}|${draft.distance}`
  )
}
