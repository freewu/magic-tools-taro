// 时间转换：时间戳 / 日期字符串 ⇄ 各种时间格式（含卫星导航与天文时间系统）
//
// 纯逻辑，不依赖界面。输入解析自己实现（不用 Date 的字符串解析、也不用 Date.UTC），
// 这样各端结果完全一致。
//
// 支持输入：
//   10 位时间戳（秒） / 13 位时间戳（毫秒） / 16 位时间戳（微秒）
//   YYYY-MM-DD HH:mm:ss（本地时间；也可写 2024/1/2 3:4:5）
//   YYYY-MM-DDTHH:mm:ssZ（UTC，末位 Z）
//   YYYY-MM-DDTHH:mm:ss+08:00（带时区偏移，也支持 +0800 写法）
//   YYYYMMDD（8 位纯数字按日期处理）
//
// 卫星导航 / 天文时间系统的口径见下文各函数注释。

import { readStorage, writeStorage } from '../../../common/storage'

// ---------------------------------------------------------------- 数字 / 公历基础

/** 整数转文本：不走科学计数法（时间戳这类大数要原样展示） */
export function intText(value: number): string {
  if (!isFinite(value)) {
    return '0'
  }
  return `${Math.round(value)}`
}

/** 补 0 到两位：9 → 09 */
export function pad2(value: number): string {
  const v = Math.round(value)
  return v >= 0 && v <= 9 ? `0${v}` : `${v}`
}

/** 补 0 到三位：7 → 007 */
export function pad3(value: number): string {
  const v = Math.round(value)
  if (v >= 100) {
    return `${v}`
  }
  if (v >= 10) {
    return `0${v}`
  }
  return v >= 0 ? `00${v}` : `${v}`
}

/** 补 0 到四位：年份 999 → 0999 */
export function pad4(value: number): string {
  const v = Math.round(value)
  if (v >= 1000) {
    return `${v}`
  }
  if (v >= 100) {
    return `0${v}`
  }
  if (v >= 10) {
    return `00${v}`
  }
  return v >= 0 ? `000${v}` : `${v}`
}

/** 闰年 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/** 某年某月的天数（month 为 1-12） */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30
  }
  return 31
}

/** 公历 → 自 1970-01-01 起的天数（Howard Hinnant days_from_civil，公元前也能算） */
export function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year
  const era = Math.floor((y >= 0 ? y : y - 399) / 400)
  const yoe = y - era * 400
  const mp = (month + 9) % 12
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

/** 公历字段（按 UTC 口径解释）→ 毫秒时间戳 */
export function utcMsOf(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  milli: number
): number {
  const days = daysFromCivil(year, month, day)
  const seconds = (hour * 60 + minute) * 60 + second
  return days * 86400000 + seconds * 1000 + milli
}

/** 星期序号：0=周日 … 6=周六（days 为自 1970-01-01 起的天数，1970-01-01 是周四） */
export function weekdayOfDays(days: number): number {
  const rest = (days + 4) % 7
  return rest < 0 ? rest + 7 : rest
}

/** 公历字段集合 */
export type CivilTime = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  milli: number
}

/** 时间戳 → 本地公历字段 */
export function localCivil(ms: number): CivilTime {
  const d = new Date(Math.round(ms))
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    second: d.getSeconds(),
    milli: d.getMilliseconds()
  }
}

/** 时间戳 → UTC 公历字段 */
export function utcCivil(ms: number): CivilTime {
  const d = new Date(Math.round(ms))
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    milli: d.getUTCMilliseconds()
  }
}

/** 本地时区偏移（分钟，东经为正：北京时间 = 480） */
export function zoneOffsetMinutes(ms: number): number {
  return -new Date(Math.round(ms)).getTimezoneOffset()
}

/** 本地公历字段 → 毫秒时间戳（含夏令时二次校正） */
export function localMsOf(c: CivilTime): number {
  const guess = utcMsOf(c.year, c.month, c.day, c.hour, c.minute, c.second, c.milli)
  const offset = new Date(guess).getTimezoneOffset()
  let ms = guess + offset * 60000
  const offset2 = new Date(ms).getTimezoneOffset()
  if (offset2 !== offset) {
    ms = guess + offset2 * 60000
  }
  return ms
}

// ---------------------------------------------------------------- 格式化

const WEEK_NAMES: string[] = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const WEEK_EN: string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_EN: string[] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 本地时间：2024-01-02 11:04:05 */
export function formatLocalDateTime(ms: number): string {
  const c = localCivil(ms)
  return `${pad4(c.year)}-${pad2(c.month)}-${pad2(c.day)} ${pad2(c.hour)}:${pad2(c.minute)}:${pad2(c.second)}`
}

/** 本地日期：2024-01-02 */
export function formatLocalDate(ms: number): string {
  const c = localCivil(ms)
  return `${pad4(c.year)}-${pad2(c.month)}-${pad2(c.day)}`
}

/** ISO 8601（UTC）：2024-01-02T03:04:05.123Z */
export function formatISO(ms: number): string {
  const c = utcCivil(ms)
  return `${pad4(c.year)}-${pad2(c.month)}-${pad2(c.day)}T${pad2(c.hour)}:${pad2(c.minute)}:${pad2(c.second)}.${pad3(
    c.milli
  )}Z`
}

/** UTC 字符串（同 Date.toUTCString）：Tue, 02 Jan 2024 03:04:05 GMT */
export function formatUTCString(ms: number): string {
  const c = utcCivil(ms)
  const week = WEEK_EN[weekdayOfDays(Math.floor(ms / 86400000))]
  return `${week}, ${pad2(c.day)} ${MONTH_EN[c.month - 1]} ${pad4(c.year)} ${pad2(c.hour)}:${pad2(
    c.minute
  )}:${pad2(c.second)} GMT`
}

/** 时区偏移后缀：+0800 / -0500（RFC 2822 用） */
export function formatOffsetSuffix(minutes: number): string {
  const negative = minutes < 0
  const abs = Math.abs(Math.round(minutes))
  return `${negative ? '-' : '+'}${pad2(Math.floor(abs / 60))}${pad2(abs % 60)}`
}

/** RFC 2822（带本地时区）：Tue, 02 Jan 2024 11:04:05 +0800 */
export function formatRFC2822(ms: number): string {
  const c = localCivil(ms)
  const week = WEEK_EN[weekdayOfDays(daysFromCivil(c.year, c.month, c.day))]
  return `${week}, ${pad2(c.day)} ${MONTH_EN[c.month - 1]} ${pad4(c.year)} ${pad2(c.hour)}:${pad2(
    c.minute
  )}:${pad2(c.second)} ${formatOffsetSuffix(zoneOffsetMinutes(ms))}`
}

/** 中文星期 */
export function formatWeekday(ms: number): string {
  const c = localCivil(ms)
  return WEEK_NAMES[weekdayOfDays(daysFromCivil(c.year, c.month, c.day))]
}

/** 本地时区：UTC+08:00 / UTC-05:00 / UTC+05:30 */
export function formatZone(ms: number): string {
  const suffix = formatOffsetSuffix(zoneOffsetMinutes(ms))
  return `UTC${suffix.substring(0, 3)}:${suffix.substring(3, 5)}`
}

/** 格洛纳斯时间：UTC+3（莫斯科）墙上时间，不带后缀 */
export function glonassText(ms: number): string {
  const c = utcCivil(ms + 3 * 3600000)
  return `${pad4(c.year)}-${pad2(c.month)}-${pad2(c.day)} ${pad2(c.hour)}:${pad2(c.minute)}:${pad2(c.second)}`
}

/** 距今多久：3 天前 / 2 小时后 */
export function relativeText(ms: number, nowMs: number): string {
  const diff = nowMs - ms
  const abs = Math.abs(diff)
  if (abs < 1000) {
    return '就是现在'
  }
  const suffix = diff > 0 ? '前' : '后'
  let body = ''
  if (abs < 60000) {
    body = `${intText(Math.floor(abs / 1000))} 秒`
  } else if (abs < 3600000) {
    body = `${intText(Math.floor(abs / 60000))} 分钟`
  } else if (abs < 86400000) {
    body = `${intText(Math.floor(abs / 3600000))} 小时`
  } else {
    const days = abs / 86400000
    if (days < 45) {
      body = `${intText(Math.floor(days))} 天`
    } else if (days < 365) {
      body = `${intText(Math.floor(days / 30.44))} 个月`
    } else {
      body = `${(days / 365.25).toFixed(1)} 年`
    }
  }
  return body + suffix
}

// ---------------------------------------------------------------- 卫星导航 / 天文时间系统

export type JulianDay = {
  jd: number
  mjd: number
}

/** 儒略日 JD（自公元前 4713-01-01 正午）与简化儒略日 MJD = JD - 2400000.5 */
export function julianDayOf(ms: number): JulianDay {
  // unix 历元（1970-01-01T00:00:00Z）的 JD = 2440587.5
  const jd = ms / 86400000 + 2440587.5
  return { jd, mjd: jd - 2400000.5 }
}

export type LeapEntry = {
  /** 该 UTC 时刻起生效 */
  ms: number
  /** 差值秒 */
  diff: number
}

/** TAI-UTC 闰秒表（1972-01-01 引入闰秒；1970 / 1971 按 10 秒近似） */
export const LEAP_TAI_UTC: LeapEntry[] = [
  { ms: utcMsOf(1972, 1, 1, 0, 0, 0, 0), diff: 10 },
  { ms: utcMsOf(1972, 7, 1, 0, 0, 0, 0), diff: 11 },
  { ms: utcMsOf(1973, 1, 1, 0, 0, 0, 0), diff: 12 },
  { ms: utcMsOf(1974, 1, 1, 0, 0, 0, 0), diff: 13 },
  { ms: utcMsOf(1975, 1, 1, 0, 0, 0, 0), diff: 14 },
  { ms: utcMsOf(1976, 1, 1, 0, 0, 0, 0), diff: 15 },
  { ms: utcMsOf(1977, 1, 1, 0, 0, 0, 0), diff: 16 },
  { ms: utcMsOf(1978, 1, 1, 0, 0, 0, 0), diff: 17 },
  { ms: utcMsOf(1979, 1, 1, 0, 0, 0, 0), diff: 18 },
  { ms: utcMsOf(1980, 1, 1, 0, 0, 0, 0), diff: 19 },
  { ms: utcMsOf(1981, 7, 1, 0, 0, 0, 0), diff: 20 },
  { ms: utcMsOf(1982, 7, 1, 0, 0, 0, 0), diff: 21 },
  { ms: utcMsOf(1983, 7, 1, 0, 0, 0, 0), diff: 22 },
  { ms: utcMsOf(1985, 7, 1, 0, 0, 0, 0), diff: 23 },
  { ms: utcMsOf(1988, 1, 1, 0, 0, 0, 0), diff: 24 },
  { ms: utcMsOf(1990, 1, 1, 0, 0, 0, 0), diff: 25 },
  { ms: utcMsOf(1991, 1, 1, 0, 0, 0, 0), diff: 26 },
  { ms: utcMsOf(1992, 7, 1, 0, 0, 0, 0), diff: 27 },
  { ms: utcMsOf(1993, 7, 1, 0, 0, 0, 0), diff: 28 },
  { ms: utcMsOf(1994, 7, 1, 0, 0, 0, 0), diff: 29 },
  { ms: utcMsOf(1996, 1, 1, 0, 0, 0, 0), diff: 30 },
  { ms: utcMsOf(1997, 7, 1, 0, 0, 0, 0), diff: 31 },
  { ms: utcMsOf(1999, 1, 1, 0, 0, 0, 0), diff: 32 },
  { ms: utcMsOf(2006, 1, 1, 0, 0, 0, 0), diff: 33 },
  { ms: utcMsOf(2009, 1, 1, 0, 0, 0, 0), diff: 34 },
  { ms: utcMsOf(2012, 7, 1, 0, 0, 0, 0), diff: 35 },
  { ms: utcMsOf(2015, 7, 1, 0, 0, 0, 0), diff: 36 },
  { ms: utcMsOf(2017, 1, 1, 0, 0, 0, 0), diff: 37 }
]

/** 某 UTC 时刻的 TAI-UTC 差值（秒） */
export function taiMinusUtc(utcMs: number): number {
  let value = 10
  for (let i = 0; i < LEAP_TAI_UTC.length; i++) {
    if (utcMs >= LEAP_TAI_UTC[i].ms) {
      value = LEAP_TAI_UTC[i].diff
    } else {
      break
    }
  }
  return value
}

const WEEK_SEC = 604800

export type WeekTow = {
  week: number
  tow: number
  total: number
}

/** 总秒数 → 周 + 周内秒 */
function splitWeek(total: number): WeekTow {
  const week = Math.floor(total / WEEK_SEC)
  return { week, tow: total - week * WEEK_SEC, total }
}

/**
 * GPS 时间：连续秒计数（不含闰秒），历元 1980-01-06 00:00:00 UTC（unix 315964800）。
 * 当时 TAI-UTC = 19 且 GPST = TAI - 19，故 GPST 总秒 = unix 秒 - 历元 + (当前 TAI-UTC - 19)。
 */
export function gpsTimeOf(ms: number): WeekTow {
  const sec = Math.floor(ms / 1000)
  return splitWeek(sec - 315964800 + (taiMinusUtc(ms) - 19))
}

/** 北斗时间（BDT）：历元 2006-01-01 00:00:00 UTC（unix 1136073600），当时 TAI-UTC = 33 且 BDT 与 UTC 同步 */
export function bdtTimeOf(ms: number): WeekTow {
  const sec = Math.floor(ms / 1000)
  return splitWeek(sec - 1136073600 + (taiMinusUtc(ms) - 33))
}

/** 伽利略时间（GST）：与 GPS 同步（GGTO ≈ 0、周对齐），历元 = GPS 第 1024 周起点（1999-08-22） */
export function gstTimeOf(ms: number): WeekTow {
  const gps = gpsTimeOf(ms)
  return splitWeek(gps.total - 1024 * WEEK_SEC)
}

/** 周 + 秒：1234 周 + 5678 秒 */
export function weekSecText(t: WeekTow): string {
  return `${intText(t.week)} 周 + ${intText(t.tow)} 秒`
}

/** 周, 秒：1234, 5678（便于填进 GNSS 工具） */
export function weekCsvText(t: WeekTow): string {
  return `${intText(t.week)}, ${intText(t.tow)}`
}

// ---------------------------------------------------------------- 输入解析

export type TimeParseResult = {
  ok: boolean
  ms: number
  /** 命中的解析方式（展示给用户） */
  mode: string
  error: string
}

/** 单个字符是否是数字 */
function isDigitText(c: string): boolean {
  return c >= '0' && c <= '9'
}

/** 是否全为数字 */
function allDigits(text: string): boolean {
  if (text.length === 0) {
    return false
  }
  for (let i = 0; i < text.length; i++) {
    if (!isDigitText(text.substring(i, i + 1))) {
      return false
    }
  }
  return true
}

/** 纯数字串 → 数值（不用 parseInt，避免各平台差异） */
function digitsValue(text: string): number {
  let value = 0
  for (let i = 0; i < text.length; i++) {
    value = value * 10 + (text.charCodeAt(i) - 48)
  }
  return value
}

/** 字段数值：非法返回 -1（1-4 位数字） */
function fieldValue(text: string): number {
  if (text.length === 0 || text.length > 4) {
    return -1
  }
  for (let i = 0; i < text.length; i++) {
    if (!isDigitText(text.substring(i, i + 1))) {
      return -1
    }
  }
  return digitsValue(text)
}

/** 小数秒 → 毫秒：".1" → 100，".12" → 120，".123" → 123 */
function fractionMilli(text: string): number {
  let digits = ''
  for (let i = 0; i < text.length && digits.length < 3; i++) {
    const c = text.substring(i, i + 1)
    if (!isDigitText(c)) {
      break
    }
    digits += c
  }
  while (digits.length < 3) {
    digits += '0'
  }
  return digitsValue(digits)
}

export type ZoneSplit = {
  /** 去掉时区后缀的部分 */
  core: string
  hasZone: boolean
  /** 时区偏移（分钟，东经为正） */
  minutes: number
}

/** 拆出末尾的时区标记：Z / +08:00 / +0800 */
export function splitZone(text: string): ZoneSplit {
  const n = text.length
  if (n === 0) {
    return { core: text, hasZone: false, minutes: 0 }
  }
  const last = text.substring(n - 1, n)
  if (last === 'Z' || last === 'z') {
    return { core: text.substring(0, n - 1).trim(), hasZone: true, minutes: 0 }
  }
  // ±HH:MM（需要长到足够容纳日期 + 时间）
  if (n >= 12) {
    const tail = text.substring(n - 6, n)
    const sign = tail.substring(0, 1)
    if ((sign === '+' || sign === '-') && tail.substring(3, 4) === ':') {
      const hours = fieldValue(tail.substring(1, 3))
      const minutes = fieldValue(tail.substring(4, 6))
      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        const total = hours * 60 + minutes
        return { core: text.substring(0, n - 6).trim(), hasZone: true, minutes: sign === '-' ? -total : total }
      }
    }
  }
  // ±HHMM
  if (n >= 11) {
    const tail = text.substring(n - 5, n)
    const sign = tail.substring(0, 1)
    if (sign === '+' || sign === '-') {
      const hours = fieldValue(tail.substring(1, 3))
      const minutes = fieldValue(tail.substring(3, 5))
      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        const total = hours * 60 + minutes
        return { core: text.substring(0, n - 5).trim(), hasZone: true, minutes: sign === '-' ? -total : total }
      }
    }
  }
  return { core: text, hasZone: false, minutes: 0 }
}

/** 日期部分 → [年, 月, 日]，失败返回空数组；支持 2024-01-02 / 2024/1/2 / 20240102 */
function parseDateFields(part: string): number[] {
  if (part.length === 8 && allDigits(part)) {
    return [digitsValue(part.substring(0, 4)), digitsValue(part.substring(4, 6)), digitsValue(part.substring(6, 8))]
  }
  const numbers: number[] = []
  let current = ''
  for (let i = 0; i < part.length; i++) {
    const c = part.substring(i, i + 1)
    if (isDigitText(c)) {
      current += c
    } else if (current !== '') {
      numbers.push(digitsValue(current))
      current = ''
    }
  }
  if (current !== '') {
    numbers.push(digitsValue(current))
  }
  return numbers.length === 3 ? numbers : []
}

/** 时间部分 → [时, 分, 秒, 毫秒]，失败返回空数组 */
function parseTimeFields(part: string): number[] {
  const pieces = part.split(':')
  if (pieces.length < 2 || pieces.length > 3) {
    return []
  }
  const hour = fieldValue(pieces[0].trim())
  const minute = fieldValue(pieces[1].trim())
  if (hour < 0 || minute < 0) {
    return []
  }
  let second = 0
  let milli = 0
  if (pieces.length === 3) {
    let secondText = pieces[2].trim()
    const dot = secondText.indexOf('.')
    if (dot >= 0) {
      milli = fractionMilli(secondText.substring(dot + 1))
      secondText = secondText.substring(0, dot)
    }
    second = fieldValue(secondText)
    if (second < 0) {
      return []
    }
  }
  return [hour, minute, second, milli]
}

function failParse(error: string): TimeParseResult {
  return { ok: false, ms: 0, mode: '', error }
}

/** 校验范围（公元 1 - 9999 年） */
function checkRange(ms: number, mode: string): TimeParseResult {
  if (!isFinite(ms)) {
    return failParse('时间超出范围（仅支持公元 1 - 9999 年）')
  }
  const year = new Date(Math.round(ms)).getUTCFullYear()
  if (year < 1 || year > 9999) {
    return failParse('时间超出范围（仅支持公元 1 - 9999 年）')
  }
  return { ok: true, ms: Math.round(ms), mode, error: '' }
}

/** 纯数字：时间戳（8 位按日期 YYYYMMDD 处理） */
function parseTimestampText(text: string): TimeParseResult {
  if (text.length === 10) {
    return checkRange(digitsValue(text) * 1000, '10 位时间戳（秒）')
  }
  if (text.length === 13) {
    return checkRange(digitsValue(text), '13 位时间戳（毫秒）')
  }
  if (text.length === 16) {
    return checkRange(Math.floor(digitsValue(text) / 1000), '16 位时间戳（微秒）')
  }
  if (text.length === 8) {
    return parseDateTimeText(text)
  }
  return failParse('时间戳应为 10 位（秒）、13 位（毫秒）或 16 位（微秒）')
}

/** 日期 / 时间字符串 */
function parseDateTimeText(text: string): TimeParseResult {
  const zone = splitZone(text)
  const core = zone.core
  if (core === '') {
    return failParse('无法识别的时间格式，示例：2024-01-02 03:04:05')
  }
  // 拆日期与时间（T / t / 空格分隔）
  let datePart = core
  let timePart = ''
  for (let i = 0; i < core.length; i++) {
    const c = core.substring(i, i + 1)
    if (c === 'T' || c === 't' || c === ' ') {
      datePart = core.substring(0, i)
      timePart = core.substring(i + 1).trim()
      break
    }
  }
  const hasColon = datePart.indexOf(':') >= 0
  let dateFields: number[] = []
  if (!hasColon) {
    dateFields = parseDateFields(datePart.trim())
  }
  if (dateFields.length !== 3) {
    if (hasColon) {
      return failParse('缺少日期，示例：2024-01-02 03:04:05')
    }
    return failParse('无法识别的日期，示例：2024-01-02 03:04:05')
  }
  const year = dateFields[0]
  const month = dateFields[1]
  const day = dateFields[2]
  if (year < 1 || year > 9999) {
    return failParse('年份需在 1 - 9999 之间')
  }
  if (month < 1 || month > 12) {
    return failParse('月份需在 1 - 12 之间')
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return failParse(`${intText(year)} 年 ${intText(month)} 月只有 ${intText(daysInMonth(year, month))} 天`)
  }
  let hour = 0
  let minute = 0
  let second = 0
  let milli = 0
  if (timePart !== '') {
    const timeFields = parseTimeFields(timePart)
    if (timeFields.length !== 4) {
      return failParse('无法识别的时间，示例：03:04:05')
    }
    hour = timeFields[0]
    minute = timeFields[1]
    second = timeFields[2]
    milli = timeFields[3]
    if (hour > 23) {
      return failParse('小时需在 0 - 23 之间')
    }
    if (minute > 59 || second > 59) {
      return failParse('分钟 / 秒需在 0 - 59 之间')
    }
  }
  const utcGuess = utcMsOf(year, month, day, hour, minute, second, milli)
  if (zone.hasZone) {
    const mode = zone.minutes === 0 ? 'UTC 字符串' : '带时区偏移的字符串'
    return checkRange(utcGuess - zone.minutes * 60000, mode)
  }
  const offset = new Date(utcGuess).getTimezoneOffset()
  let ms = utcGuess + offset * 60000
  const offset2 = new Date(ms).getTimezoneOffset()
  if (offset2 !== offset) {
    ms = utcGuess + offset2 * 60000
  }
  return checkRange(ms, '本地时间字符串')
}

/** 解析输入：支持时间戳与日期字符串（空输入返回 ok=false、error 为空） */
export function parseTimeInput(raw: string): TimeParseResult {
  const text = raw.trim()
  if (text === '') {
    return { ok: false, ms: 0, mode: '', error: '' }
  }
  if (allDigits(text)) {
    return parseTimestampText(text)
  }
  return parseDateTimeText(text)
}

// ---------------------------------------------------------------- 日期运算（快捷时间用）

/** 加减天数 */
export function shiftDays(ms: number, days: number): number {
  return ms + days * 86400000
}

/** 加减月：取同一天同一时刻，目标月没有该日时取月末（3-31 的上月 = 2-28 / 2-29） */
export function shiftMonths(ms: number, months: number): number {
  const c = localCivil(ms)
  const total = c.year * 12 + (c.month - 1) + months
  const year = Math.floor(total / 12)
  const month = total - year * 12 + 1
  const day = Math.min(c.day, daysInMonth(year, month))
  return localMsOf({
    year,
    month,
    day,
    hour: c.hour,
    minute: c.minute,
    second: c.second,
    milli: c.milli
  })
}

/** 本月初 00:00:00 */
export function monthBeginMs(ms: number): number {
  const c = localCivil(ms)
  return localMsOf({ year: c.year, month: c.month, day: 1, hour: 0, minute: 0, second: 0, milli: 0 })
}

/** 本月末 23:59:59 */
export function monthEndMs(ms: number): number {
  const c = localCivil(ms)
  return localMsOf({
    year: c.year,
    month: c.month,
    day: daysInMonth(c.year, c.month),
    hour: 23,
    minute: 59,
    second: 59,
    milli: 0
  })
}

export type QuickItem = {
  label: string
  value: string
}

/** 快捷时间标签：点一下填进输入框（值都是本地时间字符串 / 时间戳） */
export function buildQuickItems(nowMs: number): QuickItem[] {
  return [
    { label: '当前时间戳', value: intText(nowMs) },
    { label: '当前时间', value: formatLocalDateTime(nowMs) },
    { label: '上周', value: formatLocalDateTime(shiftDays(nowMs, -7)) },
    { label: '下周', value: formatLocalDateTime(shiftDays(nowMs, 7)) },
    { label: '上月', value: formatLocalDateTime(shiftMonths(nowMs, -1)) },
    { label: '下月', value: formatLocalDateTime(shiftMonths(nowMs, 1)) },
    { label: '本月初', value: formatLocalDateTime(monthBeginMs(nowMs)) },
    { label: '本月末', value: formatLocalDateTime(monthEndMs(nowMs)) },
    { label: '上月初', value: formatLocalDateTime(monthBeginMs(shiftMonths(nowMs, -1))) },
    { label: '上月末', value: formatLocalDateTime(monthEndMs(shiftMonths(nowMs, -1))) },
    { label: '下月初', value: formatLocalDateTime(monthBeginMs(shiftMonths(nowMs, 1))) },
    { label: '下月末', value: formatLocalDateTime(monthEndMs(shiftMonths(nowMs, 1))) }
  ]
}

// ---------------------------------------------------------------- 输入草稿

const DRAFT_KEY = 'time-convert-input'

/** 读取上次输入（没有则返回空字符串） */
export function loadTimeConvertDraft(): string {
  return readStorage(DRAFT_KEY)
}

/** 保存输入，下次进入直接回填 */
export function saveTimeConvertDraft(text: string): void {
  writeStorage(DRAFT_KEY, text)
}

// ---------------------------------------------------------------- 结果组装

export type TimeRow = {
  label: string
  value: string
}

export type TimeReport = {
  ok: boolean
  /** 命中的解析方式 */
  mode: string
  error: string
  ms: number
  /** 大字展示：本地时间 */
  mainText: string
  /** 小字展示：星期 · 时区 */
  subText: string
  /** 常用格式 */
  formatRows: TimeRow[]
  /** 卫星导航系统 */
  navRows: TimeRow[]
  /** 天文 / 其他系统 */
  astroRows: TimeRow[]
}

export function emptyReport(error: string): TimeReport {
  return {
    ok: false,
    mode: '',
    error,
    ms: 0,
    mainText: '',
    subText: '',
    formatRows: [],
    navRows: [],
    astroRows: []
  }
}

/** 按输入组装全部结果 */
export function buildReport(raw: string, nowMs: number): TimeReport {
  const parsed = parseTimeInput(raw)
  if (!parsed.ok) {
    return emptyReport(parsed.error)
  }
  const ms = parsed.ms
  const gps = gpsTimeOf(ms)
  const bdt = bdtTimeOf(ms)
  const gst = gstTimeOf(ms)
  const jd = julianDayOf(ms)
  const formatRows: TimeRow[] = [
    { label: '时间戳(10位)', value: intText(Math.round(ms / 1000)) },
    { label: '时间戳(13位)', value: intText(ms) },
    { label: 'ISO 8601', value: formatISO(ms) },
    { label: 'RFC 2822', value: formatRFC2822(ms) },
    { label: 'UTC (GMT)', value: formatUTCString(ms) },
    { label: '本地时间', value: formatLocalDateTime(ms) },
    { label: '本地日期', value: formatLocalDate(ms) },
    { label: '星期', value: formatWeekday(ms) },
    { label: '时区', value: formatZone(ms) },
    { label: '距今', value: relativeText(ms, nowMs) }
  ]
  const navRows: TimeRow[] = [
    { label: 'GPS 周 + 秒', value: weekSecText(gps) },
    { label: 'GPS 周, 秒', value: weekCsvText(gps) },
    { label: 'GPS 总秒数', value: intText(gps.total) },
    { label: '北斗 周 + 秒', value: weekSecText(bdt) },
    { label: '北斗 周, 秒', value: weekCsvText(bdt) },
    { label: '北斗 总秒数', value: intText(bdt.total) },
    { label: '伽利略 周 + 秒', value: weekSecText(gst) },
    { label: '伽利略 周, 秒', value: weekCsvText(gst) },
    { label: '伽利略 总秒数', value: intText(gst.total) }
  ]
  const astroRows: TimeRow[] = [
    { label: '格洛纳斯 UTC+3', value: glonassText(ms) },
    { label: '儒略日 JD', value: jd.jd.toFixed(6) },
    { label: '简化儒略日 MJD', value: jd.mjd.toFixed(6) }
  ]
  return {
    ok: true,
    mode: parsed.mode,
    error: '',
    ms,
    mainText: formatLocalDateTime(ms),
    subText: `${formatWeekday(ms)} · ${formatZone(ms)}`,
    formatRows,
    navRows,
    astroRows
  }
}
