import test from 'node:test'
import { presentation } from '../src/export'
import assert from 'node:assert/strict'
import { chartSchema, deckSchema, sampleDeck, updateSlide } from '../src/domain'
import { readBody, type Frame } from '../src/generation'

test('M1-02: PPTX contains chart, workbook, notes and slide parts', async () => {
  const file = await presentation(sampleDeck()).write({
    outputType: 'nodebuffer',
    compression: true,
  })
  assert.ok(Buffer.isBuffer(file))
  for (const part of [
    'ppt/slides/slide2.xml',
    'ppt/charts/chart1.xml',
    'ppt/embeddings/',
    '.xlsx',
    'ppt/notesSlides/notesSlide2.xml',
  ])
    assert.ok(file.includes(part), part)
})

test('M1-03: validate slide IDs, required titles, layouts, finite and paired chart data', () => {
  const d = sampleDeck()
  assert.ok(deckSchema.safeParse(d).success)
  assert.throws(() => updateSlide(d, d.slides[0].id, { title: '  ' }))
  assert.equal(
    deckSchema.safeParse({
      ...d,
      slides: [{ ...d.slides[0], layout: 'missing' }],
    }).success,
    false,
  )
  assert.equal(
    deckSchema.safeParse({ ...d, slides: [d.slides[0], d.slides[0]] }).success,
    false,
  )
  const chart = d.slides[1].chart!
  for (const values of [
    [Infinity, 2, 3],
    [1, 2],
    [1, NaN, 3],
  ])
    assert.equal(chartSchema.safeParse({ ...chart, values }).success, false)
  assert.deepEqual(
    d.slides.map((s) => s.revision),
    [0, 0],
  )
})
test('M1-05: only accept a normal, validated terminal frame', async () => {
  const body = { bullets: ['核对试点记录'], notes: '每周汇总。' }
  async function run(frames: Frame[]) {
    async function* stream() {
      yield* frames
    }
    return readBody(
      stream(),
      () => {},
      () => {},
    )
  }
  const chunk = { event: 'model_token', text: JSON.stringify(body) }
  assert.deepEqual(
    await run([chunk, { event: 'complete', stopReason: 'endTurn' }]),
    body,
  )
  for (const frames of [
    [chunk],
    [chunk, { event: 'complete', stopReason: 'maxTokens' }],
    [chunk, { event: 'complete', stopReason: 'contentFilter' }],
    [
      {
        event: 'complete',
        stopReason: 'endTurn',
        content: { text: '{invalid' },
      },
    ],
    [{ event: 'error', message: 'offline' }],
  ])
    await assert.rejects(run(frames))
})
