import { CELL, uid } from './model.ts'
import type { ArrayObj, Base } from './model.ts'
import { build, depths, lowerBoundPath } from '../../shared/rbtree.ts'
import type { Built } from '../../shared/rbtree.ts'

// std::set / std::multiset and GCC's std::unordered_set, drawn from the values put in them.

/**
 * `items` are the values in the order they went in, repeats included, so turning repeats on
 * and off, or switching between sorted and hash, loses nothing.
 */
export type SetObj = Base & {
  type: 'set'; name: string; items: string[]
  /** GCC's unordered_set instead of a sorted set */ hash?: boolean
  /** keep repeats: a multiset */ multi?: boolean
  /** the value being looked up */ q?: string
  /** the clicked value */ pick?: string
  /** the most values the hash set has held: a hash table never gives buckets back */ most?: number
  /** iterators into the sorted values; `i` equal to the size is end() */ its?: { name: string; i: number }[]
  /** draw the red-black tree GCC would keep it in, above the values */ tree?: boolean
  /** every insert and erase, in order ('+v', '-v' one copy, '*v' all), for the tree's shape */ log?: string[]
}

export const SET = { most: 64, value: 30 }
const INT = /^-?\d{1,30}$/
export const ITERATORS = ['it', 'jt', 'l', 'r']
/** Where each iterator points, kept inside the values or at end(). */
export const itersOf = (o: SetObj, size: number) => (o.hash ? [] : (o.its ?? []).map(p => ({ ...p, i: Math.max(0, Math.min(size, p.i)) })))
export const okValue = (s: string) => s.length > 0 && s.length <= SET.value && !/\s/.test(s)
/** Whole numbers compare as numbers; anything else as text, the way std::string does. */
export const numeric = (items: string[]) => items.every(v => INT.test(v))
export const order = (num: boolean) => (a: string, b: string) => {
  if (num) { const x = BigInt(a), y = BigInt(b); return x < y ? -1 : x > y ? 1 : 0 }
  return a < b ? -1 : a > b ? 1 : 0
}
const same = (num: boolean) => (a: string, b: string) => order(num)(a, b) === 0

export const newSet = (at: { x: number; y: number }): SetObj => ({ id: uid(), ...at, type: 'set', name: 's', items: ['5', '1', '8', '3', '8', '12'] })
export const setFrom = (a: ArrayObj, hash: boolean): SetObj =>
  ({ id: uid(), x: a.x, y: a.y + (a.pointers.length ? 140 : 110), type: 'set', name: `${hash ? 'hs' : 's'}_${a.name}`, items: a.cells.filter(okValue).slice(0, SET.most), ...(hash ? { hash: true } : {}) })

/** What a sorted set holds, smallest first: each value once, or every copy in a multiset. */
export function sortedOf(o: SetObj): string[] {
  const num = numeric(o.items), v = [...o.items].sort(order(num))
  return o.multi ? v : v.filter((x, i) => i === 0 || !same(num)(v[i - 1]!, x))
}

/** Where lower_bound and upper_bound land: a position in the sorted values, or its length for end(). */
export function bounds(values: string[], q: string): { lo: number; hi: number } | null {
  const num = numeric(values)
  if (!okValue(q) || (num && !INT.test(q))) return null
  const cmp = order(num), lo = values.findIndex(v => cmp(v, q) >= 0), hi = values.findIndex(v => cmp(v, q) > 0)
  return { lo: lo < 0 ? values.length : lo, hi: hi < 0 ? values.length : hi }
}

// ---- GCC's unordered_set ----

/** The bucket counts GCC moves through as a set grows, measured with GCC 14. */
export const GCC_BUCKETS = [13, 29, 59, 127, 257, 541, 1109, 2357, 5087, 10273, 20753, 42043, 85229, 172933, 351061, 712697, 1447153, 2938679]
export const bucketsFor = (n: number) => GCC_BUCKETS.find(b => b >= n) ?? GCC_BUCKETS.at(-1)!
/** std::hash of an integer is the integer itself, as an unsigned 64-bit number. */
export const bucketOf = (v: string, buckets: number) => Number(BigInt.asUintN(64, BigInt(v)) % BigInt(buckets))

/**
 * Builds the table the way GCC does: one linked list, with each bucket a run inside it. A value
 * goes to the front of its bucket's run, or to the front of the list if its bucket is empty;
 * growing the table walks the list and files every value again by the same rule.
 */
export function hashTable(o: SetObj): { buckets: number; list: string[]; chains: Map<number, string[]> } {
  let buckets = 1, list: string[] = []
  const file = (into: string[], v: string, n: number) => {
    const b = bucketOf(v, n), at = into.findIndex(x => bucketOf(x, n) === b)
    into.splice(at < 0 ? 0 : at, 0, v)
  }
  for (const v of o.items) {
    if (list.includes(v)) continue
    // An empty table has one bucket and moves to 13 with its first value.
    if (buckets === 1 || list.length + 1 > buckets) {
      buckets = bucketsFor(list.length + 1)
      const old = list
      list = []
      for (const x of old) file(list, x, buckets)
    }
    file(list, v, buckets)
  }
  // Erasing never shrinks the table.
  if (o.most && o.most > buckets && list.length) {
    buckets = bucketsFor(o.most)
    const old = list
    list = []
    for (const x of old) file(list, x, buckets)
  }
  const chains = new Map<number, string[]>()
  for (const v of list) { const b = bucketOf(v, buckets); chains.set(b, [...(chains.get(b) ?? []), v]) }
  return { buckets, list, chains }
}

/** Takes one copy of a value out. A sorted set without repeats holds it once anyway. */
export function erase(o: SetObj, v: string): SetObj {
  const num = numeric(o.items), eq = same(num)
  const items = o.multi ? o.items.filter((_, i, all) => i !== all.findLastIndex(x => eq(x, v))) : o.items.filter(x => !eq(x, v))
  const size = o.hash ? hashTable(o).list.length : 0
  return { ...o, items, pick: undefined, log: logged(o, [`${o.multi ? '-' : '*'}${v}`]), ...(o.hash ? { most: Math.max(o.most ?? 0, size) } : {}) }
}

/** The log so far, or the values in the order they went in for a set made before there was one. */
const logOf = (o: SetObj) => o.log ?? o.items.map(v => `+${v}`)
const LOG = 400
/** Adds to the log; a long one starts again from what is in the set now. */
function logged(o: SetObj, more: string[]): string[] {
  const log = [...logOf(o), ...more]
  return log.length <= LOG ? log : o.items.map(v => `+${v}`)
}

/**
 * The tree GCC would have built from the same inserts and erases. A log that no longer adds up
 * to the values (an older board, say) gives way to inserting them in the order they went in.
 */
export function treeOf(o: SetObj): Built {
  const num = numeric(o.items), less = (a: string, b: string) => order(num)(a, b) < 0
  const want = sortedOf(o), b = build(logOf(o), less, !!o.multi)
  return b.values.length === want.length && b.values.every((v, i) => v === want[i]) ? b : build(o.items.map(v => `+${v}`), less, !!o.multi)
}
/** Room for the tree: a level per depth. */
export const LEVEL = 50
export const treeHeight = (b: Built) => (b.values.length ? (Math.max(...depths(b.shape)) + 1) * LEVEL : 0)
export const lookup = (b: Built, q: string) => lowerBoundPath(b, q)

export function insert(o: SetObj, text: string): SetObj {
  const more = text.split(/[\s,]+/).filter(okValue)
  const items = [...o.items, ...more].slice(0, SET.most)
  // Text can't go in a set of numbers that is drawn as a hash table.
  if (o.hash && !numeric(items)) return o
  return items.length === o.items.length ? o : { ...o, items, log: logged(o, items.slice(o.items.length).map(v => `+${v}`)) }
}

// ---- layout ----

/** A bucket's row: a cell and a little room. Written out, because model.ts loads this file before CELL exists. */
export const ROWH = 50
/** Buckets past this many are drawn only when something is in them. */
export const ALL_BUCKETS = 13
export function setLayout(o: SetObj): { w: number; h: number; rows: number[] } {
  if (!o.hash) {
    const v = sortedOf(o), its = itersOf(o, v.length), end = o.q !== undefined || its.some(p => p.i === v.length)
    const n = Math.max(1, v.length) + (end ? 1 : 0), below = (its.length ? 1 : 0) + (o.q !== undefined ? 1 : 0)
    return { w: n * CELL, h: 22 + above(o) + CELL + (below ? 8 + below * 28 : 8), rows: [] }
  }
  const t = hashTable(o)
  const rows = t.buckets <= ALL_BUCKETS ? Array.from({ length: t.buckets }, (_, i) => i) : [...t.chains.keys()].sort((a, b) => a - b)
  const longest = Math.max(1, ...[...t.chains.values()].map(c => c.length))
  // Wide enough for its caption too.
  return { w: Math.max(210, 44 + longest * (CELL + 18)), h: 22 + Math.max(1, rows.length) * ROWH, rows }
}

/** How far the values sit below the caption: the tree's height when it is drawn. */
export const above = (o: SetObj) => (o.tree && !o.hash ? treeHeight(treeOf(o)) : 0)

export function setFacts(o: SetObj): string[] {
  const num = numeric(o.items)
  if (o.hash) {
    const t = hashTable(o), longest = Math.max(0, ...[...t.chains.values()].map(c => c.length))
    const out = [`size ${t.list.length}`, `${t.buckets} buckets`, `${t.chains.size} in use`, `longest chain ${longest}`, `load ${(t.list.length / t.buckets).toFixed(2)}`]
    if (t.list.length > 1 && t.list.length <= 12) out.push(`goes through ${t.list.join(' ')}`)
    if (o.q !== undefined && okValue(o.q) && INT.test(o.q)) {
      const b = bucketOf(o.q, t.buckets), chain = t.chains.get(b) ?? [], at = chain.indexOf(o.q)
      out.push(`${o.q} → bucket ${b}`, at >= 0 ? `found after ${at + 1} ${at ? 'compares' : 'compare'}` : `not there, ${chain.length} ${chain.length === 1 ? 'compare' : 'compares'}`)
    }
    return out
  }
  const v = sortedOf(o), dropped = o.items.length - v.length
  const out = [`size ${v.length}`]
  for (const p of itersOf(o, v.length)) out.push(p.i < v.length ? `*${p.name} = ${v[p.i]}` : `${p.name} = end()`)
  if (dropped > 0) out.push(`${dropped} ${dropped === 1 ? 'repeat' : 'repeats'} left out`)
  if (v.length) out.push(`smallest ${v[0]}`, `largest ${v.at(-1)}`)
  const at = o.q === undefined ? null : bounds(v, o.q)
  if (o.tree && v.length) {
    const b = treeOf(o), height = Math.max(...depths(b.shape)) + 1, red = [...b.shape.red].filter(c => c === '1').length
    out.push(`height ${height}`, `${red} red, ${v.length - red} black`)
    if (at) { const n = lookup(b, o.q!).seen.length; out.push(`lower_bound looks at ${n} ${n === 1 ? 'node' : 'nodes'}`) }
  }
  if (at) {
    const show = (i: number) => (i < v.length ? v[i]! : 'end()')
    out.push(`lower_bound(${o.q}) = ${show(at.lo)}`, `upper_bound(${o.q}) = ${show(at.hi)}`)
    if (o.multi && at.hi > at.lo) out.push(`count ${at.hi - at.lo}`)
    if (num && v.length) {
      const near = [at.lo - 1, at.lo].filter(i => i >= 0 && i < v.length).map(i => ({ v: v[i]!, d: BigInt(v[i]!) - BigInt(o.q!) })).map(c => ({ ...c, d: c.d < 0n ? -c.d : c.d }))
      const best = near.reduce((a, b) => (b.d < a.d ? b : a))
      out.push(`closest ${best.v}${best.d ? `, ${best.d} away` : ''}`)
    }
  }
  return out
}
