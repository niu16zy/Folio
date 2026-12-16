import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Download,
  FileStack,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { AnnaAppRuntime } from '@anna-ai/app-runtime'
import { Canvas } from './Canvas'
import {
  briefSchema,
  deckSchema,
  layouts,
  makeDeck,
  sampleBrief,
  sampleDeck,
  skeleton,
  updateSlide,
  type Brief,
  type Deck,
  type Outline,
  type Slide,
} from './domain'
import {
  eligibleModels,
  createEngine,
  type Model,
  type Anna,
  type Receipt,
} from './generation'
import './style.css'

const sample = sampleDeck()
const blank: Brief = { topic: '', source: '', audience: '', goal: '', count: 6 }
const storageKey = 'folio.m1.draft.v1'
function loadDraft() {
  try {
    return deckSchema.parse(
      JSON.parse(localStorage.getItem(storageKey) || 'null'),
    )
  } catch {
    return null
  }
}
function message(e: unknown) {
  return e instanceof Error ? e.message : '操作失败，请再试一次。'
}
function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      Folio
    </span>
  )
}
function EditSlide({
  slide,
  onSave,
}: {
  slide: Slide
  onSave: (p: Partial<Slide>) => void
}) {
  return (
    <form
      className="inspector"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        onSave({
          title: String(data.get('title')).trim(),
          claim: String(data.get('claim')),
          notes: String(data.get('notes')),
          bullets: String(data.get('bullets') ?? '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        })
      }}
    >
      <h3>编辑页面</h3>
      <label>
        标题
        <input
          name="title"
          defaultValue={slide.title}
          required
          maxLength={120}
        />
      </label>
      <label>
        主张
        <textarea
          name="claim"
          defaultValue={slide.claim}
          maxLength={320}
          rows={2}
        />
      </label>
      {slide.layout === 'points' && (
        <label>
          正文要点（每行一条）
          <textarea
            name="bullets"
            defaultValue={slide.bullets.join('\n')}
            rows={4}
          />
        </label>
      )}
      <label>
        讲者备注
        <textarea
          name="notes"
          defaultValue={slide.notes}
          maxLength={1200}
          rows={3}
        />
      </label>
      <button className="primary">应用编辑</button>
    </form>
  )
}
type OutlineRow = Outline & { id: string }
const rows = (outline: Outline[]): OutlineRow[] =>
  outline.map((o) => ({ ...o, id: crypto.randomUUID() }))

export default function App() {
  const [screen, view] = useState<'home' | 'brief' | 'outline' | 'edit'>('home')
  const [draft, setDraft] = useState(loadDraft)
  const [deck, setDeck] = useState<Deck | null>(null)
  const current = useRef<Deck | null>(null)
  const undo = useRef<Slide[]>([])
  const [brief, setBrief] = useState<Brief>({ ...blank })
  const [outline, setOutline] = useState<OutlineRow[]>([])
  const [active, setActive] = useState(0)
  const [playing, play] = useState(false)
  const [showNotes, showNotesToggle] = useState(false)
  const playButton = useRef<HTMLButtonElement>(null)
  const player = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState('')
  const lock = useRef(false)
  const [error, setError] = useState('')
  const [saveHint, saved] = useState('')
  const [anna, setAnna] = useState<Anna | null>(null)
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [host, setHost] = useState('本地工作区')
  const [mode, setMode] = useState<'anna' | 'fixture'>('fixture')
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const isHosted = window.parent !== window
  useEffect(() => {
    if (!isHosted) return
    let mounted = true
    setHost('正在连接 Anna')
    void (async () => {
      try {
        const a = await AnnaAppRuntime.connect()
        if (!mounted) return
        setAnna(a)
        const choices = eligibleModels(
          (await a.llm.catalog({ serviceType: 'text' })).models,
        )
        const found =
          choices.find((m) => m.modelName === 'qwen3.8-flash') ??
          choices.find((m) => m.isUserPreferred) ??
          choices[0]
        if (!found) throw Error('暂无可用文本模型')
        if (mounted) {
          setModels(choices)
          setModel(found.modelName)
          setMode('anna')
          setHost('Anna 已连接')
        }
      } catch (e) {
        if (mounted) setHost('Anna 模型不可用 · ' + message(e))
      }
    })()
    return () => {
      mounted = false
    }
  }, [isHosted])
  function commit(next: Deck, previous?: Slide) {
    if (previous) undo.current = [...undo.current.slice(-39), previous]
    current.current = next
    setDeck(next)
    if (next.mode === 'sample' && draft && draft.mode !== 'sample') {
      saved('示例仅在当前编辑器内保存')
      return
    }
    setDraft(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      saved('草稿已保存')
    } catch {
      saved('仅保存在当前窗口')
    }
  }
  function open(d: Deck) {
    undo.current = []
    setError('')
    setActive(0)
    commit(d)
    view('edit')
  }
  function goHome() {
    if (!lock.current) {
      view('home')
      setError('')
    }
  }
  function begin() {
    if (lock.current) return false
    lock.current = true
    setError('')
    return true
  }
  function end() {
    lock.current = false
    setBusy('')
    setProgress('')
  }
  function engine(kind: 'anna' | 'fixture' | 'sample') {
    if (kind === 'anna' && (!model || !anna))
      throw Error('请在已连接的 Anna App 内继续真实生成。')
    return createEngine(
      kind === 'anna' ? anna : null,
      kind === 'anna' ? model : '本地演练',
      (r) => setReceipts((all) => [...all, r]),
    )
  }
  async function plan(e: React.FormEvent) {
    e.preventDefault()
    const result = briefSchema.safeParse(brief)
    if (!result.success) {
      setError('请填写简报主题，并将页数设为 3 至 10 页。')
      return
    }
    if (!begin()) return
    setBusy('正在生成大纲')
    try {
      setOutline(rows(await engine(mode).outline(result.data)))
    } catch (e) {
      setError(message(e) + ' 已准备可编辑的大纲骨架。')
      setOutline(rows(skeleton(brief)))
    } finally {
      view('outline')
      end()
    }
  }
  function mutateRow(i: number, p: Partial<Outline>) {
    setOutline((o) => o.map((s, k) => (k === i ? { ...s, ...p } : s)))
  }
  function shift(i: number, by: number) {
    setOutline((o) => {
      const a = [...o]
      ;[a[i], a[i + by]] = [a[i + by], a[i]]
      return a
    })
  }
  async function generate(d: Deck, ids: string[]) {
    if (!begin()) return
    const run = crypto.randomUUID()
    try {
      const ai = engine(d.mode)
      for (const id of ids) {
        const base = current.current
        const s = base?.slides.find((p) => p.id === id)
        if (!s || base?.id !== d.id) break
        if (s.revision !== d.slides.find((p) => p.id === id)?.revision) continue
        const tag = {
          deckId: d.id,
          slideId: id,
          generationId: run,
          baseRevision: s.revision,
        }
        const apply = (patch: Partial<Slide>) => {
          const live = current.current
          if (
            live?.id === tag.deckId &&
            live.slides.find((p) => p.id === tag.slideId)?.revision ===
              tag.baseRevision
          )
            commit(updateSlide(live, id, patch))
        }
        setBusy('生成第 ' + (base.slides.indexOf(s) + 1) + ' 页')
        setProgress('')
        try {
          const body = await ai.body(d.brief, s, (n) =>
            setProgress('已接收 ' + n + ' 字符'),
          )
          apply({ ...body, status: 'ready', error: undefined })
        } catch (e) {
          apply({ status: 'failed', error: message(e) })
          // A failing host may be offline or out of credit. Leave the queue for an explicit retry.
          setError('本页生成失败，其余待生成页已暂停。')
          break
        }
      }
    } catch (e) {
      setError(message(e))
    } finally {
      end()
    }
  }
  function confirm(e: React.FormEvent) {
    e.preventDefault()
    if (lock.current) return
    try {
      const d = makeDeck(brief, outline, mode)
      open(d)
      void generate(
        d,
        d.slides.map((s) => s.id),
      )
    } catch (e) {
      setError(message(e))
    }
  }
  async function exportFile() {
    if (!deck || !begin()) return
    setBusy('正在导出')
    try {
      await (await import('./export')).downloadDeck(deck)
    } catch (e) {
      setError('导出失败。' + message(e))
    } finally {
      end()
    }
  }
  useEffect(() => {
    if (!playing) return
    const dialog = player.current
    dialog?.showModal()
    void dialog?.requestFullscreen?.().catch(() => {})
    function key(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        setActive((i) =>
          Math.min(
            (current.current?.slides.length ?? 1) - 1,
            Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)),
          ),
        )
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        play(false)
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      dialog?.close()
      if (document.fullscreenElement === dialog)
        void document.exitFullscreen().catch(() => {})
      playButton.current?.focus()
    }
  }, [playing])
  const slide = deck?.slides[active]
  return (
    <div className="app">
      <header>
        <button
          className="wordmark"
          aria-label="Folio 首页"
          disabled={!!busy}
          onClick={goHome}
        >
          <Brand />
        </button>
        <span className="header-sep" />
        <span className="studio">简报工作室</span>
        <span className="connection">
          <i />
          {host}
        </span>
      </header>
      <main>
        {error && (
          <div role="alert" className="alert">
            {error}
            <button aria-label="关闭提示" onClick={() => setError('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {screen === 'home' && (
          <div className="home">
            <div className="home-title">
              <div>
                <h1>我的简报</h1>
                <p>从项目笔记开始，制作可以继续编辑的演示文稿。</p>
              </div>
              <button
                className="primary"
                onClick={() => {
                  setBrief({ ...blank })
                  view('brief')
                }}
              >
                <Plus />
                新建简报
              </button>
            </div>
            <section className="feature">
              <div className="feature-copy">
                <span className="section-label">
                  <BookOpen size={17} />
                  免费示例
                </span>
                <h2>
                  门店自提
                  <br />
                  试点复盘
                </h2>
                <p>用两页简报体验标题编辑、数据图表和 PowerPoint 导出。</p>
                <button onClick={() => open(sampleDeck())}>
                  打开示例 <ArrowRight />
                </button>
              </div>
              <div className="feature-visual">
                <div className="paper-shadow" />
                <Canvas
                  slide={sample.slides[0]}
                  page={1}
                  total={2}
                  audience={sample.brief.audience}
                />
              </div>
            </section>
            <section className="recent">
              <h2>
                <FileStack size={21} />
                最近项目
              </h2>
              {draft ? (
                <button className="recent-card" onClick={() => open(draft)}>
                  <Layers />
                  <span>
                    <b>{draft.brief.topic}</b>
                    <small>{draft.slides.length} 页 · 本机草稿</small>
                  </span>
                  <ArrowRight />
                </button>
              ) : (
                <p className="empty">
                  打开示例或新建简报后，可以在这里继续编辑。
                </p>
              )}
            </section>
          </div>
        )}
        {screen === 'brief' && (
          <section className="form-page">
            <button className="back" onClick={goHome} disabled={!!busy}>
              <ArrowLeft />
              我的简报
            </button>
            <h1>新建简报</h1>
            <form onSubmit={plan} inert={!!busy} aria-busy={!!busy}>
              <label>
                简报主题
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={brief.topic}
                  onChange={(e) =>
                    setBrief({ ...brief, topic: e.target.value })
                  }
                  placeholder="例如：门店自提试点复盘"
                />
              </label>
              <label>
                项目笔记
                <textarea
                  rows={5}
                  maxLength={6000}
                  value={brief.source}
                  onChange={(e) =>
                    setBrief({ ...brief, source: e.target.value })
                  }
                  placeholder="贴入事实、数据和素材来源"
                />
              </label>
              <div className="field-row">
                <label>
                  受众
                  <input
                    maxLength={120}
                    value={brief.audience}
                    onChange={(e) =>
                      setBrief({ ...brief, audience: e.target.value })
                    }
                  />
                </label>
                <label>
                  汇报目的
                  <input
                    maxLength={240}
                    value={brief.goal}
                    onChange={(e) =>
                      setBrief({ ...brief, goal: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="field-row">
                <label>
                  页数
                  <input
                    type="number"
                    min={3}
                    max={10}
                    required
                    value={brief.count || ''}
                    onChange={(e) =>
                      setBrief({ ...brief, count: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  生成方式
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as typeof mode)}
                  >
                    <option value="fixture">本地演练 · 免费</option>
                    <option disabled={!anna || !model} value="anna">
                      Anna AI{model ? ' · ' + model : ' · 需连接宿主'}
                    </option>
                  </select>
                </label>
              </div>
              {mode === 'anna' && (
                <label>
                  文本模型
                  <select
                    value={model}
                    disabled={!!busy}
                    onChange={(e) => setModel(e.target.value)}
                  >
                    {models.map((m) => (
                      <option key={m.modelName} value={m.modelName}>
                        {m.displayName || m.modelName} ·{' '}
                        {m.pricing?.costMultiplier ?? '?'}×
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="actions">
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => setBrief({ ...sampleBrief })}
                >
                  填入试点素材
                </button>
                <button className="primary" disabled={!!busy}>
                  {busy || '生成大纲'}
                  <ArrowRight />
                </button>
              </div>
            </form>
          </section>
        )}
        {screen === 'outline' && (
          <section className="form-page outline">
            <button className="back" onClick={() => view('brief')}>
              <ArrowLeft />
              修改素材
            </button>
            <h1>确认大纲</h1>
            <p>
              {brief.topic} · {outline.length} 页 ·{' '}
              {mode === 'anna' ? model : '免费演练'}
            </p>
            <form onSubmit={confirm}>
              {outline.map((o, i) => (
                <article key={o.id}>
                  <div className="rowtop">
                    <b>{String(i + 1).padStart(2, '0')}</b>
                    <select
                      aria-label={'第' + (i + 1) + '页版式'}
                      value={o.layout}
                      onChange={(e) =>
                        mutateRow(i, {
                          layout: e.target.value as Slide['layout'],
                        })
                      }
                    >
                      {Object.entries(layouts).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <div className="tools">
                      <button
                        type="button"
                        aria-label="上移"
                        disabled={!i}
                        onClick={() => shift(i, -1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        type="button"
                        aria-label="下移"
                        disabled={i === outline.length - 1}
                        onClick={() => shift(i, 1)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        type="button"
                        aria-label="移除页"
                        disabled={outline.length <= 2}
                        onClick={() =>
                          setOutline(outline.filter((s) => s.id !== o.id))
                        }
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                  <label>
                    标题
                    <input
                      required
                      maxLength={120}
                      value={o.title}
                      onChange={(e) => mutateRow(i, { title: e.target.value })}
                    />
                  </label>
                  <label>
                    主张
                    <input
                      maxLength={320}
                      value={o.claim}
                      onChange={(e) => mutateRow(i, { claim: e.target.value })}
                    />
                  </label>
                </article>
              ))}
              <div className="actions">
                <button
                  type="button"
                  disabled={outline.length >= 10}
                  onClick={() =>
                    setOutline([
                      ...outline,
                      ...rows([
                        { title: '新页面', claim: '', layout: 'points' },
                      ]),
                    ])
                  }
                >
                  <CirclePlus />
                  添加一页
                </button>
                <button className="primary" disabled={outline.length < 3}>
                  确认并生成正文
                  <ArrowRight />
                </button>
              </div>
              {outline.length < 3 && <small>至少保留 3 页后可生成正文。</small>}
            </form>
          </section>
        )}
        {screen === 'edit' && deck && slide && (
          <section className="editor">
            <div className="edit-head">
              <div>
                <button className="back" disabled={!!busy} onClick={goHome}>
                  <ArrowLeft />
                  我的简报
                </button>
                <h1>{deck.brief.topic}</h1>
                <small role="status">
                  {busy ? busy + ' ' + progress : saveHint} ·{' '}
                  {deck.mode === 'anna'
                    ? 'Anna AI'
                    : deck.mode === 'sample'
                      ? '免费示例'
                      : '免费演练'}
                </small>
              </div>
              <div className="tools">
                <button
                  disabled={!!busy || !undo.current.length}
                  onClick={() => {
                    const previous = undo.current.pop()
                    if (previous) {
                      setActive(deck.slides.findIndex((s) => s.id === previous.id))
                      commit(updateSlide(deck, previous.id, previous))
                    }
                  }}
                >
                  <RotateCcw />
                  撤销
                </button>
                <button
                  ref={playButton}
                  onClick={() => {
                    showNotesToggle(false)
                    play(true)
                  }}
                >
                  <Play />
                  播放
                </button>
                <button
                  className="primary"
                  disabled={!!busy}
                  onClick={exportFile}
                >
                  <Download />
                  导出 PPTX
                </button>
              </div>
            </div>
            <div className="workbench">
              <nav className="pages" aria-label="页面列表">
                <h3>
                  页面 <small>{deck.slides.length}</small>
                </h3>
                {deck.slides.map((s, i) => (
                  <button
                    key={s.id}
                    aria-current={i === active ? 'page' : undefined}
                    onClick={() => setActive(i)}
                  >
                    <span className="thumb">
                      <Canvas
                        slide={s}
                        page={i + 1}
                        total={deck.slides.length}
                        audience={deck.brief.audience}
                      />
                    </span>
                    <span>
                      {i + 1} · {layouts[s.layout]}
                      {s.status === 'failed'
                        ? ' · 失败'
                        : s.status === 'pending'
                          ? ' · 待生成'
                          : ''}
                    </span>
                  </button>
                ))}
              </nav>
              <div className="surface">
                <Canvas
                  slide={slide}
                  page={active + 1}
                  total={deck.slides.length}
                  audience={deck.brief.audience}
                />
                <div className="canvas-meta">
                  <span>{layouts[slide.layout]}</span>
                  <span>16 ∶ 9</span>
                </div>
                {slide.status !== 'ready' && (
                  <div className="retry">
                    <p>{slide.error || '此页等待生成正文。'}</p>
                    <button
                      disabled={!!busy}
                      onClick={() => generate(deck, [slide.id])}
                    >
                      {slide.status === 'failed' ? '重试本页' : '生成本页'}
                      {deck.mode === 'anna' ? ' · 重新计费' : ''}
                    </button>
                  </div>
                )}
              </div>
              <EditSlide
                key={slide.id + '-' + slide.revision}
                slide={slide}
                onSave={(p) => {
                  try {
                    commit(updateSlide(deck, slide.id, p), slide)
                    setError('')
                  } catch {
                    setError('请填写标题，正文最多 5 条，每条最多 200 字。')
                  }
                }}
              />
            </div>
            {receipts.length > 0 && (
              <details className="usage">
                <summary>本次会话生成记录（{receipts.length} 次）</summary>
                {receipts.map((r, i) => (
                  <p key={i}>
                    {r.action} · {r.model} · {(r.ms / 1000).toFixed(1)} 秒 ·{' '}
                    {r.cu === null
                      ? '费用待核对'
                      : Number(r.cu.toFixed(4)) + ' CU'}
                  </p>
                ))}
              </details>
            )}
          </section>
        )}
      </main>
      {playing && deck && slide && (
        <dialog className="player" ref={player} onCancel={() => play(false)}>
          <div>
            <Canvas
              slide={slide}
              page={active + 1}
              total={deck.slides.length}
              audience={deck.brief.audience}
            />
          </div>
          <footer>
            <button
              aria-label="上一页"
              disabled={!active}
              onClick={() => setActive(active - 1)}
            >
              <ChevronLeft />
            </button>
            <span>
              {active + 1} / {deck.slides.length}
            </span>
            <button
              aria-label="下一页"
              disabled={active === deck.slides.length - 1}
              onClick={() => setActive(active + 1)}
            >
              <ChevronRight />
            </button>
            <button onClick={() => showNotesToggle(!showNotes)}>备注</button>
            <button onClick={() => play(false)}>
              <X />
              退出
            </button>
          </footer>
          {showNotes && <p>{slide.notes || '暂无讲者备注'}</p>}
        </dialog>
      )}
    </div>
  )
}
