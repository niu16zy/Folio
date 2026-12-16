import pptxgen from 'pptxgenjs'
import { themes, scene } from './scene'
import { deckSchema, type Deck } from './domain'
const hex = (s: string) => s.slice(1)
export function presentation(deck: Deck) {
  deckSchema.parse(deck)
  const palette = themes[deck.theme]
  const pptx = new pptxgen()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'Folio'
  pptx.title = deck.brief.topic
  pptx.theme = {
    headFontFace: 'Microsoft YaHei',
    bodyFontFace: 'Microsoft YaHei',
  }
  deck.slides.forEach((slide, index) => {
    const page = pptx.addSlide()
    page.background = { color: hex(palette.paper) }
    for (const e of scene(
      slide,
      index + 1,
      deck.slides.length,
      deck.brief.audience,
      deck.theme,
    )) {
      const box = { x: e.x / 96, y: e.y / 96, w: e.w / 96, h: e.h / 96 }
      if (e.kind === 'picture') {
        page.addImage({ ...box, data: e.data })
      } else if (e.kind === 'text') {
        page.addText(e.value, {
          ...box,
          margin: 0,
          valign: 'top',
          fontFace: 'Microsoft YaHei',
          fontSize: e.size * 0.75,
          bold: e.bold,
          color: hex(e.color),
          fit: 'shrink',
          breakLine: false,
        })
      } else if (e.kind === 'chart') {
        page.addChart(
          pptx.ChartType.bar,
          [
            {
              name: '数量（' + e.data.unit + '）',
              labels: e.data.labels,
              values: e.data.values,
            },
          ],
          {
            ...box,
            barDir: 'col',
            catAxisLabelFontFace: 'Microsoft YaHei',
            catAxisLabelFontSize: 12,
            showLegend: false,
            showValue: true,
            chartColors: [hex(palette.orange)],
            showTitle: false,
            valAxisLabelFontSize: 10,
            dataLabelPosition: 'outEnd',
            catAxisLabelColor: hex(palette.ink),
            valAxisLabelColor: hex(palette.ink),
            dataLabelColor: hex(palette.ink),
            dataLabelFormatCode:
              (e.data.values.some((v) => !Number.isInteger(v)) ? '0.00' : '0') +
              '"' +
              e.data.unit.replace(/"/g, '') +
              '"',
          },
        )
      } else {
        page.addShape(
          e.kind === 'rect' ? pptx.ShapeType.rect : pptx.ShapeType.ellipse,
          {
            ...box,
            line: { color: hex(e.color), transparency: 100 },
            fill: { color: hex(e.color) },
          },
        )
      }
    }
    page.addNotes(slide.notes || ' ')
  })
  return pptx
}
export async function downloadDeck(deck: Deck) {
  const filename =
    deck.brief.topic.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') + '.pptx'
  await presentation(deck).writeFile({ fileName: filename, compression: true })
}
