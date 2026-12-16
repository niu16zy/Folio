import type { Slide } from './domain'
export const palette = {
  paper: '#F6F1E4',
  ink: '#233A35',
  orange: '#CA592D',
  mint: '#AFBFA8',
  line: '#D9D1BD',
}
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
export type Element = Shape | Text | Chart
export function scene(
  slide: Slide,
  page: number,
  total: number,
  audience: string,
): Element[] {
  const { ink, mint, orange, line } = palette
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
    if (slide.layout === 'chart' && slide.chart) {
      elements.push({
        kind: 'chart',
        x: 96,
        y: 333,
        w: 1080,
        h: 256,
        data: slide.chart,
      })
      text(66, 597, 1148, 40, '来源 · ' + slide.chart.source, 20)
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
