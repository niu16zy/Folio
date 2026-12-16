import { pack, unpack, type Files, type Stored } from './assets'
import { type Deck } from './domain'

const prefix = 'folio/projects/'
type Key = { key: string; scope: 'app' }
export type ProjectInfo = {
  id: string
  title: string
  count: number
  updated: string
}
export type StorageAPI = {
  get(args: Key): Promise<{ exists: boolean; value: unknown; etag?: string }>
  set(
    args: Key & {
      value: Stored
      if_match?: string
      metadata: { title: string; count: number }
    },
  ): Promise<{ etag: string }>
  list(args: { prefix: string; scope: 'app'; cursor?: string }): Promise<{
    items: {
      key: string
      metadata?: { title?: string; count?: number }
      updated_at?: string
    }[]
    next_cursor?: string | null
  }>
}
export type Pending = { deck: Deck; etag?: string }
export type Sync = 'pending' | 'saved' | 'conflict' | 'error' | 'large'
export const labels = {
  pending: '待同步',
  saved: '已同步至 Anna',
  conflict: '版本冲突 · 本地修改待同步',
  error: '同步失败 · 请检查网络或存储额度',
  large: '超过 32 KiB · 请下载工程快照',
}
const keyFor = (id: string): Key => ({ scope: 'app', key: prefix + id })
export async function recent(api: StorageAPI) {
  const result: ProjectInfo[] = []
  let cursor: string | undefined
  do {
    const page = await api.list({ scope: 'app', prefix, cursor })
    for (const item of page.items) {
      if (item.key.startsWith(prefix))
        result.push({
          id: item.key.slice(prefix.length),
          title: item.metadata?.title || '未命名简报',
          count: item.metadata?.count || 0,
          updated: item.updated_at || '',
        })
    }
    cursor = page.next_cursor || undefined
  } while (cursor)
  return result.sort((a, b) => b.updated.localeCompare(a.updated))
}
export async function readProject(
  api: StorageAPI,
  id: string,
  files?: Files,
): Promise<Pending> {
  const item = await api.get(keyFor(id))
  if (!item.exists || !item.etag)
    throw Error('未能读取 Anna 项目版本，请刷新后重试。')
  const deck = await unpack(item.value, files)
  if (deck.id !== id) throw Error('项目编号不一致')
  return { deck, etag: item.etag }
}

export class SaveQueue {
  private writing = false
  private pending?: Deck
  private timer?: ReturnType<typeof setTimeout>
  private stopped = false
  constructor(
    private api: StorageAPI,
    private etag: string | undefined,
    private notify: (status: Sync, item: Pending) => void,
    private files?: Files,
  ) {}
  enqueue(deck: Deck) {
    this.pending = deck
    this.notify(this.stopped ? 'conflict' : 'pending', {
      deck,
      etag: this.etag,
    })
    clearTimeout(this.timer)
    if (!this.stopped) this.timer = setTimeout(() => void this.flush(), 350)
  }
  dispose() {
    clearTimeout(this.timer)
    this.stopped = true
  }
  async flush() {
    clearTimeout(this.timer)
    if (this.writing || this.stopped) return
    this.writing = true
    try {
      while (this.pending && !this.stopped) {
        const deck: Deck = this.pending
        const key = keyFor(deck.id)
        let status: Sync = 'error'
        try {
          const value = await pack(deck, this.files)
          if (
            new TextEncoder().encode(JSON.stringify(value)).byteLength > 32768
          ) {
            this.notify('large', { deck, etag: this.etag })
            return
          }
          // UUID keys are new on create. A previous attempt may already have committed.
          if (!this.etag) {
            const old = await this.api.get(key)
            if (old.exists) {
              if (
                !old.etag ||
                JSON.stringify(await unpack(old.value, this.files)) !==
                  JSON.stringify(deck)
              ) {
                status = 'conflict'
                throw Error('版本冲突')
              }
              this.etag = old.etag
            }
          }
          if (this.stopped) return
          const result = await this.api.set({
            ...key,
            value,
            metadata: { title: deck.brief.topic, count: deck.slides.length },
            ...(this.etag ? { if_match: this.etag } : {}),
          })
          if (!result.etag) throw Error('没有收到 APS 版本')
          this.etag = result.etag
          if (this.stopped) return
          if (this.pending === deck) this.pending = undefined
          this.notify(this.pending ? 'pending' : 'saved', {
            deck: this.pending ?? deck,
            etag: this.etag,
          })
        } catch (error) {
          if (this.stopped) return
          const e = error as {
            code?: unknown
            message?: string
            details?: unknown
          }
          if (
            /precondition.failed|conflict|412/i.test(
              [e?.code, e?.message, JSON.stringify(e?.details)].join(' '),
            )
          )
            status = 'conflict'
          this.stopped = status === 'conflict'
          clearTimeout(this.timer)
          this.notify(status, { deck: this.pending ?? deck, etag: this.etag })
          return
        }
      }
    } finally {
      this.writing = false
    }
  }
}

export function snapshot(deck: Deck) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'Folio-' + deck.id + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
