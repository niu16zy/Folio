import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import JSZip from 'jszip'
import { writeFile } from 'node:fs/promises'
import { sixPageSample } from '../src/domain'
import { preview, propose, type Agent } from '../src/Copilot'
import { History } from '../src/editor'
import { scene } from '../src/scene'
import { pack, unpack, type Files } from '../src/assets'
import { snapshot, publish, lookup, type ShareAPI } from '../src/Share'
import { preparePicture, readScreenshot } from '../src/Intake'
import type { Anna } from '../src/generation'
import { presentation } from '../src/export'
const picture = {
  width: 100,
  height: 50,
  data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAyAGQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD5/ooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//2Q==',
}
test('M3-02 reject bad uploads, vision only receives image and returns review text', async () => {
  await assert.rejects(
    preparePicture({ type: 'image/png', size: 7000000 } as File),
    /6 MiB/,
  )
  const file = { type: 'image/jpeg', size: 1024 } as File
  Object.assign(globalThis, {
    createImageBitmap: async () => {
      throw Error()
    },
  })
  await assert.rejects(preparePicture(file), /解码/)
  Object.assign(globalThis, {
    createImageBitmap: async () => ({ width: 5000, height: 5000, close() {} }),
  })
  await assert.rejects(preparePicture(file), /像素/)
  const anna = {
    llm: {
      async complete(req: unknown) {
        assert.ok(JSON.stringify(req).includes(picture.data.split(',')[1]))
        return { stopReason: 'endTurn', content: { text: '订单【待确认】' } }
      },
    },
  } as Anna
  assert.equal(await readScreenshot(anna, 'vision', picture), '订单【待确认】')
})
test('M3-03 proposal is scoped, duplicate frames ignored, atomic undo, failed tools', async () => {
  const deck = sixPageSample()
  deck.brief.source = 'PRIVATE'
  deck.slides[0].notes = 'PRIVATE'
  const before = { deck, id: deck.slides[0].id }
  const plan = {
    steps: [
      { action: 'move', page: 4, to: 2 },
      { action: 'edit', page: 1, title: 'A' },
      { action: 'add', page: 2, title: 'B' },
      { action: 'delete', page: 6 },
    ],
    suggestions: ['a', 'b', 'c'],
  }
  let deleted = false
  const agent: Agent = {
    async session({ toolHandlers }) {
      return {
        async *run(req) {
          assert.ok(!req.content.includes('PRIVATE'))
          assert.deepEqual(req.allowed_tools, ['propose_changes'])
          const call = toolHandlers.propose_changes
          call(plan, { callId: 'x' })
          assert.match(call({}, { callId: 'x' }), /忽略/)
          yield { event: 'complete' }
        },
        async delete() {
          deleted = true
        },
      }
    },
  }
  const result = await propose(agent, before, '改稿')
  assert.ok(deleted)
  assert.equal(result.next.deck.slides[1].id, deck.slides[3].id)
  assert.equal(result.lines.length, 4)
  const history = new History()
  history.accept(before, result.next)
  assert.deepEqual(
    history.travel(result.next, 'undo').deck.slides.map((s) => s.title),
    deck.slides.map((s) => s.title),
  )
  assert.throws(() =>
    preview(before, { ...plan, steps: [{ action: 'move', page: 1, to: 10 }] }),
  )
  await assert.rejects(
    propose(
      {
        async session() {
          throw Error('offline')
        },
      },
      before,
      'test',
    ),
  )
})
function illustrated() {
  const deck = sixPageSample()
  deck.theme = 'berry'
  Object.assign(deck.slides[1], {
    layout: 'metric',
    metric: '001234567890123456789.00 万 USD',
  })
  Object.assign(deck.slides[2], { layout: 'picture', picture })
  return deck
}
test('M3-04 native PowerPoint text and image keep precision and geometry', async () => {
  const deck = illustrated()
  const img = scene(deck.slides[2], 3, 6, '', deck.theme).find(
    (e) => e.kind === 'picture',
  )!
  assert.equal(img.w / img.h, 2)
  const data = await presentation(deck).write({
    outputType: 'nodebuffer',
    compression: true,
  })
  assert.ok(Buffer.isBuffer(data))
  const zip = await JSZip.loadAsync(data)
  assert.ok(
    (await zip.file('ppt/slides/slide2.xml')!.async('string')).includes(
      deck.slides[1].metric!,
    ),
  )
  assert.match(
    await zip.file('ppt/slides/slide3.xml')!.async('string'),
    /<p:pic>/,
  )
  if (process.env.FOLIO_OFFICE_SAMPLE === '1')
    await writeFile('evidence/m3-six.pptx', data)
})
test('M3-04 APS confirms binary before saving references, reuses and restores image', async () => {
  const deck = illustrated()
  const original = globalThis.fetch
  let count = 0
  let body: Blob
  globalThis.fetch = async (_, req) => {
    if (req?.body) body = req.body as Blob
    return new Response(body)
  }
  const files: Files = {
    async upload_init() {
      count++
      return { put_url: 'put', headers: {} }
    },
    async upload_finalize(req) {
      return { ...req, etag: 'e' }
    },
    async download_url() {
      return { get_url: 'get', etag: 'e', size_bytes: body.size }
    },
  }
  try {
    const raw = await pack(deck, files)
    await pack(deck, files)
    assert.equal(count, 1)
    assert.ok(!JSON.stringify(raw).includes('base64'))
    assert.deepEqual((await unpack(raw, files)).slides[2].picture, picture)
  } finally {
    globalThis.fetch = original
  }
})
test('M3-05/06 public HTML, incomplete upload, unknown result, update and revoke', async () => {
  const dom = new JSDOM()
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
  })
  const deck = illustrated()
  deck.brief.source = 'SECRET'
  deck.slides[0].notes = 'SECRET'
  deck.slides[0].title = '<script>alert(1)</script>'
  for (const s of deck.slides) if (s.chart) s.chart.source = 'SECRET'
  const html = await snapshot(deck).text()
  assert.doesNotMatch(html, /SECRET|fetch\(/)
  const page = new JSDOM(html)
  assert.equal(
    page.window.document.querySelectorAll(
      'script,iframe,object,embed,[onload],[onclick]',
    ).length,
    0,
  )
  assert.equal(page.window.document.querySelectorAll('section').length, 6)
  page.window.close()
  assert.match(html, /href="#p1"/)
  assert.match(html, /&lt;script&gt;/)
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response()
  let ok = false,
    active = false,
    count = 0
  const files: Files = {
    async upload_init() {
      return { put_url: 'put', headers: {} }
    },
    async upload_finalize(req) {
      if (!ok) throw Error('failure')
      return { ...req, etag: 'e' }
    },
    async download_url() {
      throw Error()
    },
  }
  const pub = {
    title: 'sample',
    url: 'https://example.org',
    pub_id: 'p',
    status: 'active',
    version: 1,
  }
  const api: ShareAPI = {
    async list() {
      return { items: active ? [pub] : [] }
    },
    async publish(args) {
      count++
      if (!active) {
        active = true
        throw Error('timeout')
      }
      assert.equal(args.pub_id, 'p')
      return { ...pub, version: 2 }
    },
    async revoke() {
      active = false
    },
  }
  try {
    const send = () => publish(api, files, deck, 'sample')
    await assert.rejects(send(), /failure/)
    assert.equal(count, 0)
    ok = true
    await assert.rejects(send(), /timeout/)
    await assert.rejects(send(), /刷新/)
    assert.equal(count, 1)
    const prev = await lookup(api, 'sample')
    assert.equal((await publish(api, files, deck, 'sample', prev)).url, pub.url)
    await api.revoke({ pub_id: 'p' })
    assert.equal(await lookup(api, 'sample'), undefined)
  } finally {
    globalThis.fetch = original
    dom.window.close()
  }
})
