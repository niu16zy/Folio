import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  sixPageSample,
  sourcedChart,
  inputExcerpt,
  updateSlide,
  briefSchema,
} from '../src/domain'
import { change, History, matches } from '../src/editor'
import { scene, warnings } from '../src/scene'
import {
  SaveQueue,
  readProject,
  recent,
  type StorageAPI,
  type Sync,
} from '../src/projects'
import {
  createEngine,
  eligibleModels,
  quotaText,
  type Anna,
} from '../src/generation'

test('M2-01,03 history and stale targets', () => {
  const deck = sixPageSample(),
    id = deck.slides[2].id
  const history = new History()
  const initial = { deck, id }
  let cur = history.perform(initial, { type: 'insert' })
  cur = history.perform(cur, { type: 'duplicate' })
  cur = history.perform(cur, { type: 'move', index: 0 })
  cur = history.perform(cur, { type: 'delete' })
  const order = cur.deck.slides.map((s) => s.id)
  for (let i = 0; i < 4; i++) cur = history.travel(cur, 'undo')
  assert.deepEqual(
    cur.deck.slides.map((s) => s.id),
    deck.slides.map((s) => s.id),
  )
  for (let i = 0; i < 4; i++) cur = history.travel(cur, 'redo')
  assert.deepEqual(
    cur.deck.slides.map((s) => s.id),
    order,
  )
  assert.throws(() =>
    change({ deck, id: 'missing' }, { type: 'move', index: 2 }),
  )
  const target = { deckId: deck.id, slideId: id, revision: 0 }
  const edited = updateSlide(deck, id, { title: '手改' })
  const deleted = change(
    { deck: edited, id: deck.slides[3].id },
    { type: 'delete' },
  ).deck
  assert.equal(matches(deleted, target), false)
  assert.equal(
    matches(deleted, { ...target, slideId: deck.slides[3].id }),
    false,
  )
  assert.equal(matches(sixPageSample(), target), false)
})
test('M2-02,10 layouts preserve data and flag overflow, ambiguous figures stay out', () => {
  const deck = sixPageSample()
  for (const theme of ['paper', 'night'] as const) {
    for (const layout of [
      'points',
      'chart',
      'columns',
      'cover',
      'closing',
    ] as const) {
      const slide = {
        ...deck.slides[3],
        layout,
        title: '很长的测试 mixed words '.repeat(6),
      }
      assert.ok(warnings(slide, '').length)
      assert.ok(scene(slide, 4, 6, '', theme).length)
      assert.deepEqual(slide.chart?.values, [12, 18, 25])
      assert.ok(slide.notes)
    }
  }
  assert.equal(sourcedChart('第1周自提订单13'), undefined)
  assert.equal(sourcedChart('第1周自提订单12单，第1周自提订单36单'), undefined)
  assert.equal(sourcedChart('推测金额500元'), undefined)
  assert.equal(
    briefSchema.safeParse({ ...deck.brief, topic: ' ' }).success,
    false,
  )
  assert.equal(inputExcerpt('文'.repeat(6500)).length, 6000)
})
test('M2-04,05 serialized coalescing, reload, conflict, quota and network loss', async () => {
  let stored: unknown,
    rev = 0,
    offline = false
  const api: StorageAPI = {
    async list() {
      return {
        items: [
          { key: 'folio/projects/' + deck.id, metadata: { title: '复盘' } },
        ],
      }
    },
    async get() {
      return { exists: rev > 0, value: stored, etag: String(rev) }
    },
    async set(args) {
      if (offline) throw Error('network')
      if (rev && args.if_match !== String(rev))
        throw Error('precondition_failed')
      stored = args.value
      return { etag: String(++rev) }
    },
  }
  const deck = sixPageSample()
  const states: Sync[] = []
  const first = new SaveQueue(api, undefined, (s) => states.push(s))
  first.enqueue(deck)
  const writing = first.flush()
  for (let i = 1; i <= 3; i++) first.enqueue({ ...deck, revision: i })
  await writing
  assert.equal(rev, 2)
  assert.equal((await readProject(api, deck.id)).deck.revision, 3)
  assert.equal((await recent(api))[0].title, '复盘')
  const second = new SaveQueue(api, String(rev), (s) => states.push(s))
  offline = true
  first.enqueue(deck)
  await first.flush()
  assert.equal(states.at(-1), 'error')
  offline = false
  await first.flush()
  assert.equal(states.at(-1), 'saved')
  second.enqueue(deck)
  await second.flush()
  assert.equal(states.at(-1), 'conflict')
  first.enqueue({
    ...deck,
    brief: { ...deck.brief, source: '文'.repeat(15000) },
  })
  await first.flush()
  assert.equal(states.at(-1), 'large')
  first.dispose()
  second.dispose()
})
test('M2-06,07 rewrite validates response, preserves original, reports 429 without retry', async () => {
  const deck = sixPageSample(),
    s = deck.slides[5]
  const original = structuredClone(s)
  let calls = 0
  const api: Anna = {
    llm: {
      catalog: async () => ({ models: [] }),
      async complete() {
        if (calls++) throw Error('429')
        return {
          content: {
            text: JSON.stringify({
              ...s,
              title: '行动清单',
              bullets: ['记录', '复盘', '决策'],
              id: 'invalid',
            }),
          },
          stopReason: 'endTurn',
        }
      },
      async *stream() {},
    },
  }
  const engine = createEngine(api, 'mock', () => {})
  const patch = await engine.rewrite(s, '改为三条行动建议')
  assert.deepEqual(s, original)
  assert.equal('id' in patch, false)
  await assert.rejects(engine.rewrite(s, '重试'), /429/)
  assert.equal(calls, 2)
  assert.equal(eligibleModels([]).length, 0)
  assert.equal(quotaText(null), '余额未知')
  assert.match(quotaText(0.8), /余额偏低/)
})
