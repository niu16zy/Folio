import { Share } from './Share'
import { Copilot } from './Copilot'
import { Handoff, Screenshot } from './Intake'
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
import {
  Usage,
  totals,
  downloadUsage,
  type Timing,
  type Receipt,
} from './usage'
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
  quotaText,
  createEngine,
  type Model,
  type Anna,
} from './generation'

const sample = sampleDeck()
const blank: Brief = { topic: '', source: '', audience: '', goal: '', count: 6 }
import { Inspector } from './Inspector'
import { History, matches, type Target, type Change } from './editor'
import { useProjects } from './useProjects'
import { snapshot } from './projects'
import { warnings } from './scene'
import { sixPageSample, inputExcerpt } from './domain'
function message(e: unknown) {
  const msg = e instanceof Error ? e.message : '操作失败，请再试一次。'
  if (/quota|insufficient|余额|额度|402/i.test(msg))
    return '模型额度不足或已达限额。请核对 Anna 用量，仍可手动编辑和导出。'
  if (/429|rate.limit/i.test(msg)) return '请求频率受限，请稍后手动重试。'
  if (/404|not.found|unavailable/i.test(msg))
    return '模型暂不可用，请换用其他文本模型。'
  return msg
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
type OutlineRow = Outline & { id: string }
const rows = (outline: Outline[]): OutlineRow[] =>
  outline.map((o) => ({ ...o, id: crypto.randomUUID() }))

export default function App() {
  const [screen, view] = useState<'home' | 'brief' | 'outline' | 'edit'>('home')
  const [deck, setDeck] = useState<Deck | null>(null)
  const current = useRef<Deck | null>(null)
  const history = useRef(new History())
  const [dirty, setDirty] = useState(false)
  const dirtyId = useRef('')
  function markDirty(value: boolean) {
    dirtyId.current = value ? (current.current?.slides[active]?.id ?? '') : ''
    setDirty(value)
  }
  const [instruction, setInstruction] = useState('')
  const [proposal, setProposal] = useState<{
    target: Target
    original: Slide
    patch: Pick<Slide, 'title' | 'claim' | 'bullets' | 'notes'>
  } | null>(null)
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
  const [anna, setAnna] = useState<Anna | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [host, setHost] = useState('本地工作区')
  const [mode, setMode] = useState<'anna' | 'fixture'>('fixture')
  const modeChosen = useRef(false)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [inFlight, setInFlight] = useState(false)
  const [usage] = useState(
    () => new Usage((r) => setReceipts((all) => [...all, r]), setInFlight),
  )
  const { confirmed, unknown } = totals(receipts)
  const [timings, setTimings] = useState<Timing[]>([])
  const reviewStart = useRef(0)
  function timed(phase: string, start: number) {
    const entry = {
      phase,
      ms: Math.round(performance.now() - start),
      time: new Date().toISOString(),
    }
    setTimings((all) => [...all, entry])
  }
  const isHosted = window.parent !== window
  useEffect(() => {
    if (!isHosted) return
    let mounted = true
    setHost('正在连接 Anna')
    void (async () => {
      try {
        const { AnnaAppRuntime } = await import('@anna-ai/app-runtime')
        const a = await AnnaAppRuntime.connect()
        if (!mounted) return
        setAnna(a)
        const catalog = await a.llm.catalog({ serviceType: 'text' })
        const remaining = catalog.quota?.remainingCU
        if (
          mounted &&
          typeof remaining === 'number' &&
          Number.isFinite(remaining)
        ) {
          usage.balance = remaining
          setBalance(remaining)
        }
        const choices = eligibleModels(catalog.models)
        const found =
          choices.find((m) => m.modelName === 'qwen3.8-flash') ??
          choices.find((m) => m.isUserPreferred) ??
          choices[0]
        if (!found) throw Error('暂无可用文本模型')
        if (mounted) {
          setModels(choices)
          setModel(found.modelName)
          if (!modeChosen.current) setMode(remaining === 0 ? 'fixture' : 'anna')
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
  const projects = useProjects(isHosted, anna?.storage, anna?.files)
  function commit(next: Deck) {
    current.current = next
    setDeck(next)
    projects.save(next)
  }
  function open(d: Deck, etag?: string, fromServer = false) {
    history.current = new History()
    setProposal(null)
    setInstruction('')
    markDirty(false)
    setError('')
    setActive(0)
    current.current = d
    setDeck(d)
    projects.start({ deck: d, etag }, fromServer)
    view('edit')
  }
  async function loadProject(id: string) {
    if (!begin()) return
    setBusy('读取中')
    try {
      const { deck, etag } = await projects.retrieve(id)
      open(deck, etag, true)
    } catch (e) {
      setError(message(e))
    } finally {
      end()
    }
  }
  function goHome() {
    if (dirty) {
      setError('请先应用或放弃当前编辑。')
      return
    }
    if (!lock.current) {
      projects.leave()
      view('home')
      setError('')
    }
  }
  function act(action: Change | 'undo' | 'redo') {
    if (!deck || !slide) return
    const before = { deck, id: slide.id }
    const result =
      typeof action === 'string'
        ? history.current.travel(before, action)
        : history.current.perform(before, action)
    setActive(result.deck.slides.findIndex((s) => s.id === result.id))
    markDirty(false)
    setError('')
    commit(result.deck)
  }
  async function rewrite() {
    if (!deck || !slide || !instruction.trim() || !begin()) return
    const target = {
      deckId: deck.id,
      slideId: slide.id,
      revision: slide.revision,
    }
    setBusy('正在改写当前页')
    try {
      const patch = await engine(deck.mode).rewrite(slide, instruction)
      setProposal({ target, original: slide, patch })
    } catch (e) {
      setError(message(e))
    } finally {
      end()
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
    if (kind === 'anna' && balance === 0)
      throw Error('当前模型额度不足，请使用免费演练。')
    if (kind === 'anna' && !projects.online)
      throw Error('当前离线，请恢复连接后重试。')
    if (kind === 'anna' && (!model || !anna))
      throw Error('请在已连接的 Anna App 内继续真实生成。')
    return createEngine(
      kind === 'anna' ? anna : null,
      kind === 'anna' ? model : '本地演练',
      usage,
    )
  }
  async function plan(e: React.FormEvent) {
    e.preventDefault()
    const result = briefSchema.safeParse(brief)
    if (!result.success) {
      setError('请填写简报主题，并将页数设为 3 至 10 页。')
      return
    }
    if (mode === 'anna' && (!projects.online || balance === 0)) {
      setError('离线或额度已用尽，请改用本地演练。')
      return
    }
    if (!begin()) return
    const started = performance.now()
    setBusy('正在生成大纲')
    try {
      setOutline(rows(await engine(mode).outline(result.data)))
    } catch (e) {
      setError(message(e) + ' 已准备可编辑的大纲骨架。')
      setOutline(rows(skeleton(brief)))
    } finally {
      timed('大纲等待', started)
      reviewStart.current = performance.now()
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

    try {
      const started = performance.now()
      let completed = 0
      const ai = engine(d.mode)
      for (const id of ids) {
        const base = current.current
        const s = base?.slides.find((p) => p.id === id)
        if (base?.id !== d.id) break
        if (!s || dirtyId.current === id) continue
        if (s.revision !== d.slides.find((p) => p.id === id)?.revision) continue
        const tag = {
          deckId: d.id,
          slideId: id,

          baseRevision: s.revision,
        }
        const apply = (patch: Partial<Slide>) => {
          const live = current.current
          if (
            dirtyId.current !== id &&
            live?.id === tag.deckId &&
            live.slides.find((p) => p.id === tag.slideId)?.revision ===
              tag.baseRevision
          ) {
            history.current.receive(
              { deckId: d.id, slideId: id, revision: s.revision },
              patch,
            )
            commit(updateSlide(live, id, patch))
          }
        }
        setBusy('生成第 ' + (base.slides.indexOf(s) + 1) + ' 页')
        setProgress('')
        try {
          const body = await ai.body(d.brief, s, (n) =>
            setProgress('已接收 ' + n + ' 字符'),
          )
          apply({ ...body, status: 'ready', error: undefined })
          if (
            current.current?.slides.some(
              (p) =>
                p.id === id &&
                p.revision === s.revision + 1 &&
                p.status === 'ready',
            )
          ) {
            completed++
            if (completed === 1) timed('首张完成', started)
            if (completed === ids.length)
              timed('本批完成（' + completed + ' 页）', started)
          }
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
      const d = makeDeck({ ...brief, count: outline.length }, outline, mode)
      if (reviewStart.current) timed('人工确认大纲', reviewStart.current)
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
    const started = performance.now()
    setBusy('正在导出')
    try {
      await (await import('./export')).downloadDeck(deck)
      timed('导出 PPTX', started)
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
          {isHosted ? ' · 连接时' + quotaText(balance) : ''}
        </span>
      </header>
      <main>
        {(receipts.length > 0 || inFlight || timings.length > 0) && (
          <details className="usage">
            <summary>
              会话用量 · 已确认 {Number(confirmed.toFixed(6))} CU
              {unknown > 0 ? ' · ' + unknown + ' 笔待核对' : ''}
              {inFlight ? ' · 1 笔在途，费用未知' : ''}
            </summary>
            <p>仅统计本窗口收到的回执。金额缺失时请以 Anna 账单为准。</p>
            <button onClick={() => downloadUsage(receipts, balance, timings)}>
              下载用量记录
            </button>
            <p>
              {timings
                .slice(-6)
                .map((t) => t.phase + ' ' + (t.ms / 1000).toFixed(2) + ' 秒')
                .join(' · ')}
            </p>
            {receipts.map((r, i) => (
              <p key={i}>
                {i + 1}. {r.action} · {r.model} · {(r.ms / 1000).toFixed(1)} 秒
                · {r.ok ? '完成' : '未完成'} ·{' '}
                {r.cu === null ? '费用待核对' : r.cu + ' CU'}
              </p>
            ))}
          </details>
        )}
        <Handoff
          anna={anna}
          enabled={screen === 'home' && !busy && !dirty}
          accept={(b) => {
            setBrief({ ...blank, ...b })
            setError('')
            view('brief')
          }}
        />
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
                  if (busy) return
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
                <p>用六页简报体验标题编辑、数据图表和 PowerPoint 导出。</p>
                <button disabled={!!busy} onClick={() => open(sixPageSample())}>
                  打开示例 <ArrowRight />
                </button>
              </div>
              <div className="feature-visual">
                <div className="paper-shadow" />
                <Canvas
                  slide={sample.slides[0]}
                  page={1}
                  total={6}
                  audience={sample.brief.audience}
                />
              </div>
            </section>
            <section className="recent">
              <h2>
                <FileStack size={21} />
                最近项目
              </h2>
              {projects.problem && <p role="alert">{projects.problem}</p>}
              {projects.local.map(({ deck: d, etag }) => (
                <button
                  disabled={!!busy}
                  className="recent-card"
                  key={d.id}
                  onClick={() => open(d, etag)}
                >
                  <Layers />
                  <span>
                    <b>{d.brief.topic}</b>
                    <small>
                      {d.slides.length} 页 · 本地稿 · 修订 {d.revision}
                    </small>
                  </span>
                  <ArrowRight />
                </button>
              ))}
              {projects.remote.map((p) => (
                <button
                  disabled={!!busy}
                  className="recent-card"
                  key={p.id}
                  onClick={() => loadProject(p.id)}
                >
                  <Layers />
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {p.count} 页 · Anna 云端 · {p.updated.slice(0, 10)}
                    </small>
                  </span>
                  <ArrowRight />
                </button>
              ))}
              {!projects.local.length && !projects.remote.length && (
                <p className="empty">创建简报后，可在这里继续编辑。</p>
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
                  value={brief.source}
                  onChange={(e) =>
                    setBrief({ ...brief, source: e.target.value })
                  }
                  placeholder="贴入事实、数据和素材来源"
                />
              </label>
              {inputExcerpt(brief.source) !== brief.source && (
                <p className="notice">
                  素材过长。生成仅使用前 6000 个字符，工程保留原文。
                </p>
              )}
              <Screenshot
                usage={usage}
                anna={anna}
                model={
                  mode === 'anna'
                    ? models.find((m) => m.capabilities?.supportsVision)
                        ?.modelName
                    : undefined
                }
                online={projects.online && balance !== 0}
                append={(text) =>
                  setBrief((b) => ({
                    ...b,
                    source: [b.source, text].filter(Boolean).join('\n'),
                  }))
                }
              />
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
                    onChange={(e) => {
                      modeChosen.current = true
                      setMode(e.target.value as typeof mode)
                    }}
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
                  onClick={() => setBrief({ ...sampleBrief, count: 6 })}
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
                      {Object.entries(layouts)
                        .filter(([key]) => !['metric', 'picture'].includes(key))
                        .map(([k, v]) => (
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
                  {busy
                    ? busy + ' ' + progress
                    : projects.hint + ' · 修订 ' + deck.revision}{' '}
                  ·{' '}
                  {deck.mode === 'anna'
                    ? 'Anna AI'
                    : deck.mode === 'sample'
                      ? '免费示例'
                      : '免费演练'}
                </small>
              </div>
              <div className="tools">
                <button
                  disabled={dirty || !!busy || !history.current.past.length}
                  onClick={() => act('undo')}
                >
                  <RotateCcw />
                  撤销
                </button>
                <button
                  disabled={dirty || !!busy || !history.current.future.length}
                  onClick={() => act('redo')}
                >
                  重做
                </button>
                <button onClick={() => snapshot(deck)} disabled={dirty}>
                  工程快照
                </button>
                <button
                  disabled={dirty}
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
                  disabled={!!busy || dirty}
                  onClick={exportFile}
                >
                  <Download />
                  导出 PPTX
                </button>
              </div>
            </div>
            <div className="editor-actions">
              <label>
                主题
                <select
                  value={deck.theme}
                  disabled={dirty}
                  onChange={(e) =>
                    act({
                      type: 'theme',
                      theme: e.target.value as Deck['theme'],
                    })
                  }
                >
                  <option value="paper">暖纸</option>
                  <option value="night">深海</option>
                  <option value="berry">莓果</option>
                </select>
              </label>
              <button
                disabled={dirty || deck.slides.length >= 10}
                onClick={() => act({ type: 'insert' })}
              >
                <Plus />
                加页
              </button>
              <button
                disabled={dirty || deck.slides.length >= 10}
                onClick={() => act({ type: 'duplicate' })}
              >
                复制页
              </button>
              <button
                disabled={dirty || !active}
                onClick={() => act({ type: 'move', index: active - 1 })}
              >
                <ArrowUp />
                上移
              </button>
              <button
                disabled={dirty || active === deck.slides.length - 1}
                onClick={() => act({ type: 'move', index: active + 1 })}
              >
                <ArrowDown />
                下移
              </button>
              <button
                disabled={dirty || deck.slides.length === 1}
                onClick={() => act({ type: 'delete' })}
              >
                <Trash2 />
                删除页
              </button>
            </div>
            {dirty && (
              <p className="notice">
                当前文字或版式尚未应用。请在编辑区应用或放弃修改。
              </p>
            )}
            {!projects.online && (
              <p role="status">离线中 · 可继续编辑、播放和导出</p>
            )}
            {projects.status &&
              ['error', 'conflict', 'large'].includes(projects.status) && (
                <div className="notice">
                  {projects.hint}{' '}
                  <button
                    disabled={!!busy || dirty}
                    onClick={() =>
                      open({
                        ...deck,
                        id: crypto.randomUUID(),
                        brief: {
                          ...deck.brief,
                          topic: deck.brief.topic.slice(0, 114) + ' · 副本',
                        },
                      })
                    }
                  >
                    另存副本
                  </button>
                  {projects.status === 'conflict' ? (
                    <button
                      disabled={!!busy || dirty}
                      onClick={() => loadProject(deck.id)}
                    >
                      加载云端（替换当前稿）
                    </button>
                  ) : (
                    <button
                      disabled={!!busy || dirty}
                      onClick={() => projects.save(deck)}
                    >
                      重试同步
                    </button>
                  )}
                </div>
              )}
            {proposal && (
              <section className="notice proposal">
                <h3>改稿对比 · {proposal.original.title}</h3>
                <div className="field-row">
                  {[proposal.original, proposal.patch].map((item, i) => (
                    <div key={i}>
                      <strong>{i ? '建议稿' : '原稿'}</strong>
                      <h4>{item.title}</h4>
                      <p>{item.claim}</p>
                      {item.bullets.map((b, k) => (
                        <p key={k}>{b}</p>
                      ))}
                      <small>备注 · {item.notes}</small>
                    </div>
                  ))}
                </div>
                {(!matches(deck, proposal.target) ||
                  dirty ||
                  proposal.target.slideId !== slide.id) && (
                  <p>当前页与请求时不同，请切回原页或重新生成。</p>
                )}
                <button onClick={() => setProposal(null)}>拒绝</button>
                <button
                  className="primary"
                  disabled={
                    dirty ||
                    !matches(deck, proposal.target) ||
                    proposal.target.slideId !== slide.id
                  }
                  onClick={() => {
                    act({ type: 'edit', patch: proposal.patch })
                    setProposal(null)
                  }}
                >
                  应用建议
                </button>
              </section>
            )}
            {anna?.share && anna.files && (
              <Share
                key={deck.id}
                api={anna.share}
                files={anna.files}
                deck={deck}
                disabled={
                  dirty ||
                  !!busy ||
                  !projects.online ||
                  deck.slides.some((s) => s.status !== 'ready')
                }
              />
            )}
            {anna?.agent && deck.mode === 'anna' && (
              <Copilot
                usage={usage}
                agent={anna.agent}
                deck={deck}
                id={slide.id}
                disabled={
                  !!busy ||
                  dirty ||
                  !projects.online ||
                  balance === 0 ||
                  !!proposal
                }
                apply={(next) => {
                  if (current.current !== deck || lock.current || dirty) return
                  history.current.accept({ deck, id: slide.id }, next)
                  setActive(next.deck.slides.findIndex((s) => s.id === next.id))
                  commit(next.deck)
                }}
              />
            )}
            <div className="workbench">
              <nav className="pages" aria-label="页面列表">
                <h3>
                  页面 <small>{deck.slides.length}</small>
                </h3>
                {deck.slides.map((s, i) => (
                  <button
                    key={s.id}
                    aria-current={i === active ? 'page' : undefined}
                    disabled={dirty}
                    onKeyDown={(e) => {
                      if (
                        e.altKey &&
                        ['ArrowUp', 'ArrowDown'].includes(e.key)
                      ) {
                        e.preventDefault()
                        const index = i + (e.key === 'ArrowUp' ? -1 : 1)
                        if (index >= 0 && index < deck.slides.length) {
                          const result = history.current.perform(
                            { deck, id: s.id },
                            { type: 'move', index },
                          )
                          commit(result.deck)
                          setActive(index)
                          const button = e.currentTarget
                          requestAnimationFrame(() => button.focus())
                        }
                      }
                    }}
                    onClick={() => setActive(i)}
                  >
                    <span className="thumb">
                      <Canvas
                        slide={s}
                        page={i + 1}
                        total={deck.slides.length}
                        theme={deck.theme}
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
                {deck.slides.some(
                  (s, i) =>
                    i !== active && warnings(s, deck.brief.audience).length > 0,
                ) && (
                  <small>
                    需检查的页面 ·{' '}
                    {deck.slides
                      .flatMap((s, i) =>
                        warnings(s, deck.brief.audience).length ? [i + 1] : [],
                      )
                      .join('、')}
                  </small>
                )}
                <Canvas
                  slide={slide}
                  page={active + 1}
                  total={deck.slides.length}
                  theme={deck.theme}
                  audience={deck.brief.audience}
                />
                <div className="canvas-meta">
                  <span>{layouts[slide.layout]}</span>
                  <span>16 ∶ 9</span>
                </div>
                {warnings(slide, deck.brief.audience).map((w) => (
                  <p key={w} className="notice">
                    {w}
                  </p>
                ))}
                {slide.status !== 'ready' && (
                  <div className="retry">
                    <p>{slide.error || '此页等待生成正文。'}</p>
                    <button
                      disabled={!!busy || dirty}
                      onClick={() => generate(deck, [slide.id])}
                    >
                      {slide.status === 'failed' ? '重试本页' : '生成本页'}
                      {deck.mode === 'anna' ? ' · 重新计费' : ''}
                    </button>
                  </div>
                )}
              </div>
              <aside>
                <Inspector
                  key={slide.id + '-' + slide.revision}
                  slide={slide}
                  onDirty={markDirty}
                  onSave={(patch) => act({ type: 'edit', patch })}
                />
                <div className="inspector rewrite">
                  {deck.mode === 'anna' && (
                    <label>
                      文本模型
                      <select
                        disabled={!!busy}
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                      >
                        {models.map((m) => (
                          <option key={m.modelName} value={m.modelName}>
                            {m.displayName || m.modelName} ·{' '}
                            {m.pricing?.costMultiplier ?? '?'}×
                          </option>
                        ))}
                      </select>
                      <small>实时余额请在 Anna 用量页核对</small>
                    </label>
                  )}
                  <label>
                    当前页改写
                    <textarea
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      maxLength={500}
                      placeholder="把本页改成三条行动建议"
                    />
                  </label>
                  <button
                    disabled={
                      dirty ||
                      !!busy ||
                      !instruction.trim() ||
                      !!proposal ||
                      (deck.mode === 'anna' && (!projects.online || !model))
                    }
                    onClick={rewrite}
                  >
                    {deck.mode === 'anna'
                      ? 'AI 改写 · ' + model
                      : '演练改写 · 免费'}
                  </button>
                </div>
              </aside>
            </div>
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
              theme={deck.theme}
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
