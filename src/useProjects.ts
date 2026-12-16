import { useEffect, useRef, useState } from 'react'
import { deckSchema, type Deck } from './domain'
import {
  recent,
  readProject,
  SaveQueue,
  labels,
  type Pending,
  type StorageAPI,
  type Sync,
  type ProjectInfo,
} from './projects'

const localKey = 'folio.local.'
const pendingKey = 'folio.unsynced.'
function drafts(hosted: boolean) {
  const items = new Map<string, Pending>()
  try {
    const storage = hosted ? sessionStorage : localStorage
    for (const key of Object.keys(storage)) {
      if (!key.startsWith(hosted ? pendingKey : localKey)) continue
      try {
        const value = JSON.parse(storage.getItem(key)!)
        const deck = deckSchema.parse(value.deck)
        items.set(deck.id, { deck, etag: value.etag })
      } catch {
        continue
      }
    }
    const legacy = localStorage.getItem('folio.m1.draft.v1')
    if (legacy) {
      const deck = deckSchema.parse(JSON.parse(legacy))
      if (
        !items.has(deck.id) &&
        !localStorage.getItem('folio.migrated.' + deck.id)
      )
        items.set(deck.id, { deck })
    }
  } catch {
    /* Storage access may be disabled in an iframe. */
  }
  return items
}
export function useProjects(
  hosted: boolean,
  api?: StorageAPI,
  files?: import('./assets').Files,
) {
  const [local, setLocal] = useState(() => drafts(hosted))
  const [remote, setRemote] = useState<ProjectInfo[]>([])
  const [problem, setProblem] = useState('')
  const [status, setStatus] = useState<Sync>()
  const [hint, setHint] = useState('')
  const queues = useRef(new Map<string, SaveQueue>())
  const currentId = useRef('')
  const cache = useRef(local)
  const version = useRef<string | undefined>(undefined)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    let active = true
    function refresh() {
      setOnline(navigator.onLine)
      if (!api || !navigator.onLine) return
      void recent(api)
        .then((items) => {
          if (active) {
            setRemote(items)
            setProblem('')
          }
        })
        .catch(() => {
          if (active) setProblem('无法读取 Anna 项目列表，仍可打开本地稿。')
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }, [api])
  function record(state: Sync, item: Pending) {
    const { deck } = item
    const map = new Map(cache.current)
    let label = hosted ? labels[state] : '本机已保存'
    if (hosted && state === 'saved') {
      map.delete(deck.id)
      setRemote((old) => [
        {
          id: deck.id,
          title: deck.brief.topic,
          count: deck.slides.length,
          updated: new Date().toISOString(),
        },
        ...old.filter((x) => x.id !== deck.id),
      ])
    } else map.set(deck.id, item)
    cache.current = map
    setLocal(map)
    try {
      if (!hosted)
        localStorage.setItem(localKey + deck.id, JSON.stringify(item))
      else if (state === 'saved') {
        sessionStorage.removeItem(pendingKey + deck.id)
        const legacy = localStorage.getItem('folio.m1.draft.v1')
        if (legacy && JSON.parse(legacy).id === deck.id)
          localStorage.setItem('folio.migrated.' + deck.id, '1')
      } else sessionStorage.setItem(pendingKey + deck.id, JSON.stringify(item))
    } catch {
      if (!hosted) label = '仅当前窗口可用'
      else if (state !== 'saved') label += ' · 仅当前窗口可用'
    }
    if (currentId.current === deck.id) {
      setStatus(state)
      setHint(label)
      version.current = item.etag
    }
  }
  function save(deck: Deck) {
    if (!hosted) {
      record('saved', { deck })
      return
    }
    if (!api) {
      record('error', { deck, etag: version.current })
      return
    }
    const writer =
      queues.current.get(deck.id) ??
      new SaveQueue(api, version.current, record, files)
    queues.current.set(deck.id, writer)
    writer.enqueue(deck)
  }
  function start(item: Pending, fromServer = false) {
    if (fromServer) {
      queues.current.get(item.deck.id)?.dispose()
      queues.current.delete(item.deck.id)
    }
    currentId.current = item.deck.id
    version.current = item.etag
    if (fromServer) record('saved', item)
    else save(item.deck)
  }
  function leave() {
    void queues.current.get(currentId.current)?.flush()
  }
  async function retrieve(id: string) {
    if (!api) throw Error('请等待 Anna 连接后重试')
    return readProject(api, id, files)
  }
  return {
    start,
    save,
    leave,
    retrieve,
    status,
    hint,
    online,
    problem,
    local: [...local.values()].reverse(),
    remote: remote.filter((p) => !local.has(p.id)),
  }
}
