// GPA 与加权平均分计算，纯逻辑，不依赖界面。
//
// GPA = Σ(课程绩点 × 学分) ÷ Σ学分
// 加权平均分 = Σ(成绩 × 学分) ÷ Σ学分
// 算术平均分 = Σ成绩 ÷ 课程门数
//
// 三门制式：
//   4.0 标准分段制：90+ → 4.0，85+ → 3.7，82+ → 3.3，78+ → 3.0，75+ → 2.7，
//                    72+ → 2.3，68+ → 2.0，64+ → 1.5，60+ → 1.0，60 以下 0
//   4.0 简化制：90 / 80 / 70 / 60 分分别对应 4.0 / 3.0 / 2.0 / 1.0，60 以下 0
//   5.0 连续制：成绩 ≥ 60 时绩点 = (成绩 - 50) ÷ 10（最高 5.0），60 以下 0

import { formatFixed } from '../../../common/format'
import { readStorage, writeStorage } from '../../../common/storage'

export const MAX_COURSES = 50

export type GpaScale = {
  id: string
  name: string
  shortName: string
  maxGpa: number
  desc: string
}

export const GPA_SCALES: GpaScale[] = [
  {
    id: 'std40',
    name: '4.0 标准分段制（常用）',
    shortName: '4.0 分段制',
    maxGpa: 4,
    desc: '90 分以上 4.0，85–89 分 3.7，82–84 分 3.3，78–81 分 3.0 … 60 分以下 0'
  },
  {
    id: 'simple40',
    name: '4.0 简化制（90 / 80 / 70 / 60）',
    shortName: '4.0 简化制',
    maxGpa: 4,
    desc: '90 / 80 / 70 / 60 分分别对应 4.0 / 3.0 / 2.0 / 1.0，60 分以下 0'
  },
  {
    id: 'cont50',
    name: '5.0 连续制（成绩 ≥ 60 时 (成绩 − 50) ÷ 10）',
    shortName: '5.0 连续制',
    maxGpa: 5,
    desc: '成绩 ≥ 60 时绩点 = (成绩 − 50) ÷ 10，最高 5.0，60 分以下 0'
  }
]

export type GpaRule = {
  range: string
  point: string
}

const RULES_STD40: GpaRule[] = [
  { range: '90–100 分', point: '4.0' },
  { range: '85–89 分', point: '3.7' },
  { range: '82–84 分', point: '3.3' },
  { range: '78–81 分', point: '3.0' },
  { range: '75–77 分', point: '2.7' },
  { range: '72–74 分', point: '2.3' },
  { range: '68–71 分', point: '2.0' },
  { range: '64–67 分', point: '1.5' },
  { range: '60–63 分', point: '1.0' },
  { range: '60 分以下', point: '0' }
]

const RULES_SIMPLE40: GpaRule[] = [
  { range: '90–100 分', point: '4.0' },
  { range: '80–89 分', point: '3.0' },
  { range: '70–79 分', point: '2.0' },
  { range: '60–69 分', point: '1.0' },
  { range: '60 分以下', point: '0' }
]

const RULES_CONT50: GpaRule[] = [
  { range: '60–100 分', point: '(成绩 − 50) ÷ 10（60 → 1.0，100 → 5.0）' },
  { range: '60 分以下', point: '0' }
]

export function scaleIndexOf(scales: GpaScale[], id: string): number {
  for (let i = 0; i < scales.length; i++) {
    if (scales[i].id === id) {
      return i
    }
  }
  return 0
}

export function rulesFor(scaleId: string): GpaRule[] {
  if (scaleId === 'simple40') {
    return RULES_SIMPLE40
  }
  if (scaleId === 'cont50') {
    return RULES_CONT50
  }
  return RULES_STD40
}

/** 百分制成绩 → 绩点 */
export function gradeToPoint(score: number, scaleId: string): number {
  if (!isFinite(score) || score < 60) {
    return 0
  }
  if (scaleId === 'simple40') {
    if (score >= 90) {
      return 4.0
    }
    if (score >= 80) {
      return 3.0
    }
    if (score >= 70) {
      return 2.0
    }
    return 1.0
  }
  if (scaleId === 'cont50') {
    let point = (score - 50) / 10
    if (point > 5) {
      point = 5
    }
    if (point < 0) {
      point = 0
    }
    return point
  }
  // 4.0 标准分段制
  if (score >= 90) {
    return 4.0
  }
  if (score >= 85) {
    return 3.7
  }
  if (score >= 82) {
    return 3.3
  }
  if (score >= 78) {
    return 3.0
  }
  if (score >= 75) {
    return 2.7
  }
  if (score >= 72) {
    return 2.3
  }
  if (score >= 68) {
    return 2.0
  }
  if (score >= 64) {
    return 1.5
  }
  return 1.0
}

// ==================== 课程与结果 ====================

export type CourseRow = {
  /** 稳定 id（列表增删时作 key，也是结果行匹配的依据） */
  id: number
  name: string
  credit: string
  score: string
}

export type GpaRowResult = {
  id: number
  /** 显示名（未填名称时为「课程 N」） */
  name: string
  valid: boolean
  message: string
  credit: number
  score: number
  point: number
  creditPoint: number
  pointText: string
}

export type GpaResult = {
  ok: boolean
  error: string
  scaleName: string
  maxGpaText: string
  /** 已计入的课程数 */
  count: number
  totalCredits: number
  /** Σ(绩点 × 学分) */
  totalPoints: number
  /** Σ(成绩 × 学分) */
  weightedSum: number
  /** Σ成绩 */
  scoreSum: number
  gpa: number
  weightedAvg: number
  arithmeticAvg: number
  gpaText: string
  weightedText: string
  arithmeticText: string
  totalCreditsText: string
  totalPointsText: string
  weightedSumText: string
  scoreSumText: string
  stepText1: string
  stepText2: string
  stepText3: string
  /** 每门课（含未计入行）的换算结果，顺序与输入一致 */
  rows: GpaRowResult[]
}

function emptyResult(scale: GpaScale): GpaResult {
  return {
    ok: false,
    error: '',
    scaleName: scale.shortName,
    maxGpaText: formatFixed(scale.maxGpa, 1),
    count: 0,
    totalCredits: 0,
    totalPoints: 0,
    weightedSum: 0,
    scoreSum: 0,
    gpa: 0,
    weightedAvg: 0,
    arithmeticAvg: 0,
    gpaText: '-',
    weightedText: '-',
    arithmeticText: '-',
    totalCreditsText: '-',
    totalPointsText: '-',
    weightedSumText: '-',
    scoreSumText: '-',
    stepText1: '',
    stepText2: '',
    stepText3: '',
    rows: []
  }
}

function parseNumber(text: string): number {
  const value = parseFloat(text.trim())
  if (!isFinite(value)) {
    return NaN
  }
  return value
}

export function computeGpa(scaleId: string, courses: CourseRow[]): GpaResult {
  const scale = GPA_SCALES[scaleIndexOf(GPA_SCALES, scaleId)]
  const result = emptyResult(scale)

  if (courses.length === 0) {
    result.error = '还没有课程，点「添加课程」开始填写'
    return result
  }

  let totalCredits = 0
  let totalPoints = 0
  let weightedSum = 0
  let scoreSum = 0
  let count = 0
  let totalCount = 0
  const rows: GpaRowResult[] = []

  for (let i = 0; i < courses.length; i++) {
    const course = courses[i]
    const name = course.name.trim()
    const displayName = name === '' ? `课程 ${i + 1}` : name
    const creditText = course.credit.trim()
    const scoreText = course.score.trim()

    let message = ''
    const credit = parseNumber(creditText)
    const score = parseNumber(scoreText)
    if (creditText === '') {
      message = '请填写学分'
    } else if (!isFinite(credit) || credit <= 0 || credit > 100) {
      message = '学分需大于 0 且不超过 100'
    } else if (scoreText === '') {
      message = '请填写成绩'
    } else if (!isFinite(score) || score < 0 || score > 100) {
      message = '成绩需在 0–100 分之间'
    }

    if (message !== '') {
      rows.push({
        id: course.id,
        name: displayName,
        valid: false,
        message,
        credit: 0,
        score: 0,
        point: 0,
        creditPoint: 0,
        pointText: '-'
      })
      continue
    }

    const point = gradeToPoint(score, scaleId)
    const creditPoint = point * credit
    totalCredits += credit
    totalPoints += creditPoint
    weightedSum += score * credit
    scoreSum += score
    count++
    totalCount++
    rows.push({
      id: course.id,
      name: displayName,
      valid: true,
      message: '',
      credit,
      score,
      point,
      creditPoint,
      pointText: formatFixed(point, 2)
    })
  }

  result.rows = rows

  if (count === 0) {
    result.error = '请先填写完整的学分与成绩（成绩 0–100 分）'
    return result
  }

  const gpa = totalPoints / totalCredits
  const weightedAvg = weightedSum / totalCredits
  const arithmeticAvg = scoreSum / count

  result.ok = true
  result.count = totalCount
  result.totalCredits = totalCredits
  result.totalPoints = totalPoints
  result.weightedSum = weightedSum
  result.scoreSum = scoreSum
  result.gpa = gpa
  result.weightedAvg = weightedAvg
  result.arithmeticAvg = arithmeticAvg
  result.gpaText = gpa.toFixed(2)
  result.weightedText = weightedAvg.toFixed(2)
  result.arithmeticText = arithmeticAvg.toFixed(2)
  result.totalCreditsText = formatFixed(totalCredits, 2)
  result.totalPointsText = totalPoints.toFixed(2)
  result.weightedSumText = weightedSum.toFixed(2)
  result.scoreSumText = formatFixed(scoreSum, 2)

  const creditsText = formatFixed(totalCredits, 2)
  result.stepText1 = `GPA = ${result.totalPointsText} ÷ ${creditsText} = ${result.gpaText}`
  result.stepText2 = `加权平均分 = ${result.weightedSumText} ÷ ${creditsText} = ${result.weightedText}`
  result.stepText3 = `总学分绩点 = ${result.totalPointsText}，已计入 ${count} 门课程`
  return result
}

export type GpaDetailRow = {
  label: string
  value: string
}

export function buildRows(result: GpaResult): GpaDetailRow[] {
  const rows: GpaDetailRow[] = []
  if (!result.ok) {
    return rows
  }
  rows.push({
    label: `GPA（${result.scaleName}）`,
    value: `${result.gpaText} / ${result.maxGpaText}`
  })
  rows.push({ label: '加权平均分', value: result.weightedText })
  rows.push({ label: '算术平均分', value: result.arithmeticText })
  rows.push({ label: '总学分', value: result.totalCreditsText })
  rows.push({ label: '总学分绩点', value: result.totalPointsText })
  rows.push({ label: '已计入课程', value: `${result.count} 门` })
  return rows
}

/** 复制结果用的多行文本 */
export function summaryText(result: GpaResult): string {
  if (!result.ok) {
    return ''
  }
  const lines: string[] = []
  lines.push(`GPA（${result.scaleName}）：${result.gpaText} / ${result.maxGpaText}`)
  lines.push(`加权平均分：${result.weightedText}`)
  lines.push(`算术平均分：${result.arithmeticText}`)
  lines.push(`总学分：${result.totalCreditsText}（已计入 ${result.count} 门课程）`)
  lines.push(`总学分绩点：${result.totalPointsText}`)
  return lines.join('\n')
}

// ==================== 输入草稿（记住上次输入） ====================

const DRAFT_KEY = 'gpa-calc-draft'
const DRAFT_HEADER = 'v1'

export type GpaDraft = {
  scaleId: string
  /** 课程（不含平面 id，由界面分配） */
  courses: CourseRow[]
}

function makeDraftCourse(id: number, name: string, credit: string, score: string): CourseRow {
  return { id, name, credit, score }
}

/** 默认示例：4 门课共 11 学分 */
export function defaultGpaDraft(): GpaDraft {
  const list: CourseRow[] = []
  list.push(makeDraftCourse(1, '高等数学', '4', '92'))
  list.push(makeDraftCourse(2, '大学英语', '3', '85'))
  list.push(makeDraftCourse(3, '数据结构', '2', '78'))
  list.push(makeDraftCourse(4, '体育', '2', '90'))
  return { scaleId: 'std40', courses: list }
}

function cleanField(text: string): string {
  // 存储用 | 分隔字段、\n 分隔课程，去掉值里的分隔符
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text.substring(i, i + 1)
    if (c === '|' || c === '\n' || c === '\r') {
      continue
    }
    out += c
  }
  return out
}

/** 读取上次输入（坏数据一律回到默认） */
export function loadGpaDraft(): GpaDraft {
  const text = readStorage(DRAFT_KEY)
  if (text === '') {
    return defaultGpaDraft()
  }
  const lines = text.split('\n')
  if (lines.length < 1) {
    return defaultGpaDraft()
  }
  const head = lines[0].split('|')
  if (head.length < 2 || head[0] !== DRAFT_HEADER) {
    return defaultGpaDraft()
  }
  const scaleId = head[1]
  const courses: CourseRow[] = []
  let id = 1
  for (let i = 1; i < lines.length && courses.length < MAX_COURSES; i++) {
    const parts = lines[i].split('|')
    if (parts.length < 3) {
      continue
    }
    courses.push(makeDraftCourse(id, parts[0], parts[1], parts[2]))
    id++
  }
  return { scaleId, courses }
}

export function saveGpaDraft(scaleId: string, courses: CourseRow[]): void {
  const lines: string[] = []
  lines.push(`${DRAFT_HEADER}|${scaleId}`)
  const limit = courses.length < MAX_COURSES ? courses.length : MAX_COURSES
  for (let i = 0; i < limit; i++) {
    const c = courses[i]
    lines.push(`${cleanField(c.name)}|${cleanField(c.credit)}|${cleanField(c.score)}`)
  }
  writeStorage(DRAFT_KEY, lines.join('\n'))
}

/** 删掉指定 id 的课程（返回新数组） */
export function removeCourseAt(courses: CourseRow[], id: number): CourseRow[] {
  const next: CourseRow[] = []
  for (let i = 0; i < courses.length; i++) {
    if (courses[i].id !== id) {
      next.push(courses[i])
    }
  }
  return next
}
