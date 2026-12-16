import { version } from '../package.json'
export type Report = {
  model?: string
  _meta?: { quotaConsumed?: number; textLength?: number }
  content?: { text?: string }
}
export type Receipt = {
  action: string
  model: string
  time: string
  ms: number
  cu: number | null
  ok: boolean
  inputSize: number
  outputChars: number | null
}
export function totals(rows: Receipt[]) {
  let confirmed = 0,
    unknown = 0
  for (const r of rows)
    if (r.cu === null) unknown++
    else confirmed += r.cu
  return { confirmed, unknown }
}
export class Usage {
  pending = false
  confirmed = 0
  balance: number | null = null
  constructor(
    private record: (r: Receipt) => void,
    private notify: (active: boolean) => void = () => {},
  ) {}
  async measure<T>(
    action: string,
    model: string,
    paid: boolean,
    inputSize: number,
    call: (report: (r: Report) => void) => Promise<T>,
  ) {
    if (paid) {
      if (this.pending) throw Error('已有计费请求在途，请等待完成。')
      if (this.balance !== null && this.confirmed >= this.balance)
        throw Error('连接时额度已用完，请核对余额。')
      this.pending = true
      this.notify(true)
    }
    const start = Date.now()
    let report: Report | undefined,
      ok = false
    try {
      const result = await call((r) => {
        report = r
      })
      ok = true
      return result
    } finally {
      const amount = report?._meta?.quotaConsumed
      const cu = !paid
        ? 0
        : typeof amount === 'number' && Number.isFinite(amount) && amount >= 0
          ? amount
          : null
      if (paid) {
        this.confirmed += cu ?? 0
        this.pending = false
        this.notify(false)
      }
      this.record({
        action,
        model: report?.model ?? model,
        time: new Date(start).toISOString(),
        ms: Date.now() - start,
        cu,
        ok,
        inputSize,
        outputChars:
          report?._meta?.textLength ?? report?.content?.text?.length ?? null,
      })
    }
  }
}
export type Timing = { phase: string; ms: number; time: string }
export function downloadUsage(
  rows: Receipt[],
  balance: number | null,
  timings: Timing[],
) {
  const blob = new Blob(
    [
      JSON.stringify(
        {
          version: version,
          connectionBalanceCU: balance,
          ...totals(rows),
          rows,
          timings,
        },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'Folio-usage.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
