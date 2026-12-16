import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus, platform, arch } from 'node:os'
import { createElement } from 'react'
import { JSDOM } from 'jsdom'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const now = () => performance.now()
async function run() {
  const dom = new JSDOM('<body/>', { url: 'https://local.test/' })
  for (const key of [
    'window',
    'document',
    'navigator',
    'localStorage',
    'sessionStorage',
    'HTMLElement',
    'Node',
    'Element',
    'MutationObserver',
    'Event',
    'getComputedStyle',
  ] as const)
    Object.defineProperty(globalThis, key, {
      value: dom.window[key],
      configurable: true,
    })
  const { render, fireEvent, cleanup } = await import('@testing-library/react')
  async function sample() {
    const start = now()
    const { default: App } = await import('../src/App')
    const view = render(createElement(App))
    const btn = view.getByText('打开示例')
    const home = now() - start
    const opened = now()
    fireEvent.click(btn)
    assert.ok(view.getByLabelText('标题'))
    const edit = now() - opened
    cleanup()
    const { sixPageSample, makeDeck, updateSlide } = await import(
      '../src/domain'
    )
    const { createEngine } = await import('../src/generation')
    const { slides, brief } = sixPageSample()
    const engine = createEngine(null, 'fixture', () => {})
    const result: Record<string, number> = { home, edit }
    for (const lanes of [1, 2]) {
      let deck = makeDeck(
        brief,
        slides.map(({ title, claim, layout }) => ({ title, claim, layout })),
        'fixture',
      )
      const queue = deck.slides.slice()
      const t = now()
      async function worker() {
        while (queue.length) {
          const slide = queue.shift()!
          await delay(20)
          const body = await engine.body(brief, slide, () => {})
          deck = updateSlide(deck, slide.id, { ...body, status: 'ready' })
          result['first' + lanes] ??= now() - t
        }
      }
      await Promise.all(Array.from({ length: lanes }, worker))
      result['all' + lanes] = now() - t
      assert.ok(deck.slides.every((s) => s.status === 'ready'))
    }
    const t = now()
    const { presentation } = await import('../src/export')
    await presentation(sixPageSample()).write({
      outputType: 'nodebuffer',
      compression: true,
    })
    result.export = now() - t
    return result
  }
  const rows = []
  for (let i = 0; i < 2; i++) rows.push(await sample())
  dom.window.close()
  return rows
}
if (process.argv.includes('--child')) {
  console.log(JSON.stringify(await run()))
} else {
  const cold: Record<string, number>[] = []
  let warm: Record<string, number>[] = []
  for (let i = 0; i < 5; i++) {
    const data = JSON.parse(
      execFileSync(
        process.execPath,
        [...process.execArgv, process.argv[1], '--child'],
        { encoding: 'utf8' },
      ),
    )
    cold.push(data[0])
    warm.push(data[1])
  }
  function stats(rows: typeof cold) {
    return Object.fromEntries(
      Object.keys(rows[0]).map((key) => {
        const values = rows.map((r) => +r[key].toFixed(2)).sort((a, b) => a - b)
        return [key, { median: values[2], max: values[4] }]
      }),
    )
  }
  const report = {
    node: process.version,
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
    unit: 'ms',
    mockDelayPerSlide: 20,
    cold: stats(cold),
    warm: stats(warm),
    samples: { cold, warm },
  }
  mkdirSync('reports', { recursive: true })
  writeFileSync('reports/bench.json', JSON.stringify(report, null, 2))
  console.log(report.cold, report.warm)
}
