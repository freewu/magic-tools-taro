// GPA 计算器：按学分与成绩算 GPA、加权 / 算术平均分（4.0 / 5.0 多种制式）

import { useEffect, useMemo, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'

import PageWithMenu from '../../../components/page-with-menu'
import NavBar from '../../../components/nav-bar'
import { sanitizeDecimal } from '../../../common/format'
import {
  GPA_SCALES,
  MAX_COURSES,
  buildRows,
  computeGpa,
  defaultGpaDraft,
  loadGpaDraft,
  removeCourseAt,
  rulesFor,
  saveGpaDraft,
  scaleIndexOf,
  summaryText,
  type CourseRow,
  type GpaRowResult
} from './lib'

import './index.scss'

const TIPS: string[] = [
  '· GPA 按所选制式先把每门课成绩换算成绩点，再按学分加权平均：Σ(课程绩点 × 学分) ÷ Σ学分。',
  '· 加权平均分考虑了学分权重：Σ(成绩 × 学分) ÷ Σ学分；算术平均分只按课程门数平均：Σ成绩 ÷ 课程门数。',
  '· 没有学分数据时可将每门课学分都填 1，此时 GPA 与平均分均为简单平均。',
  '· 4.0 标准分段制：90 分以上 4.0，85–89 分 3.7，82–84 分 3.3，78–81 分 3.0，75–77 分 2.7，72–74 分 2.3，68–71 分 2.0，64–67 分 1.5，60–63 分 1.0，60 分以下 0。',
  '· 4.0 简化制：90 / 80 / 70 / 60 分分别对应 4.0 / 3.0 / 2.0 / 1.0；5.0 连续制：成绩 ≥ 60 时绩点 = (成绩 − 50) ÷ 10，最高 5.0，60 分以下 0。',
  '· 支持最多 50 门课程，全部计算在本地完成，不上传任何数据，并记住上次输入。'
]

/** 给课程重新分配稳定 id（与列表顺序一致） */
function normalizeCourses(list: CourseRow[]): CourseRow[] {
  return list.map((course, index) => ({
    id: index + 1,
    name: course.name,
    credit: course.credit,
    score: course.score
  }))
}

export default function GpaCalc() {
  // 只读一次本地草稿（loadGpaDraft 走同步存储，别每帧调用）
  const [saved] = useState(loadGpaDraft)

  const [scaleIndex, setScaleIndex] = useState(() => scaleIndexOf(GPA_SCALES, saved.scaleId))
  const [courses, setCourses] = useState<CourseRow[]>(() => normalizeCourses(saved.courses))
  // 新增课程时分配的 id（已有课程 id 从 1 开始递增）
  const nextIdRef = useRef(saved.courses.length + 1)

  const scale = GPA_SCALES[scaleIndex]

  useEffect(() => {
    saveGpaDraft(scale.id, courses)
  }, [scale.id, courses])

  const result = useMemo(() => computeGpa(scale.id, courses), [scale.id, courses])
  const detailRows = useMemo(() => buildRows(result), [result])
  const summary = useMemo(() => summaryText(result), [result])
  const ruleRows = useMemo(() => rulesFor(scale.id), [scale.id])

  const findRow = (id: number): GpaRowResult | null => {
    for (let i = 0; i < result.rows.length; i++) {
      if (result.rows[i].id === id) {
        return result.rows[i]
      }
    }
    return null
  }

  const rowValid = (id: number): boolean => {
    const row = findRow(id)
    return row !== null && row.valid
  }

  const rowPointText = (id: number): string => {
    const row = findRow(id)
    return row === null ? '-' : row.pointText
  }

  const rowMessage = (id: number): string => {
    const row = findRow(id)
    return row === null ? '' : row.message
  }

  const updateCourse = (id: number, patch: Partial<CourseRow>) => {
    setCourses((prev) => prev.map((course) => (course.id === id ? { ...course, ...patch } : course)))
  }

  const onPickScale = (index: number) => {
    if (index < 0 || index >= GPA_SCALES.length) {
      return
    }
    setScaleIndex(index)
  }

  const onAddCourse = () => {
    if (courses.length >= MAX_COURSES) {
      Taro.showToast({ title: `最多 ${MAX_COURSES} 门课程`, icon: 'none' })
      return
    }
    const id = nextIdRef.current
    nextIdRef.current += 1
    setCourses((prev) => [...prev, { id, name: '', credit: '', score: '' }])
  }

  const onRemoveCourse = (id: number) => {
    setCourses((prev) => removeCourseAt(prev, id))
  }

  const onNameInput = (id: number, value: string) => {
    updateCourse(id, { name: value })
  }

  const onCreditInput = (id: number, value: string) => {
    updateCourse(id, { credit: sanitizeDecimal(value) })
  }

  const onScoreInput = (id: number, value: string) => {
    updateCourse(id, { score: sanitizeDecimal(value) })
  }

  const copy = (value: string) => {
    if (value === '') {
      return
    }
    Taro.setClipboardData({ data: value })
      .then(() => Taro.showToast({ title: '已复制', icon: 'none' }))
      .catch(() => Taro.showToast({ title: '复制失败', icon: 'none' }))
  }

  const onReset = () => {
    const draft = defaultGpaDraft()
    const fresh = normalizeCourses(draft.courses)
    setScaleIndex(scaleIndexOf(GPA_SCALES, draft.scaleId))
    setCourses(fresh)
    nextIdRef.current = fresh.length + 1
  }

  return (
    <PageWithMenu>
      <NavBar title='GPA 计算器' />
      <View className='container'>
        {/* 换算制式 */}
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>GPA 换算制式</Text>
            <Text className='head-action' onClick={onReset}>
              重置示例
            </Text>
          </View>
          <View className='chip-wrap'>
            {GPA_SCALES.map((item, index) => (
              <View
                className={scaleIndex === index ? 'chip chip-active' : 'chip'}
                key={item.id}
                hoverClass='chip-hover'
                onClick={() => onPickScale(index)}
              >
                <Text className={scaleIndex === index ? 'chip-text chip-text-active' : 'chip-text'}>
                  {item.shortName}
                </Text>
              </View>
            ))}
          </View>
          <Text className='hint-text'>{scale.desc}</Text>
        </View>

        {/* 结果 */}
        {result.ok ? (
          <View className='card'>
            <View className='card-head'>
              <Text className='result-label'>GPA（{scale.shortName}）</Text>
              <Text className='head-action' onClick={() => copy(summary)}>
                复制结果
              </Text>
            </View>
            <Text className='result-value'>{result.gpaText}</Text>
            <Text className='result-note'>
              满分 {result.maxGpaText} · 已计入 {result.count} 门课程
            </Text>

            <View className='stat-row'>
              <View className='stat-cell'>
                <Text className='stat-label'>加权平均分</Text>
                <Text className='stat-value'>{result.weightedText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>算术平均分</Text>
                <Text className='stat-value'>{result.arithmeticText}</Text>
              </View>
              <View className='stat-cell'>
                <Text className='stat-label'>总学分</Text>
                <Text className='stat-value'>{result.totalCreditsText}</Text>
              </View>
            </View>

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
              <Text className='empty-icon'>🎓</Text>
              <Text className={result.error !== '' ? 'empty-text empty-warn' : 'empty-text'}>
                {result.error !== ''
                  ? result.error
                  : '填写课程学分与成绩后自动计算 GPA'}
              </Text>
            </View>
          </View>
        )}

        {/* 课程成绩录入 */}
        <View className='card'>
          <View className='card-head'>
            <Text className='card-title'>课程成绩录入</Text>
            <Text
              className={
                courses.length >= MAX_COURSES ? 'head-action head-action-disabled' : 'head-action'
              }
              onClick={onAddCourse}
            >
              添加课程
            </Text>
          </View>
          <Text className='hint-text'>
            已填写 {courses.length} 门课程（最多 {MAX_COURSES} 门），修改后自动更新计算结果。
          </Text>

          {courses.map((course, index) => (
            <View className='course-item' key={course.id}>
              <View className='course-head'>
                <Text className='course-index'>课程 {index + 1}</Text>
                <View
                  className='del-btn'
                  hoverClass='del-btn-hover'
                  onClick={() => onRemoveCourse(course.id)}
                >
                  <Text className='del-btn-text'>删除</Text>
                </View>
              </View>
              <Input
                className='name-input'
                maxlength={20}
                placeholder='课程名称（可选）'
                placeholderClass='name-placeholder'
                value={course.name}
                onInput={(event) => onNameInput(course.id, String(event.detail.value ?? ''))}
              />
              <View className='course-fields'>
                <View className='mini-cell'>
                  <Text className='mini-label'>学分</Text>
                  <Input
                    className='mini-input'
                    type='digit'
                    maxlength={5}
                    placeholder='4'
                    value={course.credit}
                    onInput={(event) =>
                      onCreditInput(course.id, String(event.detail.value ?? ''))
                    }
                  />
                </View>
                <View className='mini-cell'>
                  <Text className='mini-label'>成绩（0–100）</Text>
                  <Input
                    className='mini-input'
                    type='digit'
                    maxlength={5}
                    placeholder='90'
                    value={course.score}
                    onInput={(event) =>
                      onScoreInput(course.id, String(event.detail.value ?? ''))
                    }
                  />
                </View>
                <View className='mini-cell'>
                  <Text className='mini-label'>绩点</Text>
                  <Text
                    className={rowValid(course.id) ? 'point-value' : 'point-value point-value-off'}
                  >
                    {rowPointText(course.id)}
                  </Text>
                </View>
              </View>
              {rowMessage(course.id) !== '' && (
                <Text className='row-error'>{rowMessage(course.id)}</Text>
              )}
            </View>
          ))}

          {courses.length === 0 && (
            <View className='empty-box'>
              <Text className='empty-text'>还没有课程，点右上角「添加课程」开始填写</Text>
            </View>
          )}

          <Text className='hint-text'>
            学分支持小数（如 0.5、1.5）；成绩范围为 0–100
            分。未填写完整或格式不正确的课程不会计入统计，并在该行下方显示原因。
          </Text>
        </View>

        {/* 换算规则 */}
        <View className='card'>
          <Text className='card-title'>当前制式换算规则</Text>
          <Text className='hint-text'>{scale.name}</Text>
          <View className='table-head'>
            <Text className='th th-range'>成绩</Text>
            <Text className='th th-point'>绩点</Text>
          </View>
          {ruleRows.map((rule) => (
            <View className='table-row' key={rule.range}>
              <Text className='td td-range'>{rule.range}</Text>
              <Text className='td td-point'>{rule.point}</Text>
            </View>
          ))}
          <Text className='hint-text'>
            小数成绩按区间下限判定（如 89.5 分仍按 85–89
            档计）。不同学校或地区的绩点换算规则可能存在差异，请以所在学校教务规定为准。
          </Text>
        </View>

        {/* 使用说明 */}
        <View className='card'>
          <Text className='card-title'>使用说明</Text>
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
