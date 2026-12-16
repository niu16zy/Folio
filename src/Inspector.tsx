import { useState } from 'react'
import { layouts, chartSchema, type Slide } from './domain'

export function chartFromForm(data: FormData) {
  const labels: string[] = [],
    values: number[] = []
  for (let i = 0; i < 8; i++) {
    const label = String(data.get('label' + i) ?? '').trim()
    const raw = String(data.get('value' + i) ?? '').trim()
    if (!label && !raw) continue
    if (
      !label ||
      !raw ||
      !Number.isFinite(Number(raw)) ||
      Number(raw) < 0 ||
      labels.includes(label)
    )
      throw Error('请填写不重复的标签和对应的非负数值。')
    labels.push(label)
    values.push(Number(raw))
  }
  if (!labels.length) return undefined
  return chartSchema.parse({
    labels,
    values,
    unit: String(data.get('unit') ?? '').trim(),
    source: String(data.get('source') ?? '').trim(),
  })
}
export function Inspector({
  slide,
  onSave,
  onDirty,
}: {
  slide: Slide
  onSave: (patch: Partial<Slide>) => void
  onDirty: (value: boolean) => void
}) {
  const [layout, setLayout] = useState(slide.layout)
  const [error, setError] = useState('')
  return (
    <form
      className="inspector"
      onChange={() => onDirty(true)}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        try {
          const chart = layout === 'chart' ? chartFromForm(data) : slide.chart
          const bullets = String(data.get('bullets'))
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean)
          onSave({
            layout,
            title: String(data.get('title')).trim(),
            claim: String(data.get('claim')),
            notes: String(data.get('notes')),
            bullets,
            chart,
            status: 'ready',
            error: undefined,
          })
        } catch {
          setError(
            '请检查标题、正文长度和图表。每个标签须唯一，并填写非负数值、单位和来源。',
          )
        }
      }}
    >
      <h3>编辑页面</h3>
      <label>
        版式
        <select
          value={layout}
          onChange={(e) => setLayout(e.target.value as Slide['layout'])}
        >
          {Object.entries(layouts).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        标题
        <input
          name="title"
          required
          defaultValue={slide.title}
          maxLength={120}
        />
      </label>
      <label>
        主张
        <textarea
          name="claim"
          defaultValue={slide.claim}
          rows={2}
          maxLength={320}
        />
      </label>
      <label>
        正文要点（每行一条，最多五条）
        <textarea
          name="bullets"
          rows={4}
          defaultValue={slide.bullets.join('\n')}
        />
      </label>
      <fieldset hidden={layout !== 'chart'} disabled={layout !== 'chart'}>
        <legend>图表数据</legend>
        {Array.from({ length: 8 }, (_, i) => (
          <div className="chart-row" key={i}>
            <input
              aria-label={'标签' + (i + 1)}
              placeholder="标签"
              name={'label' + i}
              defaultValue={slide.chart?.labels[i]}
            />
            <input
              aria-label={'数值' + (i + 1)}
              placeholder="数值"
              type="number"
              min="0"
              step="any"
              name={'value' + i}
              defaultValue={slide.chart?.values[i]}
            />
          </div>
        ))}
        <label>
          单位
          <input name="unit" defaultValue={slide.chart?.unit} maxLength={16} />
        </label>
        <label>
          来源
          <textarea name="source" defaultValue={slide.chart?.source} rows={2} />
        </label>
      </fieldset>
      <label>
        讲者备注
        <textarea
          name="notes"
          rows={3}
          maxLength={1200}
          defaultValue={slide.notes}
        />
      </label>
      {error && <small role="alert">{error}</small>}
      <button className="primary">应用编辑</button>
      <button
        type="reset"
        onClick={() => {
          setLayout(slide.layout)
          setError('')
          onDirty(false)
        }}
      >
        放弃未应用编辑
      </button>
    </form>
  )
}
