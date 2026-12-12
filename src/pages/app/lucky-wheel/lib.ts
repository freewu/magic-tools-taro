// 抽奖转盘逻辑：奖项（名称 / 权重 / 颜色）、本地保存、中奖记录、转盘几何与带权抽取
//
// 转盘用 canvas 画「填满的扇区」：颜色铺满整个扇区，扇区边界与外圈用同一个边框色（默认红）。
// 转动时每帧把角度叠加进绘制（不依赖 CSS transform，小程序 canvas 上 transform 不可靠）。

import { readStorage, writeStorage } from '../../../common/storage'

/** 奖项：名称 + 权重（决定中奖概率）+ 扇区颜色（空串表示用默认调色板） */
export type Prize = {
  name: string
  weight: number
  color: string
}

/** 中奖记录：奖项名 + 中奖时间（毫秒时间戳） */
export type WheelRecord = {
  name: string
  time: number
}

export function prizeOf(name: string, weight = 1, color = ''): Prize {
  return { name, weight, color }
}

// 保存键：奖项沿用旧键（旧格式是按行只有名称，解析时自动兼容）
const PRIZES_KEY = 'lucky-wheel-prizes'
const BORDER_KEY = 'lucky-wheel-border'
const RECORDS_KEY = 'lucky-wheel-records'
export const SOUND_KEY = 'lucky-wheel-sound'
export const VIBRATE_KEY = 'lucky-wheel-vibrate'

/** 奖项数量上限（扇区太多文字会挤成一团） */
export const MAX_PRIZES = 12
/** 权重范围 */
export const MIN_WEIGHT = 1
export const MAX_WEIGHT = 99
/** 中奖记录保留条数 */
export const MAX_RECORDS = 10

/** 边框默认红色；可选色板（设置页展示） */
export const BORDER_DEFAULT = '#E54D42'
export const BORDER_PRESETS: string[] = ['#E54D42', '#007AFF', '#F5A623', '#2C3E50']

// 以下几何常数是「540rpx 设计稿」上的尺寸，绘制时按实际画布大小等比缩放
export const WHEEL_R = 270
/** 外圈边框宽度（居中压在半径上） */
export const WHEEL_RIM = 10
/** 奖项文字：沿半径方向从内到外排布，两端各留出中心按钮与外圈 */
export const TEXT_INNER = 100
export const TEXT_OUTER = 250
/** 扇区默认填充色（浅色底 + 深色字，相邻扇区不同色）；奖项自己设了颜色就用奖项的 */
export const SECTOR_PRESETS: string[] = [
  '#FFE9E9',
  '#E8F1FF',
  '#FFF6E0',
  '#E6F7EE',
  '#F1EAFF',
  '#E6F7FA',
  '#FDECF3',
  '#EEF0FF'
]
/** 文字颜色（浅底上可读） */
export const TEXT_COLOR = '#3A4A63'

const DEG = Math.PI / 180
// 存储里表示「用默认颜色」的占位符（空串无法出现在 TSV 行里）
const COLOR_NONE = '-'

// ---------------------------------------------------------------- 解析 / 序列化

function clampWeight(value: number): number {
  let w = Math.round(value)
  if (!(w >= MIN_WEIGHT)) {
    w = MIN_WEIGHT
  }
  if (w > MAX_WEIGHT) {
    w = MAX_WEIGHT
  }
  return w
}

/** 去掉名称里的分隔符与两端空白，避免破坏存储格式 */
function cleanName(raw: string): string {
  return raw.replace(/[\t\r\n]/g, ' ').trim()
}

/** 解析存储文本：每行「名称 \t 权重 \t 颜色」；只有名称的行是旧数据，按权重 1 + 默认色处理 */
export function parsePrizes(raw: string): Prize[] {
  const list: Prize[] = []
  if (raw === '') {
    return list
  }
  const lines = raw.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim() === '') {
      continue
    }
    const cells = line.split('\t')
    const name = cleanName(cells[0])
    if (name === '') {
      continue
    }
    let exists = false
    for (let j = 0; j < list.length; j++) {
      if (list[j].name === name) {
        exists = true
        break
      }
    }
    if (exists) {
      continue
    }
    let weight = MIN_WEIGHT
    if (cells.length > 1) {
      const w = parseInt(cells[1], 10)
      if (!isNaN(w)) {
        weight = clampWeight(w)
      }
    }
    let color = ''
    if (cells.length > 2) {
      const c = cells[2].trim()
      color = c === COLOR_NONE ? '' : c
    }
    list.push(prizeOf(name, weight, color))
    if (list.length >= MAX_PRIZES) {
      break
    }
  }
  return list
}

/** 序列化成存储文本（也是「每行一项」的人类可读格式） */
export function joinPrizes(list: Prize[]): string {
  const lines: string[] = []
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    const color = p.color === '' ? COLOR_NONE : p.color
    lines.push(p.name + '\t' + clampWeight(p.weight).toString() + '\t' + color)
  }
  return lines.join('\n')
}

export function loadPrizes(): Prize[] {
  return parsePrizes(readStorage(PRIZES_KEY))
}

export function savePrizes(list: Prize[]): void {
  writeStorage(PRIZES_KEY, joinPrizes(list))
}

// ---------------------------------------------------------------- 奖池编辑（都返回新数组，便于触发刷新）

/** 追加奖项：名称去重、超出上限或名称为空时原样返回 */
export function appendPrize(list: Prize[], rawName: string): Prize[] {
  const name = cleanName(rawName)
  if (name === '' || list.length >= MAX_PRIZES) {
    return list.slice()
  }
  for (let i = 0; i < list.length; i++) {
    if (list[i].name === name) {
      return list.slice()
    }
  }
  // 新奖项默认用调色板里没被占用的颜色（占满则交给默认取色规则）
  return list.concat(prizeOf(name, MIN_WEIGHT, ''))
}

export function removePrizeAt(list: Prize[], index: number): Prize[] {
  return list.filter((_item, i) => i !== index)
}

/** 权重加 delta（可正可负），结果夹在 MIN_WEIGHT ~ MAX_WEIGHT */
export function bumpWeight(list: Prize[], index: number, delta: number): Prize[] {
  return list.map((p, i) =>
    i === index ? prizeOf(p.name, clampWeight(p.weight + delta), p.color) : p
  )
}

/** 设置颜色：传空串表示恢复默认调色板 */
export function setPrizeColor(list: Prize[], index: number, color: string): Prize[] {
  return list.map((p, i) => (i === index ? prizeOf(p.name, p.weight, color) : p))
}

/** 整体改名（设置页暂时没有入口，保留给以后的批量导入） */
export function renamePrize(list: Prize[], index: number, rawName: string): Prize[] {
  const name = cleanName(rawName)
  if (name === '') {
    return list
  }
  return list.map((p, i) => (i === index ? prizeOf(name, p.weight, p.color) : p))
}

/** 权重总和（用于展示概率） */
export function totalWeight(list: Prize[]): number {
  let sum = 0
  for (let i = 0; i < list.length; i++) {
    sum += clampWeight(list[i].weight)
  }
  return sum
}

/** 第 index 项的中奖概率，形如 "25%" / "8.3%" */
export function percentOf(list: Prize[], index: number): string {
  const total = totalWeight(list)
  if (total <= 0 || index < 0 || index >= list.length) {
    return '0%'
  }
  const p = (clampWeight(list[index].weight) * 100) / total
  const rounded = Math.round(p * 10) / 10
  return (rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)) + '%'
}

/** 按权重抽一个下标：权重越大中奖概率越高；总和异常时退化为等概率 */
export function pickPrizeIndex(list: Prize[]): number {
  const count = list.length
  if (count < 1) {
    return -1
  }
  const total = totalWeight(list)
  if (total <= 0) {
    return Math.floor(Math.random() * count)
  }
  let r = Math.random() * total
  for (let i = 0; i < count; i++) {
    r -= clampWeight(list[i].weight)
    if (r < 0) {
      return i
    }
  }
  return count - 1
}

// ---------------------------------------------------------------- 边框颜色

export function loadBorderColor(): string {
  const text = readStorage(BORDER_KEY)
  return text === '' ? BORDER_DEFAULT : text
}

export function saveBorderColor(color: string): void {
  writeStorage(BORDER_KEY, color)
}

// ---------------------------------------------------------------- 音效 / 震动开关（默认都开）

export function loadFlag(key: string): boolean {
  return readStorage(key) !== 'off'
}

export function saveFlag(key: string, on: boolean): void {
  writeStorage(key, on ? 'on' : 'off')
}

// ---------------------------------------------------------------- 中奖记录

export function parseRecords(raw: string): WheelRecord[] {
  const list: WheelRecord[] = []
  if (raw === '') {
    return list
  }
  const lines = raw.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim() === '') {
      continue
    }
    const cells = line.split('\t')
    if (cells.length < 2) {
      continue
    }
    const time = parseInt(cells[0], 10)
    const name = cleanName(cells[1])
    if (isNaN(time) || name === '') {
      continue
    }
    list.push({ name, time })
    if (list.length >= MAX_RECORDS) {
      break
    }
  }
  return list
}

export function joinRecords(list: WheelRecord[]): string {
  const lines: string[] = []
  for (let i = 0; i < list.length; i++) {
    lines.push(Math.round(list[i].time).toString() + '\t' + list[i].name)
  }
  return lines.join('\n')
}

export function loadRecords(): WheelRecord[] {
  return parseRecords(readStorage(RECORDS_KEY))
}

export function saveRecords(list: WheelRecord[]): void {
  writeStorage(RECORDS_KEY, joinRecords(list))
}

/** 记一条中奖：新的在最前，最多保留 MAX_RECORDS 条 */
export function addRecord(list: WheelRecord[], name: string): WheelRecord[] {
  const next: WheelRecord[] = [{ name, time: Date.now() }]
  for (let i = 0; i < list.length && next.length < MAX_RECORDS; i++) {
    next.push(list[i])
  }
  return next
}

export function clearRecords(): WheelRecord[] {
  writeStorage(RECORDS_KEY, '')
  return []
}

function pad2(v: number): string {
  return v < 10 ? '0' + v.toString() : v.toString()
}

/** 记录时间：同一天只显示 "HH:mm"，否则 "MM-DD HH:mm" */
export function formatRecordTime(ms: number): string {
  const d = new Date(Math.round(ms))
  const now = new Date()
  const hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes())
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return hm
  }
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + hm
}

// ---------------------------------------------------------------- 转盘几何

/** 每个扇区的角度（度） */
export function sectorAngle(count: number): number {
  return count > 0 ? 360 / count : 360
}

/** 扇区默认填充色：按序号取色，首尾相邻时错开一位，避免最后一个和第一个同色 */
export function defaultSectorColor(index: number, count: number): string {
  const len = SECTOR_PRESETS.length
  let i = index % len
  if (count > 2 && index === count - 1 && i === 0) {
    i = 1
  }
  return SECTOR_PRESETS[i]
}

/** 扇区实际填充色：奖项自定义优先 */
export function prizeFillColor(prize: Prize, index: number, count: number): string {
  return prize.color === '' ? defaultSectorColor(index, count) : prize.color
}

/** 扇区中心角度（度）：0 度指向正上方，顺时针 */
export function sectorCenter(index: number, count: number): number {
  return (index + 0.5) * sectorAngle(count)
}

/** 文字中心所在半径（rpx） */
export function textRadius(): number {
  return (TEXT_INNER + TEXT_OUTER) / 2
}

/** 文字可用的径向长度（rpx） */
export function textMaxWidth(): number {
  return TEXT_OUTER - TEXT_INNER
}

/** 字号：文字越长字号越小；同时受扇区在内侧的弦长限制，避免压到相邻扇区的边框 */
export function labelFontSize(prizes: Prize[], count: number): number {
  let longest = 0
  for (let i = 0; i < prizes.length; i++) {
    if (prizes[i].name.length > longest) {
      longest = prizes[i].name.length
    }
  }
  if (longest < 1) {
    return 20
  }
  let font = Math.floor(textMaxWidth() / longest)
  const chord = 2 * TEXT_INNER * Math.sin(((sectorAngle(count) / 2) * Math.PI) / 180) * 0.8
  const byChord = Math.floor(chord * 0.8)
  if (font > byChord) {
    font = byChord
  }
  if (font > 26) {
    font = 26
  }
  if (font < 11) {
    font = 11
  }
  return font
}

/** 指针（正上方）指向的扇区：转盘顺时针转 angle 度后，指针看到的是 360-angle */
export function indexAtPointer(count: number, angle: number): number {
  if (count < 1) {
    return -1
  }
  let a = -angle % 360
  if (a < 0) {
    a += 360
  }
  let index = Math.floor(a / sectorAngle(count))
  if (index < 0) {
    index = 0
  }
  if (index >= count) {
    index = 0
  }
  return index
}

/** 中奖扇区停在指针下方所需的最终角度：至少转 turns 整圈 */
export function targetAngle(from: number, target: number, count: number, turns: number): number {
  // 扇区中央在正上方时角度为 0，所以终值对 360 取 −(target+0.5)*angle
  const center = (target + 0.5) * sectorAngle(count)
  const want = (((-center % 360) + 360) % 360)
  const base = from + 360 * turns
  const baseMod = ((base % 360) + 360) % 360
  let delta = want - baseMod
  if (delta < 0) {
    delta += 360
  }
  return base + delta
}

/**
 * 扇形路径（SVG 用）：0 度指向正上方、顺时针。
 * RN 端没有 canvas，用 react-native-svg 画同一套扇区。
 */
export function sectorPathOf(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const s = ((startDeg - 90) * DEG)
  const e = ((endDeg - 90) * DEG)
  const x1 = cx + r * Math.cos(s)
  const y1 = cy + r * Math.sin(s)
  const x2 = cx + r * Math.cos(e)
  const y2 = cy + r * Math.sin(e)
  const large = endDeg - startDeg > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`
}

/** 文字中心坐标（SVG 用）：扇区中心方向、半径 mid 处 */
export function labelPointOf(
  cx: number,
  cy: number,
  index: number,
  count: number,
  mid: number,
  angle: number
): { x: number; y: number; rotate: number } {
  const deg = sectorCenter(index, count) + angle
  const rad = ((deg - 90) * Math.PI) / 180
  return {
    x: cx + mid * Math.cos(rad),
    y: cy + mid * Math.sin(rad),
    rotate: deg - 90
  }
}

// ---------------------------------------------------------------- 示例数据

/** 「填入示例」用：权重不同才能看出概率设置的效果 */
export function samplePrizes(): Prize[] {
  return [
    prizeOf('谢谢参与', 30),
    prizeOf('再来一次', 20),
    prizeOf('10 积分', 16),
    prizeOf('50 积分', 12),
    prizeOf('100 积分', 10),
    prizeOf('优惠券', 7),
    prizeOf('蓝牙耳机', 3),
    prizeOf('神秘大奖', 2)
  ]
}
