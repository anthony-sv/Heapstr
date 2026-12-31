import { heapPlaces } from '../learn/draw.ts'
import { CELL, uid } from './model.ts'
import type { ArrayObj, Base } from './model.ts'
import { numeric, okValue, order } from './sets.ts'

// Stacks, queues, deques and heaps: what goes in and out, and where each value is drawn.

export const SEQ_KINDS = ['stack', 'queue', 'deque', 'heap'] as const
export type SeqKind = (typeof SEQ_KINDS)[number]
/**
 * `items` run from the bottom of a stack to its top, from the front of a queue to its back, and place by place in a heap.
 * `mono` keeps a stack or deque increasing or decreasing: a push first takes out what stands in its way.
 */
export type SeqObj = Base & {
  type: 'seq'; kind: SeqKind; name: string; items: string[]; mono?: 'up' | 'down'
  /** a heap with the smallest on top */ min?: boolean
  /** what the last push or pop took out, in order */ out?: string[]
  /** the places of a heap that the last push or pop went through */ path?: number[]
}
/** The most values each can hold and still be readable. */
export const mostOf = (kind: SeqKind) => (kind === 'heap' ? 31 : 40)
const LIP = 14, FOOT = 30

type At = { x: number; y: number }
export const newStack = (at: At): SeqObj => ({ id: uid(), ...at, type: 'seq', kind: 'stack', name: 'st', items: ['3', '1', '4'] })
export const newQueue = (at: At): SeqObj => ({ id: uid(), ...at, type: 'seq', kind: 'queue', name: 'q', items: ['3', '1', '4', '1'] })
export const newHeap = (at: At): SeqObj => ({ id: uid(), ...at, type: 'seq', kind: 'heap', name: 'pq', items: heapify(['3', '1', '4', '1', '5', '9'], false) })
/** A stack, queue or heap of an array's values. The first cell goes in first. */
export const seqFrom = (a: ArrayObj, kind: SeqKind): SeqObj => {
  const items = a.cells.filter(okValue).slice(0, mostOf(kind))
  return { id: uid(), x: a.x, y: a.y + 110, type: 'seq', kind, name: `${{ stack: 'st', queue: 'q', deque: 'dq', heap: 'pq' }[kind]}_${a.name}`, items: kind === 'heap' ? heapify(items, false) : items }
}

// ---- in and out ----

/** The same object with other values. The bottom of a stack stays where it stands. */
const holding = (o: SeqObj, items: string[], out: string[], path?: number[]): SeqObj =>
  ({ ...o, items, out: out.length ? out : undefined, path, ...(o.kind === 'stack' ? { y: o.y + (Math.max(1, o.items.length) - Math.max(1, items.length)) * CELL } : {}) })

/** Pushes every value in the text, in order. At the front only a plain deque takes any. */
export function push(o: SeqObj, text: string, front = false): SeqObj {
  let items = [...o.items], path: number[] | undefined
  const out: string[] = []
  for (const x of text.split(/[\s,]+/).filter(okValue)) {
    if (o.mono && o.kind !== 'heap') {
      const cmp = order(numeric([...items, x]))
      while (items.length && (o.mono === 'up' ? cmp(items.at(-1)!, x) >= 0 : cmp(items.at(-1)!, x) <= 0)) out.push(items.pop()!)
    }
    if (items.length >= mostOf(o.kind)) break
    if (o.kind === 'heap') ({ items, path } = heapPush(items, x, !!o.min))
    else if (front && o.kind === 'deque') items.unshift(x)
    else items.push(x)
  }
  return holding(o, items, out, path)
}
/** Takes out the top of a stack or heap, the front of a queue, or the end of a deque that is asked for. */
export function pop(o: SeqObj, back = false): SeqObj {
  if (!o.items.length) return o
  if (o.kind === 'heap') { const r = heapPop(o.items, !!o.min); return holding(o, r.items, [o.items[0]!], r.path) }
  const end = o.kind === 'stack' || (back && o.kind === 'deque')
  return holding(o, end ? o.items.slice(0, -1) : o.items.slice(1), [end ? o.items.at(-1)! : o.items[0]!])
}
/** Turns the order on, off or around. The values are pushed again, so the ones that break it leave. */
export function setMono(o: SeqObj, mono: 'up' | 'down' | undefined): SeqObj {
  if (!mono) return { ...o, mono: undefined, out: undefined }
  const again = push({ ...o, items: [], mono }, o.items.join(' '))
  return { ...holding({ ...o, mono }, again.items, again.out ?? []) }
}
export const setMin = (o: SeqObj, min: boolean): SeqObj => ({ ...o, min: min || undefined, items: heapify(o.items, min), out: undefined, path: undefined })
/** One value changed by hand. */
export function edit(o: SeqObj, i: number, v: string): SeqObj {
  if (!okValue(v)) return o
  const next = { ...o, items: o.items.map((x, k) => (k === i ? v : x)), out: undefined, path: undefined }
  return o.mono ? setMono(next, o.mono) : next
}
/** The same values as another kind, standing on the same line. */
export function asKind(o: SeqObj, kind: 'stack' | 'queue' | 'deque'): SeqObj {
  const next: SeqObj = { ...o, kind, out: undefined, path: undefined, ...(kind === 'queue' ? { mono: undefined } : {}) }
  return { ...next, y: o.y + seqBox(o).h - seqBox(next).h }
}
export const toArray = (o: SeqObj): ArrayObj => ({ id: o.id, x: o.x, y: o.y, type: 'array', name: o.name, str: false, cells: o.items, pointers: [], marks: [], base: 0, ...(o.rot ? { rot: o.rot } : {}), ...(o.scale ? { scale: o.scale } : {}), ...(o.lift ? { lift: o.lift } : {}), ...(o.kind === 'stack' ? { tall: 'up' as const } : {}) })

// ---- heaps, place by place as GCC's push_heap, pop_heap and make_heap leave them ----

const under = (items: string[], min: boolean) => { const cmp = order(numeric(items)); return (a: string, b: string) => (min ? cmp(a, b) > 0 : cmp(a, b) < 0) }
type Less = ReturnType<typeof under>
function rise(a: string[], hole: number, top: number, x: string, less: Less, path: number[]) {
  while (hole > top && less(a[(hole - 1) >> 1]!, x)) { a[hole] = a[(hole - 1) >> 1]!; hole = (hole - 1) >> 1; path.push(hole) }
  a[hole] = x
}
/** The hole goes all the way down first, then the value rises from there. */
function settle(a: string[], hole: number, len: number, x: string, less: Less, path: number[]) {
  const top = hole
  for (let kid = 2 * hole + 1; kid < len; kid = 2 * hole + 1) {
    if (kid + 1 < len && !less(a[kid + 1]!, a[kid]!)) kid++
    a[hole] = a[kid]!
    hole = kid
    path.push(hole)
  }
  rise(a, hole, top, x, less, path)
}
const unique = (p: number[]) => [...new Set(p)].sort((a, b) => a - b)
export function heapPush(items: string[], x: string, min: boolean) {
  const a = [...items, x], path = [items.length]
  rise(a, items.length, 0, x, under(a, min), path)
  return { items: a, path: unique(path) }
}
export function heapPop(items: string[], min: boolean) {
  const a = items.slice(0, -1), path: number[] = [0]
  if (!a.length) return { items: a, path: [] }
  settle(a, 0, a.length, items.at(-1)!, under(items, min), path)
  return { items: a, path: unique(path) }
}
export function heapify(items: string[], min: boolean): string[] {
  const a = [...items], less = under(items, min)
  for (let i = (a.length >> 1) - 1; i >= 0; i--) settle(a, i, a.length, a[i]!, less, [])
  return a
}

// ---- places ----

/** Where the parts are drawn, from the object's own corner, and the space they take. */
export function seqLayout(o: SeqObj): { cells: { x: number; y: number }[]; nodes: { x: number; y: number }[]; w: number; h: number; row: number } {
  const n = o.items.length
  if (o.kind === 'stack') { const rows = Math.max(1, n); return { cells: o.items.map((_, i) => ({ x: 0, y: LIP + (rows - 1 - i) * CELL })), nodes: [], w: CELL + 52, h: LIP + rows * CELL + FOOT, row: LIP } }
  if (o.kind !== 'heap') return { cells: o.items.map((_, i) => ({ x: i * CELL, y: 0 })), nodes: [], w: Math.max(2, n) * CELL, h: CELL + 28, row: 0 }
  const t = heapPlaces(Math.max(1, n)), row = t.h + 6, w = Math.max(t.w, n * CELL, 2 * CELL)
  return { cells: o.items.map((_, i) => ({ x: i * CELL, y: row })), nodes: n ? t.at.map(p => ({ x: p.x + (w - t.w) / 2, y: p.y })) : [], w, h: row + CELL + 22, row }
}
/** Includes the name on the left, so neighbours keep clear of it. */
export function seqBox(o: SeqObj) {
  const l = seqLayout(o), left = o.kind === 'stack' ? 8 : 14 + Math.min(16, o.name.length) * 10
  return { x: o.x - left, y: o.y, w: l.w + left, h: l.h }
}

export function seqFacts(o: SeqObj): string[] {
  const n = o.items.length, out = [`size ${n}`]
  if (n) out.push(...(o.kind === 'stack' ? [`top ${o.items[n - 1]}`] : o.kind === 'heap' ? [`top ${o.items[0]}`] : [`front ${o.items[0]}`, `back ${o.items[n - 1]}`]))
  if (o.out) out.push(`took out ${o.out.join(', ')}`)
  if (n >= mostOf(o.kind)) out.push('full')
  return out
}
