import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createElement } from 'react'
import { sixPageSample, type Deck } from '../src/domain'
import type { Anna } from '../src/generation'

test('M2-03/04/09 Node mock host: delayed stream, deletion, save and reopen from APS', async () => {
  const dom = new JSDOM('<html><body></body></html>', {
    url: 'https://local.test/',
  })
  Object.defineProperty(dom.window, 'parent', { value: {}, configurable: true })
  for (const key of [
    'window',
    'document',
    'navigator',
    'localStorage',
    'sessionStorage',
    'HTMLElement',
    'FormData',
    'Node',
    'Element',
    'MutationObserver',
    'Event',
    'KeyboardEvent',
    'getComputedStyle',
  ]) {
    Object.defineProperty(globalThis, key, {
      value: dom.window[key],
      configurable: true,
    })
  }
  const { render, fireEvent, screen, cleanup, act } = await import(
    '@testing-library/react'
  )
  const { AnnaAppRuntime } = await import('@anna-ai/app-runtime')
  const { default: App } = await import('../src/App')
  let resume!: () => void
  const delayed = new Promise<void>((resolve) => {
    resume = resolve
  })
  const sample = sixPageSample()
  const titles: string[] = []
  const saved = new Map<string, Deck>()
  let version = 0
  const entry = {
    requestId: 'one',
    topic: '聊天主题',
    summary: '短摘要',
    audience: '运营',
    goal: '复盘',
  }
  let deliver!: (v: unknown) => void
  const host: Anna = {
    entryPayload: entry,
    on(event, fn) {
      assert.equal(event, 'entry_payload')
      deliver = fn
      return () => {}
    },
    storage: {
      async get({ key }) {
        return {
          exists: saved.has(key),
          value: saved.get(key),
          etag: String(version),
        }
      },
      async set({ key, value, if_match }) {
        if (saved.has(key)) assert.equal(if_match, String(version))
        assert.ok('slides' in value)
        saved.set(key, structuredClone(value))
        return { etag: String(++version) }
      },
      async list() {
        return {
          items: Array.from(saved, ([key, d]) => ({
            key,
            metadata: { title: d.brief.topic, count: d.slides.length },
          })),
        }
      },
    },
    llm: {
      async catalog() {
        return { models: [{ modelName: 'mock' }], quota: { remainingCU: 0.7 } }
      },
      async complete() {
        return {
          content: { text: JSON.stringify({ slides: sample.slides }) },
          stopReason: 'endTurn',
        }
      },
      async *stream(req) {
        const title = JSON.parse(req.messages[0].content.text).page.title
        titles.push(title)
        if (titles.length === 3) await delayed
        yield {
          event: 'complete',
          stopReason: 'endTurn',
          content: {
            text: JSON.stringify({ bullets: ['流内容'], notes: '已生成' }),
          },
        }
      },
    },
  }
  AnnaAppRuntime.connect = async () => host
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }))
  render(createElement(App))
  await screen.findByText(/余额偏低/)
  await screen.findByText(/来自 Anna/)
  act(() => deliver(entry))
  click('导入新简报')
  assert.ok(screen.getByDisplayValue('短摘要'))
  assert.equal(screen.queryByText(/来自 Anna/), null)
  act(() => deliver({ ...entry, requestId: 'two', topic: '第二次接力' }))
  assert.ok(screen.getByText(/第二次接力/))
  assert.equal(screen.queryByText('导入新简报'), null)
  assert.ok(screen.getByDisplayValue('聊天主题'))
  click('忽略这条')
  click('填入试点素材')
  click('生成大纲')
  await screen.findByText('确认大纲')
  click('确认并生成正文')
  await screen.findByText(/生成第 3 页/)
  click(/第 3 页/)
  fireEvent.change(screen.getByLabelText('标题'), {
    target: { value: '保留手改' },
  })
  click('应用编辑')
  click(/第 4 页/)
  click('删除页')
  await act(async () => {
    resume()
    await delayed
  })
  await screen.findByText(/已同步至 Anna/, {}, { timeout: 2500 })
  assert.equal(titles.length, 5)
  assert.ok(!titles.includes(sample.slides[3].title))
  const deck = Array.from(saved.values())[0]
  assert.equal(deck.slides.length, 5)
  assert.equal(deck.slides[2].title, '保留手改')
  assert.equal(deck.slides[2].notes, '')
  assert.equal(deck.slides[4].notes, '已生成')
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
  render(createElement(App))
  await screen.findByText(/Anna 云端/)
  click(/Anna 云端/)
  await screen.findByRole('button', { name: /保留手改/ })
  cleanup()
  dom.window.close()
})
