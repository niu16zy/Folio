import { deckSchema, updateSlide, type Deck, type Slide } from './domain'

export type Change =
  | { type: 'move'; index: number }
  | { type: 'insert' | 'delete' | 'duplicate' }
  | { type: 'edit'; patch: Partial<Omit<Slide, 'revision' | 'id'>> }
  | { type: 'theme'; theme: Deck['theme'] }
export type Selection = { deck: Deck; id: string }
export function change({ deck, id }: Selection, action: Change): Selection {
  const slides = [...deck.slides]
  const index = slides.findIndex((s) => s.id === id)
  if (index < 0) throw Error('页面不存在')
  const slide = slides[index]
  switch (action.type) {
    case 'edit':
      return { deck: updateSlide(deck, id, action.patch), id }
    case 'theme':
      return {
        deck: { ...deck, theme: action.theme, revision: deck.revision + 1 },
        id,
      }
    case 'delete':
      if (slides.length === 1) throw Error('至少保留一页')
      slides.splice(index, 1)
      id = slides[Math.min(index, slides.length - 1)].id
      break
    case 'move':
      if (
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index >= slides.length
      )
        throw Error('目标位置无效')
      slides.splice(index, 1)
      slides.splice(action.index, 0, slide)
      break
    default:
      if (slides.length >= 10) throw Error('最多十页')
      id = crypto.randomUUID()
      const added: Slide =
        action.type === 'duplicate'
          ? { ...slide, id, revision: 0 }
          : {
              id,
              revision: 0,
              title: '新页面',
              claim: '',
              layout: 'points',
              bullets: [],
              notes: '',
              status: 'ready',
            }
      slides.splice(index + 1, 0, added)
  }
  return {
    deck: deckSchema.parse({ ...deck, slides, revision: deck.revision + 1 }),
    id,
  }
}

export type Target = { deckId: string; slideId: string; revision: number }
export function matches(deck: Deck, target: Target) {
  return (
    deck.id === target.deckId &&
    deck.slides.some(
      (s) => s.id === target.slideId && s.revision === target.revision,
    )
  )
}
export class History {
  past: Selection[] = []
  future: Selection[] = []
  perform(before: Selection, action: Change) {
    return this.accept(before, change(before, action))
  }
  accept(before: Selection, next: Selection) {
    this.past = [...this.past.slice(-39), before]
    this.future = []
    return next
  }
  travel(before: Selection, direction: 'undo' | 'redo') {
    const [from, to] =
      direction === 'undo' ? [this.past, this.future] : [this.future, this.past]
    const saved = from.pop()
    if (!saved) throw Error('没有可恢复的操作')
    to.push(before)
    const revision = before.deck.revision + 1
    return {
      id: saved.id,
      deck: {
        ...saved.deck,
        revision,
        slides: saved.deck.slides.map((s) => ({ ...s, revision })),
      },
    }
  }
  // Keep completed background pages when undoing an unrelated edit.
  receive(target: Target, patch: Partial<Slide>) {
    for (const entry of this.past) {
      if (matches(entry.deck, target))
        entry.deck = updateSlide(entry.deck, target.slideId, patch)
    }
    this.future = []
  }
}
