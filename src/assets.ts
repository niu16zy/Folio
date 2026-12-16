import { z } from 'zod'
import { deckSchema, type Deck } from './domain'
export type Files = {
  upload_init(req: {
    path: string
    content_type: string
    size: number
  }): Promise<{ put_url: string; headers: Record<string, string> }>
  upload_finalize(req: {
    path: string
    size_bytes: number
  }): Promise<{ path: string; size_bytes: number; etag: string }>
  download_url(req: {
    path: string
  }): Promise<{ get_url: string; etag: string; size_bytes: number }>
}
export async function upload(files: Files, path: string, body: Blob) {
  const init = await files.upload_init({
    path,
    size: body.size,
    content_type: body.type,
  })
  const put = await fetch(init.put_url, {
    method: 'PUT',
    headers: init.headers,
    body,
    credentials: 'omit',
  })
  if (!put.ok) throw Error('上传失败')
  const result = await files.upload_finalize({ path, size_bytes: body.size })
  if (result.path !== path || result.size_bytes !== body.size || !result.etag)
    throw Error('文件校验失败')
  return result
}
const asset = z.object({
  path: z.string().regex(/^folio\/pictures\/[a-f0-9-]+\.jpg$/),
  etag: z.string().min(1),
  size_bytes: z.number().int().positive().max(195000),
  width: z.number(),
  height: z.number(),
})
const record = z.object({
  deck: deckSchema,
  pictures: z.array(asset.nullable()).max(10),
})
type Asset = z.infer<typeof asset>
export type Stored = Deck | z.infer<typeof record>
const caches = new WeakMap<Files, Map<string, Asset>>()
function remember(files: Files, data: string, a: Asset) {
  const cache = caches.get(files) ?? new Map<string, Asset>()
  if (cache.size >= 40) cache.delete(cache.keys().next().value!)
  cache.set(data, a)
  caches.set(files, cache)
}
export async function pack(deck: Deck, files?: Files): Promise<Stored> {
  if (!files || !deck.slides.some((s) => s.picture)) return deck
  const pictures: (Asset | null)[] = []
  for (const { picture } of deck.slides) {
    if (!picture) {
      pictures.push(null)
      continue
    }
    const { data, width, height } = picture
    let a = caches.get(files)?.get(data)
    if (!a) {
      const bytes = Uint8Array.from(atob(data.split(',')[1]), (c) =>
        c.charCodeAt(0),
      )
      const result = await upload(
        files,
        'folio/pictures/' + crypto.randomUUID() + '.jpg',
        new Blob([bytes], { type: 'image/jpeg' }),
      )
      a = asset.parse({ ...result, width, height })
      remember(files, data, a)
    }
    pictures.push(a)
  }
  return {
    deck: {
      ...deck,
      slides: deck.slides.map((s) => ({ ...s, picture: undefined })),
    },
    pictures,
  }
}
export async function unpack(raw: unknown, files?: Files) {
  if (!raw || typeof raw !== 'object' || !('pictures' in raw))
    return deckSchema.parse(raw)
  const { deck, pictures } = record.parse(raw)
  if (!files || pictures.length !== deck.slides.length)
    throw Error('无法读取配图')
  for (const [i, a] of pictures.entries()) {
    if (!a) continue
    const signed = await files.download_url({ path: a.path })
    if (signed.etag !== a.etag || signed.size_bytes !== a.size_bytes)
      throw Error('配图版本不符')
    const res = await fetch(signed.get_url, { credentials: 'omit' })
    if (!res.ok) throw Error('配图下载失败')
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length !== a.size_bytes) throw Error('配图不完整')
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    const data = 'data:image/jpeg;base64,' + btoa(binary)
    deck.slides[i].picture = { width: a.width, height: a.height, data }
    remember(files, data, a)
  }
  return deckSchema.parse(deck)
}
