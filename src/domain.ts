import { z } from 'zod'

const title = z.string().trim().min(1).max(120)
export const layout = z.enum(['cover', 'points', 'chart'])
export const layouts = { cover: '封面', points: '要点', chart: '柱状图' }
export const chartSchema = z
  .object({
    labels: z.array(z.string().min(1)).min(1).max(8),
    values: z.array(z.number().finite()).min(1).max(8),
    unit: z.string().min(1),
    source: z.string().min(1),
  })
  .refine(
    (c) => c.labels.length === c.values.length,
    '图表标签和值的数量须一致',
  )
export const outlineItem = z.object({
  title,
  claim: z.string().max(320),
  layout,
})
export const bodySchema = z.object({
  bullets: z.array(z.string().min(1).max(200)).max(5),
  notes: z.string().max(1200),
})
export const slideSchema = outlineItem.extend({
  id: z.string().min(1),
  revision: z.number().int().nonnegative(),
  ...bodySchema.shape,
  chart: chartSchema.optional(),
  status: z.enum(['pending', 'ready', 'failed']),
  error: z.string().optional(),
})
export const briefSchema = z.object({
  topic: title,
  source: z.string().max(6000),
  audience: z.string().max(120),
  goal: z.string().max(240),
  count: z.number().int().min(3).max(10),
})
export const deckSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    revision: z.number().int().nonnegative(),
    brief: briefSchema,
    theme: z.literal('paper'),
    slides: z.array(slideSchema).min(1).max(10),
    mode: z.enum(['sample', 'fixture', 'anna']),
  })
  .refine(
    (d) => new Set(d.slides.map((s) => s.id)).size === d.slides.length,
    '页面 ID 重复',
  )
export type Slide = z.infer<typeof slideSchema>
export type Deck = z.infer<typeof deckSchema>
export type Brief = z.infer<typeof briefSchema>
export type Outline = z.infer<typeof outlineItem>
export const sampleBrief: Brief = {
  topic: '门店自提试点复盘',
  audience: '区域运营经理',
  goal: '决定下一轮资源投入',
  count: 3,
  source:
    '虚构示例。S1：第1周自提订单12单；第2周自提订单18单；第3周自提订单25单。S2：试点未提供客单价，下一轮需补充门店履约记录。',
}
export function sourcedChart(source: string) {
  const matches = [...source.matchAll(/第\s*(\d+)\s*周自提订单\s*(\d+)\s*单/g)]
  if (!matches.length || matches.length > 8) return undefined
  return {
    labels: matches.map((m) => '第' + m[1] + '周'),
    values: matches.map((m) => Number(m[2])),
    unit: '单',
    source: matches.map((m) => m[0]).join('；'),
  }
}
export function skeleton(b: Brief): Outline[] {
  return Array.from({ length: b.count }, (_, i) => {
    if (i === 0) return { title: b.topic, claim: b.goal, layout: 'cover' }
    if (i === 1 && sourcedChart(b.source))
      return {
        title: '自提订单逐周增长',
        claim: '逐周对照门店自提订单',
        layout: 'chart',
      }
    return {
      title: i === b.count - 1 ? '下一步行动' : '项目进展 ' + i,
      claim: b.goal,
      layout: 'points',
    }
  })
}
export function makeDeck(
  brief: Brief,
  outline: Outline[],
  mode: Deck['mode'],
): Deck {
  return deckSchema.parse({
    schemaVersion: 1,
    theme: 'paper',
    id: crypto.randomUUID(),
    revision: 0,
    brief,
    mode,
    slides: outline.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
      revision: 0,
      bullets: [],
      notes: '',
      status: 'pending',
      chart: item.layout === 'chart' ? sourcedChart(brief.source) : undefined,
    })),
  })
}
export function sampleDeck(): Deck {
  const d = makeDeck(sampleBrief, skeleton(sampleBrief).slice(0, 2), 'sample')
  d.slides.forEach((s) => {
    s.status = 'ready'
  })
  d.slides[0].claim = '三周运营观察与下一轮行动建议'
  d.slides[0].notes = '本报告使用虚构的门店自提试点数据。'
  d.slides[1].notes = '三周的样例订单分别为 12、18、25 单。数据仅用于演示。'
  return d
}
export function updateSlide(
  d: Deck,
  id: string,
  patch: Partial<Omit<Slide, 'id' | 'revision'>>,
): Deck {
  return deckSchema.parse({
    ...d,
    revision: d.revision + 1,
    slides: d.slides.map((s) =>
      s.id === id ? { ...s, ...patch, revision: s.revision + 1 } : s,
    ),
  })
}
