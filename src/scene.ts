import type { Slide } from './domain'
export const palette = {
  paper: '#F6F1E4',
  ink: '#233A35',
  orange: '#CA592D',
  mint: '#AFBFA8',
  line: '#D9D1BD',
}
export const themes = {
  paper: palette,
  berry: {
    paper: '#FFF5F4',
    ink: '#46233D',
    orange: '#AE3054',
    mint: '#DEC0D1',
    line: '#EDCED4',
  },
  night: {
    paper: '#15263B',
    ink: '#F4F6FC',
    orange: '#FFAD6C',
    mint: '#416480',
    line: '#627B94',
  },
}
export type Theme = keyof typeof themes
type Region = { x: number; y: number; w: number; h: number }
type Shape = Region & {
  kind: 'rect' | 'ellipse'
  color: string
  rotate?: number
}
type Text = Region & {
  kind: 'text'
  value: string
  size: number
  color: string
  bold?: boolean
}
type Chart = Region & { kind: 'chart'; data: NonNullable<Slide['chart']> }
export type Element =
  | Shape
  | Text
  | Chart
  | (Region & { kind: 'picture'; data: string })
export function scene(
  slide: Slide,
  page: number,
  total: number,
  audience: string,
  theme: Theme = 'paper',
): Element[] {
  const { ink, mint, orange, line } = themes[theme]
  const elements: Element[] = []
  function rect(x: number, y: number, w: number, h: number, color: string) {
    elements.push({ kind: 'rect', x, y, w, h, color })
  }
  function text(
    x: number,
    y: number,
    w: number,
    h: number,
    value: string,
    size: number,
    color = ink,
    bold = false,
  ) {
    const units = Array.from(value).reduce(
      (n, c) => n + (/[ -~]/.test(c) ? 0.59 : 1),
      0,
    )
    while (size > 18 && Math.ceil((units * size) / w) * 1.24 * size > h)
      size -= 1
    elements.push({ kind: 'text', x, y, w, h, value, size, color, bold })
  }
  function circle(x: number, y: number, d: number, color: string) {
    elements.push({ kind: 'ellipse', x, y, w: d, h: d, color })
  }
  text(66, 49, 1040, 44, audience || '项目汇报', 23)
  rect(66, 110, 1148, 2, line)
  if (slide.layout === 'cover') {
    // Layered native shapes form a geometric landscape on both canvases.
    rect(790, 151, 424, 427, mint)
    circle(1014, 190, 119, orange)
    for (let i = 0; i < 6; i++) {
      rect(790 + i * 68, 457 - i * 37, 68, 121 + i * 37, ink)
      rect(790 + i * 68, 462 - i * 37, 2, 116 + i * 37, mint)
    }
    rect(66, 211, 62, 8, orange)
    text(
      66,
      256,
      679,
      189,
      slide.title,
      slide.title.length > 23 ? 53 : 71,
      ink,
      true,
    )
    text(68, 467, 665, 110, slide.claim, 30)
  } else {
    text(
      66,
      145,
      1148,
      95,
      slide.title,
      slide.title.length > 30 ? 44 : 54,
      ink,
      true,
    )
    text(66, 249, 1148, 64, slide.claim, 28)
    if (slide.layout === 'metric') {
      const value = slide.metric || '待确认'
      const units = Array.from(value).reduce(
        (n, c) => n + (/[ -~]/.test(c) ? 0.68 : 1.05),
        0,
      )
      text(
        66,
        331,
        1148,
        173,
        value,
        Math.min(132, Math.floor(1120 / units)),
        orange,
        true,
      )
      text(66, 518, 1148, 108, slide.bullets.join(' · '), 26)
    } else if (slide.layout === 'picture' && slide.picture) {
      const { width, height, data } = slide.picture
      const scale = Math.min(580 / width, 300 / height)
      const w = width * scale,
        h = height * scale
      elements.push({
        kind: 'picture',
        data,
        x: 356 - w / 2,
        y: 478 - h / 2,
        w,
        h,
      })
      text(690, 333, 524, 296, slide.bullets.join(' · '), 30)
    } else if (slide.layout === 'chart' && slide.chart) {
      elements.push({
        kind: 'chart',
        x: 96,
        y: 333,
        w: 1080,
        h: 256,
        data: slide.chart,
      })
      if (slide.chart.source)
        text(66, 597, 1148, 40, '来源 · ' + slide.chart.source, 20)
    } else if (slide.layout === 'columns') {
      const midpoint = Math.ceil(slide.bullets.length / 2)
      rect(638, 336, 2, 258, line)
      slide.bullets.forEach((b, i) => {
        const x = i < midpoint ? 66 : 678
        const y = 338 + (i % midpoint) * 92
        rect(x, y + 8, 8, 25, orange)
        text(x + 26, y, 505, 84, b, 28)
      })
    } else if (slide.layout === 'closing') {
      rect(66, 330, 110, 7, orange)
      slide.bullets.forEach((b, i) => {
        const row = 260 / slide.bullets.length
        text(
          66,
          360 + row * i,
          65,
          row,
          String(i + 1).padStart(2, '0'),
          29,
          orange,
          true,
        )
        text(145, 360 + row * i, 1060, row, b, 32, ink, true)
      })
    } else {
      const items = slide.bullets.length
        ? slide.bullets
        : [slide.layout === 'chart' ? '图表数据待核实' : '等待填写正文']
      items.forEach((b, i) => {
        const y = 327 + i * (290 / items.length)
        rect(70, y + 13, 11, 11, orange)
        text(
          112,
          y,
          1084,
          290 / items.length - 6,
          b,
          items.length > 3 ? 26 : 32,
        )
      })
    }
  }
  rect(66, 642, 1148, 2, line)
  text(66, 666, 900, 32, 'Folio', 21, ink, true)
  text(
    1094,
    666,
    120,
    32,
    String(page).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'),
    20,
  )
  return elements
}
export function warnings(slide: Slide, audience: string) {
  const result: string[] = []
  if (slide.layout === 'chart' && !slide.chart)
    result.push('请核实来源、数值与单位后填入图表')
  if (
    slide.layout === 'chart' &&
    slide.chart?.labels.some(
      (l) => l.length * 20 > 1050 / slide.chart!.labels.length,
    )
  )
    result.push('图表标签过长')
  for (const item of scene(slide, 1, 1, audience)) {
    if (item.kind !== 'text') continue
    const lines = item.value
      .split('\n')
      .reduce(
        (sum, line) =>
          sum +
          Math.max(
            1,
            Math.ceil((Array.from(line).length * item.size) / item.w),
          ),
        0,
      )
    if (lines * item.size * 1.2 > item.h + 1) {
      result.push('文字可能超出画布，请缩短或拆页')
      break
    }
  }
  return result
}
