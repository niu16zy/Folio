import { expect, test } from '@playwright/test'

test('M1-07: keyboard editing, playback, escape and focus at 390px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const open = page.getByRole('button', { name: '打开示例' })
  await open.focus()
  await page.keyboard.press('Enter')
  const start = page.getByRole('button', { name: '播放', exact: true })
  await start.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  for (let i = 1; i < 6; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: '下一页' })).toBeDisabled()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(start).toBeFocused()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390)
})

for (const fault of ['maxTokens', 'missing', 'json']) {
  test(
    'M1-04/05: confirm outline then retry one failed page · ' + fault,
    async ({ page }) => {
      await page.goto('/')
      await page.evaluate((fault) => {
        document.body.replaceChildren()
        const frame = document.createElement('iframe')
        frame.title = 'Folio'
        frame.src = '/?wid=fixture&t=offline'
        frame.style.cssText = 'width:100%;height:90vh;border:none'
        const counter = document.createElement('output')
        counter.id = 'counts'
        const calls: string[] = []
        addEventListener('message', (e) => {
          if (e.source !== frame.contentWindow || e.origin !== location.origin)
            return
          const q = e.data
          if (q.kind !== 'req') return
          const post = (payload: unknown) =>
            frame.contentWindow!.postMessage(payload, location.origin)
          let result: unknown = {}
          if (q.ns === 'llm' && q.method === 'catalog')
            result = { models: [{ modelName: 'offline-test' }] }
          if (q.ns === 'llm' && q.method === 'complete') {
            calls.push('outline')
            result = {
              content: {
                text: JSON.stringify({
                  slides: ['封面', '样例数据', '建议'].map((title, i) => ({
                    title,
                    claim: '素材要点',
                    layout: ['cover', 'chart', 'points'][i],
                  })),
                }),
              },
              stopReason: 'endTurn',
            }
          }
          if (q.ns === 'llm' && q.method === 'stream') {
            const title = JSON.parse(q.args.messages[0].content.text).page.title
            calls.push(title)
            const broken = calls.length === 4
            result = { stream_id: q.id }
            const text =
              broken && fault === 'json'
                ? 'invalid'
                : JSON.stringify({ bullets: ['核对试点'], notes: '正常完成' })
            setTimeout(() => {
              const send = (seq: number, payload: unknown, done: boolean) =>
                post({
                  kind: 'event',
                  event: 'rpc.stream',
                  payload: { stream_id: q.id, seq, payload, done },
                })
              send(1, { event: 'model_token', text }, false)
              send(
                2,
                broken && fault === 'missing'
                  ? null
                  : {
                      event: 'complete',
                      stopReason:
                        broken && fault === 'maxTokens'
                          ? 'maxTokens'
                          : 'endTurn',
                    },
                true,
              )
            }, 50)
          }
          counter.textContent = JSON.stringify(calls)
          post({ kind: 'res', id: q.id, result })
        })
        document.body.append(counter, frame)
      }, fault)
      const app = page.frameLocator('iframe')
      await expect(app.getByText('Anna 已连接')).toBeVisible()
      await app.getByRole('button', { name: '新建简报' }).click()
      await app.getByRole('button', { name: '填入试点素材' }).click()
      await app.getByLabel('页数').fill('3')
      await app.getByRole('button', { name: '生成大纲' }).click()
      await app.getByLabel('标题', { exact: true }).nth(1).fill('复核订单')
      await app.getByRole('button', { name: '移除页' }).last().click()
      await app.getByRole('button', { name: '添加一页' }).click()
      await app.getByLabel('标题', { exact: true }).last().fill('行动安排')
      await expect(page.locator('#counts')).toHaveText('["outline"]')
      await app.getByRole('button', { name: '确认并生成正文' }).click()
      await expect(app.getByRole('alert')).toContainText('生成失败')
      await expect(page.locator('#counts')).toHaveText(
        '["outline","封面","复核订单","行动安排"]',
      )
      await app.getByRole('button', { name: /行动安排.*失败/ }).click()
      await expect(app.getByLabel('讲者备注')).toHaveValue('')
      await app.getByRole('button', { name: /重试本页/ }).click()
      await expect(app.getByLabel('讲者备注')).toHaveValue('正常完成')
      await expect(page.locator('#counts')).toHaveText(
        '["outline","封面","复核订单","行动安排","行动安排"]',
      )
    },
  )
}
