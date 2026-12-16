import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Canvas } from './Canvas'
import { upload, type Files } from './assets'
import { deckSchema, type Deck } from './domain'

type Publication = {
  pub_id: string
  url: string
  title: string
  status: string
  version: number
}
export type ShareAPI = {
  list(args: {
    cursor?: string
  }): Promise<{ items: Publication[]; next_cursor?: string | null }>
  publish(args: {
    entry: string
    paths: string[]
    title: string
    pub_id?: string
  }): Promise<Publication>
  revoke(args: { pub_id: string }): Promise<unknown>
}
export function snapshot(deck: Deck) {
  const { slides, theme, brief } = deckSchema.parse(deck)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    flushSync(() =>
      root.render(
        <>
          {slides.map((s, i) => (
            <section id={'p' + i} key={s.id}>
              <Canvas
                slide={{ ...s, chart: s.chart && { ...s.chart, source: '' } }}
                page={i + 1}
                total={slides.length}
                audience={brief.audience}
                theme={theme}
              />
              <nav>
                {i > 0 && <a href={'#p' + (i - 1)}>上一页</a>}　{i + 1} /{' '}
                {slides.length}　
                {i + 1 < slides.length && <a href={'#p' + (i + 1)}>下一页</a>}
              </nav>
            </section>
          ))}
        </>,
      ),
    )
    const body = new Blob(
      [
        '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Folio</title><style>body{background:#15263b;color:white;font-family:system-ui;margin:0}section{width:min(100%,158vh);margin:auto;min-height:100vh;display:grid;align-content:center}nav{text-align:center;padding:10px}a{color:white}.canvas{position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;container-type:inline-size}.canvas>div{position:absolute}.scene-text{line-height:1.2;overflow:hidden;overflow-wrap:anywhere;letter-spacing:-.03em}.bars{display:flex;gap:4%;align-items:end}.bar-column{height:100%;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:end;gap:1%;font-size:1.8cqw}.bar-column i{width:54%}.bar-column span{font-size:1.5cqw}</style><body>',
        container.innerHTML,
        '</body></html>',
      ],
      { type: 'text/html' },
    )
    if (body.size > 3 * 1024 * 1024) throw Error('快照超过 3 MiB')
    return body
  } finally {
    root.unmount()
  }
}
export async function lookup(api: ShareAPI, title: string) {
  let cursor: string | undefined
  do {
    const page = await api.list({ cursor })
    const pub = page.items.find(
      (p) => p.title === title && p.status === 'active',
    )
    if (pub) return pub
    cursor = page.next_cursor || undefined
  } while (cursor)
}
export async function publish(
  api: ShareAPI,
  files: Files,
  deck: Deck,
  title: string,
  previous?: Publication,
) {
  const body = snapshot(deck)
  const existing = await lookup(api, title)
  if (
    existing?.pub_id !== previous?.pub_id ||
    existing?.version !== previous?.version
  )
    throw Error('请刷新分享状态')
  const entry = 'folio/shares/' + crypto.randomUUID() + '/index.html'
  await upload(files, entry, body)
  return api.publish({
    paths: [entry],
    entry,
    title,
    ...(existing ? { pub_id: existing.pub_id } : {}),
  })
}
export function Share({
  api,
  files,
  deck,
  disabled,
}: {
  api: ShareAPI
  files: Files
  deck: Deck
  disabled: boolean
}) {
  const [pub, set] = useState<Publication>()
  const [known, ready] = useState(false)
  const [pending, wait] = useState(false)
  const [error, warn] = useState(false)
  const lock = useRef(false)
  async function perform(action: 'check' | 'send' | 'remove') {
    if (lock.current) return
    lock.current = true
    wait(true)
    warn(false)
    try {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(deck.id),
      )
      const title =
        'Folio · ' +
        Array.from(new Uint8Array(digest).slice(0, 10), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join('')
      if (action === 'remove' && pub) {
        await api.revoke({ pub_id: pub.pub_id })
        set(undefined)
      } else if (action === 'send')
        set(await publish(api, files, deck, title, pub))
      else set(await lookup(api, title))
      ready(true)
    } catch {
      ready(false)
      warn(true)
    } finally {
      lock.current = false
      wait(false)
    }
  }
  return (
    <details className="intake">
      <summary>公开分享 · 只读快照</summary>
      <p>
        任何持链接者均可查看所有页面（含受众、图表和配图）。不附原始笔记、图表来源字段或讲稿。请先检查页面中的敏感内容。编辑不会自动同步至公开链接。
      </p>
      <button disabled={pending} onClick={() => perform('check')}>
        查询分享状态
      </button>
      {known && (
        <button disabled={pending || disabled} onClick={() => perform('send')}>
          {pub ? '确认更新原链接' : '确认公开当前稿件'}
        </button>
      )}
      {known && pub && (
        <>
          <input
            aria-label="公开链接"
            readOnly
            value={pub.url}
            onFocus={(e) => e.target.select()}
          />
          <button disabled={pending} onClick={() => perform('remove')}>
            撤回公开链接
          </button>
        </>
      )}
      {pending && <small>处理中…</small>}
      {error && (
        <p role="alert">操作未确认，请查询状态后再操作。也可导出 PPTX。</p>
      )}
    </details>
  )
}
