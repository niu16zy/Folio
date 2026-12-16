import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createElement } from 'react'
import { deckSchema } from '../src/domain'
import { presentation } from '../src/export'
import { writeFile } from 'node:fs/promises'

test('M2 Node DOM: six-page edit, reorder, reject/stale/apply/undo rewrite, refresh and denied fullscreen', async () => {
  const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://local.test/',
  })
  for (const key of [
    'window',
    'document',
    'navigator',
    'localStorage',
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
      value: window[key],
      configurable: true,
    })
  }
  Object.assign(globalThis, { requestAnimationFrame: (cb: () => void) => cb() })
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  window.HTMLElement.prototype.requestFullscreen = async () => {
    throw Error('denied')
  }
  const { render, fireEvent, screen, cleanup } = await import(
    '@testing-library/react'
  )
  const { default: App } = await import('../src/App')
  const button = (name: string | RegExp) => screen.getByRole('button', { name })
  const click = (name: string | RegExp) => fireEvent.click(button(name))
  const field = (label: string) =>
    screen.getByLabelText(label) as HTMLInputElement
  const set = (label: string, value: string) =>
    fireEvent.change(field(label), { target: { value } })
  render(createElement(App))
  click('打开示例')
  click(/第 4 页/)
  set('数值2', '24')
  set('来源', 'S1 · 第 2 周手动修订为 24 单')
  click('应用编辑')
  assert.equal(field('数值2').value, '24')
  set('主题', 'night')
  click(/第 6 页/)
  const title = field('标题').value
  set('当前页改写', '改成三条行动建议')
  click('演练改写 · 免费')
  await screen.findByText('建议稿')
  click('拒绝')
  assert.equal(field('标题').value, title)
  click('演练改写 · 免费')
  await screen.findByText('建议稿')
  set('标题', '手改标题')
  click('应用编辑')
  assert.ok((button('应用建议') as HTMLButtonElement).disabled)
  click('拒绝')
  click('演练改写 · 免费')
  await screen.findByText('建议稿')
  const before = field('主张').value
  click('应用建议')
  assert.notEqual(field('主张').value, before)
  click('撤销')
  assert.equal(field('主张').value, before)
  click('重做')
  click('撤销')
  set('标题', title)
  click('应用编辑')
  fireEvent.keyDown(button(/第 6 页/), { key: 'ArrowUp', altKey: true })
  assert.match(document.activeElement!.textContent!, /5 · 结尾/)
  click('撤销')
  click('播放')
  fireEvent.keyDown(document, { key: 'ArrowLeft' })
  click('备注')
  assert.ok(document.querySelector('dialog p'))
  fireEvent.keyDown(document, { key: 'Escape' })
  assert.equal(document.querySelector('dialog'), null)
  cleanup()
  render(createElement(App))
  click(/6 页 · 本地稿/)
  click(/第 4 页/)
  assert.equal(field('数值2').value, '24')
  assert.equal(field('主题').value, 'night')
  const deck = deckSchema.parse(
    JSON.parse(localStorage.getItem(localStorage.key(0)!)!).deck,
  )
  cleanup()
  window.close()
  if (process.env.FOLIO_OFFICE_SAMPLE === '1') {
    const data = await presentation(deck).write({
      outputType: 'nodebuffer',
      compression: true,
    })
    assert.ok(Buffer.isBuffer(data))
    await writeFile('evidence/m2-six.pptx', data)
  }
})
