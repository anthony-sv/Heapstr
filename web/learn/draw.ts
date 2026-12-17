import { layout, R } from '../board/model.ts'
import type { GEdge, Node } from '../board/model.ts'
import type { Trace, Val, Vars } from '../../shared/lesson.ts'
import type { Hints } from '../../shared/hints.ts'

export type Graph = { first: number; n: number; edges: GEdge[]; directed: boolean }
const GRAPH_NAME = /^(g|gr|graph|adj|adjacency|tree|children|neighbou?rs|nei)$/i

/** Reads a list of neighbour lists as a graph, when it plausibly is one, or when a hint says it is. */
export function asGraph(name: string, v: Val, h?: Hints): Graph | null {
  const said = h?.as[name]
  if (v.t !== 'rows' || v.v.length < 2 || v.v.length > 40 || said === 'plain') return null
  const n = v.v.length
  const jagged = new Set(v.v.map(r => r.length)).size > 1
  if (!GRAPH_NAME.test(name) && !jagged && said !== 'graph') return null
  const all: GEdge[] = []
  for (const [a, row] of v.v.entries()) for (const cell of row) {
    const m = /^(\d+)$/.exec(cell) ?? /^\((\d+), (-?[\w.]+)\)$/.exec(cell)
    if (!m || +m[1]! >= n) return null
    all.push(m[2] === undefined ? { a, b: +m[1]! } : { a, b: +m[1]!, w: m[2] })
  }
  const has = new Set(all.map(e => `${e.a},${e.b}`))
  const directed = all.some(e => !has.has(`${e.b},${e.a}`))
  const edges = directed ? all : all.filter(e => e.a <= e.b)
  // Contest code often numbers nodes from 1 and leaves 0 unused.
  const first = v.v[0]!.length === 0 && !all.some(e => e.b === 0) && (all.length > 0 || n > 2) ? 1 : 0
  return { first, n, edges, directed }
}

export type Places = Record<string, Map<number, Node>>
type Sketch = { nodes: Node[]; edges: GEdge[]; directed: boolean }
const keysOf = (edges: GEdge[], directed: boolean) => new Set(edges.map(e => (directed || e.a < e.b ? `${e.a},${e.b}` : `${e.b},${e.a}`)))
/** The same nodes and edges, wherever they are drawn. */
function matches(g: Graph, d: Sketch) {
  if (d.directed !== g.directed || d.nodes.length !== g.n - g.first || !d.nodes.every(n => n.id >= g.first && n.id < g.n)) return false
  const a = keysOf(g.edges, g.directed), b = keysOf(d.edges, g.directed)
  return a.size === b.size && [...a].every(k => b.has(k))
}

/** Node positions from the finished graph, so nodes stay put while it is being built. A graph that is also in `drawn` keeps its places from there. */
export function placeGraphs(t: Trace, drawn: Sketch[] = []): Places {
  const out: Places = {}
  const most: Record<string, Graph> = {}, like: Record<string, Sketch> = {}
  for (const s of t.steps) for (const [k, v] of Object.entries(s.vars)) {
    const g = asGraph(k, v, t.hints)
    if (g && g.edges.length >= (most[k]?.edges.length ?? 0)) most[k] = g
    // While both directions are being filled in, a graph briefly looks directed, so any moment may be the one that matches.
    if (g && !like[k]) { const d = drawn.find(x => matches(g, x)); if (d) like[k] = d }
  }
  for (const [k, g] of Object.entries(most)) {
    const mine = like[k]
    if (mine) {
      const l = Math.min(...mine.nodes.map(n => n.x)), top = Math.min(...mine.nodes.map(n => n.y))
      out[k] = new Map(mine.nodes.map(n => [n.id, { ...n, x: n.x - l + R, y: n.y - top + R }]))
      continue
    }
    const nodes = Array.from({ length: g.n - g.first }, (_, i) => ({ id: i + g.first, x: 0, y: 0 }))
    const tree = g.edges.length === nodes.length - 1
    out[k] = new Map(layout(nodes, g.edges, tree ? 'tree' : 'spread', g.first).map(p => [p.id, p]))
  }
  return out
}

export type Pointer = { name: string; i: number }
/** Index variables pointing into a list. With `end`, one may also sit just past the last value, where half-open ranges and end() point. */
export function pointersInto(t: Trace, vars: Vars, list: string, axis: number, length: number, end = false): Pointer[] {
  return t.pointers.flatMap(([l, name, ax]) => {
    const v = vars[name]
    if (l !== list || ax !== axis || v?.t !== 'scalar' || !/^\d+$/.test(v.v) || +v.v > length || (+v.v === length && !end)) return []
    return [{ name, i: +v.v }]
  })
}

const PAIRS = [['l', 'r'], ['left', 'right'], ['lo', 'hi'], ['low', 'high'], ['L', 'R'], ['i', 'j'], ['start', 'end'], ['begin', 'end'], ['s', 'e'], ['st', 'en'], ['from', 'to']] as const
export type Window = { from: number; to: number; size: number; sum: string | null }
/** The stretch between a left and a right pointer, for two pointers and sliding windows, with its size and sum. */
export function windowOf(p: Pointer[], cells: string[] = [], also: readonly (readonly [string, string])[] = []): Window | null {
  for (const [a, b] of [...also, ...PAIRS]) {
    const x = p.find(q => q.name === a), y = p.find(q => q.name === b)
    if (!x || !y || x.i > y.i) continue
    // A right end past the last value is a half-open range: [l, r).
    const to = Math.min(y.i, cells.length - 1), size = y.i - x.i + (y.i < cells.length ? 1 : 0)
    const inside = cells.slice(x.i, to + 1)
    const sum = inside.length && inside.every(c => /^-?\d{1,18}$/.test(c)) ? String(inside.reduce((s, c) => s + BigInt(c), 0n)) : null
    return { from: x.i, to, size, sum }
  }
  return null
}

// ---- recognised structures ----

const memo = new WeakMap<Trace, Map<string, unknown>>()
function once<T>(t: Trace, key: string, make: () => T): T {
  let m = memo.get(t)
  if (!m) memo.set(t, (m = new Map()))
  if (!m.has(key)) m.set(key, make())
  return m.get(key) as T
}

const PARENT = /^(p|par|pa|parent|parents|fa|father|link|leader|boss|root|roots|uf|dsu|rep|up)$/i
/** p[i] = i for every i, counting from 0 or from 1 (with p[0] = 0 left over). */
const identity = (v: Val | undefined) => v?.t === 'list' && v.v.length > 1 && v.v.every((x, i) => x === String(i))
/**
 * A list of parents, drawn as the trees it makes: union-find. It has to have been p[i] = i at some point, as
 * union-find always starts, so that prefix sums or a permutation are never taken for one.
 */
export function asForest(t: Trace, name: string, v: Val): { first: number; parent: number[] } | null {
  const said = t.hints?.as[name]
  if (v.t !== 'list' || said === 'plain' || (!PARENT.test(name) && said !== 'forest') || v.v.length < 2 || v.v.length > 40 || !v.v.every(x => /^\d+$/.test(x))) return null
  if (said !== 'forest' && !once(t, `dsu ${name}`, () => t.steps.some(s => identity(s.vars[name])))) return null
  const parent = v.v.map(Number), n = parent.length
  if (parent.some(x => x >= n)) return null
  const first = parent[0] === 0 && n > 2 && fromOne(t, name, n) ? 1 : 0
  for (let i = first; i < n; i++) {
    let x = i, steps = 0
    while (parent[x] !== x && steps++ <= n) x = parent[x]!
    if (parent[x] !== x || x < first) return null
  }
  return { first, parent }
}
/**
 * Counting from 1 leaves place 0 to itself: nothing ever joins 0, and n is one less than the
 * size. Decided once for the whole run, so the drawing doesn't change shape midway. Without
 * that n, 0 is shown: a spare element alone is better than a real one missing.
 */
function fromOne(t: Trace, name: string, n: number): boolean {
  return once(t, `dsu from ${name}`, () => {
    const lists = t.steps.map(s => s.vars[name]).filter((x): x is Val & { t: 'list' } => x?.t === 'list' && x.v.length === n)
    if (lists.some(x => x.v[0] !== '0' || x.v.slice(1).includes('0'))) return false
    const size = t.steps.findLast(s => s.vars.n?.t === 'scalar')?.vars.n as { v: string } | undefined
    return !!size && +size.v === n - 1
  })
}
/** Where each element goes: roots side by side, children under their parent. */
export function forestPlaces(f: { first: number; parent: number[] }): { at: Map<number, { x: number; y: number }>; w: number; h: number } {
  const kids = new Map<number, number[]>(), at = new Map<number, { x: number; y: number }>()
  const ids = f.parent.map((_, i) => i).filter(i => i >= f.first)
  for (const i of ids) if (f.parent[i] !== i) kids.set(f.parent[i]!, [...(kids.get(f.parent[i]!) ?? []), i])
  let next = 0, deepest = 0
  const place = (u: number, depth: number): number => {
    deepest = Math.max(deepest, depth)
    const c = kids.get(u) ?? []
    const x = c.length ? c.map(k => place(k, depth + 1)).reduce((a, b) => a + b) / c.length : next++ * 50 + 22
    at.set(u, { x, y: depth * 58 + 22 })
    return x
  }
  for (const i of ids) if (f.parent[i] === i) place(i, 0)
  return { at, w: next * 50 - 6, h: deepest * 58 + 44 }
}

const MASK = /^(mask|msk|bitmask|bm|bits|subset|sub|submask|state|used|vis|taken|chosen)$|mask$/i
/** For a whole number named like a bitmask, how many bits to show: enough for the largest it ever holds. */
export function maskWidth(t: Trace, name: string, v: Val): number {
  const said = t.hints?.as[name]
  if (v.t !== 'scalar' || v.iter || said === 'plain' || (!MASK.test(name) && said !== 'bits') || !/^\d{1,9}$/.test(v.v) || +v.v >= 2 ** 30) return 0
  const wide = t.hints?.bits[name]
  if (wide) return Math.max(wide, (+v.v).toString(2).length)
  return once(t, `mask ${name}`, () => {
    let most = 1
    for (const s of t.steps) { const x = s.vars[name]; if (x?.t === 'scalar' && /^\d{1,8}$/.test(x.v)) most = Math.max(most, +x.v) }
    const n = t.steps.findLast(s => s.vars.n?.t === 'scalar')?.vars.n as { v: string } | undefined
    const bits = most.toString(2).length
    return Math.min(24, Math.max(bits, n && /^\d+$/.test(n.v) && +n.v <= 24 && +n.v >= bits ? +n.v : 0))
  })
}

/** Where each place of a binary heap goes in its tree: the top, then each level twice as wide. */
export function heapPlaces(n: number, gap = 46, ary = 2): { at: { x: number; y: number }[]; w: number; h: number } {
  // Level L starts at place (ary^L - 1) / (ary - 1) and has ary^L places.
  const start = (l: number) => (ary ** l - 1) / (ary - 1)
  let levels = 1
  while (start(levels) < n) levels++
  const w = ary ** (levels - 1) * gap
  const at = Array.from({ length: n }, (_, i) => {
    let level = 0
    while (start(level + 1) <= i) level++
    const k = i - start(level), span = w / ary ** level
    return { x: span * (k + 0.5), y: level * 56 + 22 }
  })
  return { at, w, h: levels * 56 }
}
