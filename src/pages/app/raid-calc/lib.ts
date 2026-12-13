// RAID 容量计算：按磁盘数量与单盘容量算出各 RAID 级别的可用容量、冗余开销与容错能力
//
// 纯逻辑，不依赖界面。容量口径与厂商标称一致：
//   1 TB = 1000 GB（十进制标称），系统内按 1024 进制显示 → 1 TB ≈ 0.909 TiB
//   热备盘不参与阵列容量，计算可用容量前先从数据盘里扣除
//   RAID50 / RAID60 按完整分组计算，凑不满一组的磁盘不计入容量（提示可作热备）
//
// 各级别公式 / 最少盘数 / 容错能力见 RAID_LEVELS。

import { formatFixed } from '../../../common/format'
import { readStorage, writeStorage } from '../../../common/storage'

/** 1 TB（十进制）折合多少 TiB（1024 进制） */
const TB_TO_TIB = 0.9094947017729282

/** 磁盘数量上限（与常见阵列卡 / 参考实现一致） */
const MAX_DISKS = 512

export type RaidLevel = {
  code: string
  /** 最少数据盘数（不含热备） */
  minDisks: number
  /** 可用容量公式（对照表展示） */
  formula: string
  /** 适用场景 */
  scene: string
  /** 容错能力 */
  fault: string
  /** RAID50 / RAID60 每组最少盘数，其他级别为 0 */
  minGroupSize: number
  /** 每组校验盘数，其他级别为 0 */
  parityPerGroup: number
  /** 切换级别时每组盘数的默认值（0 表示不适用） */
  defaultGroupSize: number
}

export const RAID_LEVELS: RaidLevel[] = [
  {
    code: 'RAID0',
    minDisks: 2,
    formula: 'n × 单盘容量',
    scene: '临时数据、缓存、可重建的中间结果',
    fault: '无冗余，任意一块盘故障即全部数据丢失',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  },
  {
    code: 'RAID1',
    minDisks: 2,
    formula: '⌊n/2⌋ × 单盘容量',
    scene: '系统盘、小容量高可靠场景',
    fault: '每个镜像组可坏 1 块',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  },
  {
    code: 'RAID5',
    minDisks: 3,
    formula: '(n − 1) × 单盘容量',
    scene: '读多写少的文件服务、备份存储',
    fault: '可坏 1 块',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  },
  {
    code: 'RAID6',
    minDisks: 4,
    formula: '(n − 2) × 单盘容量',
    scene: '大容量盘、重建窗口长的归档存储',
    fault: '可坏 2 块',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  },
  {
    code: 'RAID10',
    minDisks: 4,
    formula: '(n ÷ 2) × 单盘容量',
    scene: '数据库、虚拟化等对 IO 与可靠性要求高的场景',
    fault: '每个镜像组可坏 1 块',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  },
  {
    code: 'RAID50',
    minDisks: 6,
    formula: '组数 × (每组盘数 − 1) × 单盘容量',
    scene: '容量与性能兼顾的中大型阵列',
    fault: '每组可坏 1 块',
    minGroupSize: 3,
    parityPerGroup: 1,
    defaultGroupSize: 5
  },
  {
    code: 'RAID60',
    minDisks: 8,
    formula: '组数 × (每组盘数 − 2) × 单盘容量',
    scene: '大容量、高可靠要求的分层存储',
    fault: '每组可坏 2 块',
    minGroupSize: 4,
    parityPerGroup: 2,
    defaultGroupSize: 6
  },
  {
    code: 'JBOD',
    minDisks: 1,
    formula: 'n × 单盘容量',
    scene: '单盘直通或简单容量叠加，无冗余',
    fault: '无冗余，单盘故障仅影响该盘数据',
    minGroupSize: 0,
    parityPerGroup: 0,
    defaultGroupSize: 0
  }
]

/** 按级别代码取配置，未知代码退回 RAID5 */
export function raidLevelOf(code: string): RaidLevel {
  for (let i = 0; i < RAID_LEVELS.length; i++) {
    if (RAID_LEVELS[i].code === code) {
      return RAID_LEVELS[i]
    }
  }
  return RAID_LEVELS[2]
}

/** 级别代码的下标（chip 选中用），未知代码返回 RAID5 的下标 */
export function raidLevelIndexOf(code: string): number {
  for (let i = 0; i < RAID_LEVELS.length; i++) {
    if (RAID_LEVELS[i].code === code) {
      return i
    }
  }
  return 2
}

/** 是否 RAID50 / RAID60（需要每组盘数） */
export function hasGroupSize(code: string): boolean {
  return code === 'RAID50' || code === 'RAID60'
}

/** 对照表一行的小字：最少盘数 + 容错能力 */
export function levelMetaText(level: RaidLevel): string {
  return `最少 ${level.minDisks} 盘 · ${level.fault}`
}

/** 磁盘数量取整并夹在 1 - 512 */
export function clampDisks(value: number): number {
  if (!isFinite(value)) {
    return 1
  }
  const disks = Math.floor(value)
  if (disks < 1) {
    return 1
  }
  if (disks > MAX_DISKS) {
    return MAX_DISKS
  }
  return disks
}

/** 容量 → 文本：≥ 1 TB 用 TB，否则换算成 GB（0.5 TB → 500 GB） */
export function capText(tb: number): string {
  if (!isFinite(tb) || tb <= 0) {
    return '0'
  }
  if (tb >= 1) {
    return `${formatFixed(tb, 2)} TB`
  }
  return `${formatFixed(tb * 1000, 2)} GB`
}

/** 容量利用率文本：87.5% */
export function efficiencyText(percent: number): string {
  if (!isFinite(percent)) {
    return '0%'
  }
  return `${formatFixed(percent, 2)}%`
}

export type RaidInput = {
  level: string
  /** 总盘数（含热备） */
  disks: number
  /** 单盘容量数值 */
  capacity: number
  /** 'TB' 或 'GB' */
  unit: string
  /** 热备盘数 */
  spare: number
  /** 每组盘数（仅 RAID50 / RAID60 使用） */
  groupSize: number
}

export type RaidResult = {
  ok: boolean
  error: string
  level: string
  /** 总盘数（含热备） */
  totalDisks: number
  /** 参与阵列的数据盘（已扣除热备） */
  dataDisks: number
  spareCount: number
  /** 实际计入容量的数据盘 */
  usableDisks: number
  /** 校验盘 */
  parityDisks: number
  /** 未能加入阵列的盘 */
  unusedDisks: number
  /** 分组数与每组盘数（RAID50 / RAID60 才有意义） */
  groups: number
  groupSize: number
  /** 单盘容量（TB） */
  diskTB: number
  usableTB: number
  rawTB: number
  spareTB: number
  overheadTB: number
  usableTiB: number
  efficiency: number
  /** 展示用文本 */
  usableText: string
  rawText: string
  overheadText: string
  spareText: string
  tibText: string
  efficiencyPercentText: string
  allocText: string
  groupText: string
  unusedText: string
  faultText: string
}

/** 空结果（错误时也保持字段齐全，界面不必判空） */
function emptyResult(
  levelCode: string,
  totalDisks: number,
  dataDisks: number,
  spareCount: number,
  diskTB: number
): RaidResult {
  const rawTB = diskTB > 0 ? totalDisks * diskTB : 0
  const spareTB = diskTB > 0 ? spareCount * diskTB : 0
  return {
    ok: false,
    error: '',
    level: levelCode,
    totalDisks,
    dataDisks,
    spareCount,
    usableDisks: 0,
    parityDisks: 0,
    unusedDisks: 0,
    groups: 1,
    groupSize: dataDisks,
    diskTB,
    usableTB: 0,
    rawTB,
    spareTB,
    overheadTB: rawTB,
    usableTiB: 0,
    efficiency: 0,
    usableText: '0',
    rawText: capText(rawTB),
    overheadText: capText(rawTB),
    spareText: capText(spareTB),
    tibText: '0 TiB',
    efficiencyPercentText: '0%',
    allocText: `数据盘 ${dataDisks} 块 · 冗余 0 块 · 热备 ${spareCount} 块`,
    groupText: '',
    unusedText: '',
    faultText: raidLevelOf(levelCode).fault
  }
}

/** 计算结果（校验失败时 ok = false，error 为中文原因） */
export function computeRaid(input: RaidInput): RaidResult {
  const level = raidLevelOf(input.level)
  const totalDisks = clampDisks(input.disks)
  let spareCount = Math.floor(input.spare)
  if (!isFinite(spareCount) || spareCount < 0) {
    spareCount = 0
  }
  if (spareCount > totalDisks) {
    spareCount = totalDisks
  }
  const dataDisks = totalDisks - spareCount
  const diskTB = input.unit === 'GB' ? input.capacity / 1000 : input.capacity
  const result = emptyResult(level.code, totalDisks, dataDisks, spareCount, diskTB)
  if (!isFinite(diskTB) || diskTB <= 0) {
    result.error = '请填写单盘容量'
    return result
  }
  if (dataDisks < level.minDisks) {
    result.error = `${level.code} 至少需要 ${level.minDisks} 块数据盘（当前 ${dataDisks} 块，已扣除热备）`
    return result
  }

  // 按级别推可用盘数与未用盘数
  let groups = 1
  let groupSize = dataDisks
  let usableDisks = 0
  let unusedDisks = 0
  if (level.code === 'RAID0' || level.code === 'JBOD') {
    usableDisks = dataDisks
  } else if (level.code === 'RAID1' || level.code === 'RAID10') {
    if (level.code === 'RAID10' && dataDisks % 2 !== 0) {
      result.error = 'RAID10 需要偶数块数据盘，才能组成完整镜像组'
      return result
    }
    groupSize = 2
    usableDisks = Math.floor(dataDisks / 2)
    groups = usableDisks
    unusedDisks = dataDisks % 2
  } else if (level.code === 'RAID5') {
    usableDisks = dataDisks - 1
  } else if (level.code === 'RAID6') {
    usableDisks = dataDisks - 2
  } else {
    // RAID50 / RAID60
    let group = Math.floor(input.groupSize)
    if (!isFinite(group) || group <= 0) {
      group = level.defaultGroupSize
    }
    if (group < level.minGroupSize) {
      result.error = `${level.code} 每组至少 ${level.minGroupSize} 块盘（当前 ${group} 块）`
      return result
    }
    groupSize = group
    groups = Math.floor(dataDisks / group)
    if (groups < 2) {
      result.error = `${level.code} 至少需要 2 个完整分组，当前只有 ${groups} 组，请减少每组盘数或增加磁盘`
      return result
    }
    usableDisks = groups * (group - level.parityPerGroup)
    unusedDisks = dataDisks % group
  }

  const parityDisks = Math.max(0, dataDisks - usableDisks - unusedDisks)
  const usableTB = usableDisks * diskTB
  const rawTB = totalDisks * diskTB
  const spareTB = spareCount * diskTB
  const overheadTB = Math.max(0, rawTB - usableTB)
  const usableTiB = usableTB * TB_TO_TIB
  const efficiency = rawTB > 0 ? (usableTB / rawTB) * 100 : 0

  result.ok = true
  result.usableDisks = usableDisks
  result.parityDisks = parityDisks
  result.unusedDisks = unusedDisks
  result.groups = groups
  result.groupSize = groupSize
  result.usableTB = usableTB
  result.rawTB = rawTB
  result.spareTB = spareTB
  result.overheadTB = overheadTB
  result.usableTiB = usableTiB
  result.efficiency = efficiency
  result.usableText = capText(usableTB)
  result.rawText = capText(rawTB)
  result.overheadText = capText(overheadTB)
  result.spareText = capText(spareTB)
  result.tibText = `${formatFixed(usableTiB, 2)} TiB`
  result.efficiencyPercentText = efficiencyText(efficiency)
  result.allocText = `数据盘 ${usableDisks} 块 · 冗余 ${parityDisks} 块 · 热备 ${spareCount} 块`
  result.groupText = hasGroupSize(level.code)
    ? `${groups} 组 × ${groupSize} 盘（每组 ${level.parityPerGroup} 块校验）`
    : ''
  result.unusedText =
    unusedDisks > 0 ? `有 ${unusedDisks} 块数据盘未参与阵列（可考虑作为热备）` : ''
  return result
}

/** 冗余盘的名字：镜像级别的冗余是副本，校验级别是校验盘 */
export function redundancyName(code: string): string {
  if (code === 'RAID1' || code === 'RAID10') {
    return '镜像副本'
  }
  if (code === 'RAID50' || code === 'RAID60') {
    return '各组校验'
  }
  if (code === 'RAID5' || code === 'RAID6') {
    return '校验盘'
  }
  return '无冗余'
}

export type RaidRow = {
  label: string
  value: string
}

/** 结果明细行（点行复制） */
export function buildRows(result: RaidResult): RaidRow[] {
  const rows: RaidRow[] = []
  if (!result.ok) {
    return rows
  }
  rows.push({ label: '裸容量', value: result.rawText })
  rows.push({ label: '冗余 + 热备', value: result.overheadText })
  rows.push({ label: '容量利用率', value: result.efficiencyPercentText })
  rows.push({ label: '冗余盘', value: `${result.parityDisks} 块（${redundancyName(result.level)}）` })
  rows.push({ label: '磁盘分配', value: result.allocText })
  if (result.groupText !== '') {
    rows.push({ label: '分组', value: result.groupText })
  }
  rows.push({ label: '容错能力', value: result.faultText })
  if (result.unusedText !== '') {
    rows.push({ label: '未参与阵列', value: result.unusedText })
  }
  return rows
}

export type RaidPreset = {
  label: string
  level: string
  disks: number
  capacity: number
  unit: string
  spare: number
  groupSize: number
}

/** 常见配置，一键填入 */
export const RAID_PRESETS: RaidPreset[] = [
  { label: '4 盘 4TB RAID5', level: 'RAID5', disks: 4, capacity: 4, unit: 'TB', spare: 0, groupSize: 0 },
  { label: '8 盘 8TB RAID6', level: 'RAID6', disks: 8, capacity: 8, unit: 'TB', spare: 1, groupSize: 0 },
  { label: '12 盘 1.2TB RAID10', level: 'RAID10', disks: 12, capacity: 1.2, unit: 'TB', spare: 0, groupSize: 0 },
  { label: '24 盘 16TB RAID60', level: 'RAID60', disks: 24, capacity: 16, unit: 'TB', spare: 2, groupSize: 4 }
]

// ---------------------------------------------------------------- 记住上次配置

const DRAFT_KEY = 'raid-calc-input'

export type RaidDraft = {
  level: string
  disks: string
  capacity: string
  unit: string
  spare: string
  groupSize: string
}

/** 默认配置（8 盘 × 4 TB，RAID5，无热备） */
export function defaultRaidDraft(): RaidDraft {
  return { level: 'RAID5', disks: '8', capacity: '4', unit: 'TB', spare: '0', groupSize: '5' }
}

/** 读取上次配置（坏数据一律回到默认） */
export function loadRaidDraft(): RaidDraft {
  const draft = defaultRaidDraft()
  const raw = readStorage(DRAFT_KEY)
  if (raw === '') {
    return draft
  }
  const parts = raw.split('\n')
  if (parts.length < 6) {
    return draft
  }
  // 逐个字段校验，坏数据只回落该字段
  draft.level = raidLevelOf(parts[0]).code
  const disks = parseFloat(parts[1])
  if (isFinite(disks) && disks >= 1) {
    draft.disks = parts[1]
  }
  const capacity = parseFloat(parts[2])
  if (isFinite(capacity) && capacity > 0) {
    draft.capacity = parts[2]
  }
  draft.unit = parts[3] === 'GB' ? 'GB' : 'TB'
  const spare = parseFloat(parts[4])
  if (isFinite(spare) && spare >= 0) {
    draft.spare = parts[4]
  }
  const groupSize = parseFloat(parts[5])
  if (isFinite(groupSize) && groupSize >= 0) {
    draft.groupSize = parts[5]
  }
  return draft
}

/** 保存配置 */
export function saveRaidDraft(draft: RaidDraft): void {
  writeStorage(
    DRAFT_KEY,
    `${draft.level}\n${draft.disks}\n${draft.capacity}\n${draft.unit}\n${draft.spare}\n${draft.groupSize}`
  )
}
