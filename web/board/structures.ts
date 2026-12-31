import { CELL, R, uid } from './model.ts'
import type { ArrayObj, Base, Obj } from './model.ts'
import type { FlowObj } from './flow.ts'
import { BOX, maskLayout } from './masks.ts'
import type { MaskObj } from './masks.ts'
import { buildTrie, trieLayout } from './tries.ts'
import type { TrieObj } from './tries.ts'
import { above, ROWH, setLayout, sortedOf, hashTable } from './sets.ts'
import type { SetObj } from './sets.ts'
import { plotHeight } from './plots.ts'
import type { PlotObj } from './plots.ts'
import { seqBox, seqLayout } from './seqs.ts'
import type { SeqObj } from './seqs.ts'

// The parts of segment trees, union-find and points that need no screen: what they hold, and where it goes.

export const OPS = ['sum', 'min', 'max', 'gcd'] as const
export type Op = (typeof OPS)[number]
/** `q` is the chosen range, counted from 0. With `source` the cells follow an array on the board. */
export type SegObj = Base & { type: 'seg'; op: Op; cells: string[]; fenwick?: boolean; q?: [number, number]; base?: 0 | 1; source?: { id: string; name: string } }
/** Elements are numbered from 1, and a root is its own parent: `parent[i - 1]` belongs to element i. */
export type DsuObj = Base & { type: 'dsu'; parent: number[]; size: number[]; /** join by direction instead of by size */ plain?: boolean; pick?: number }
/** A window onto the plane, from (x0, y0) to (x1, y1). Edges name points by their place in `pts`. */
export type PointsObj = Base & { type: 'points'; pts: XY[]; edges: XY[]; x0: number; y0: number; x1: number; y1: number; hull?: boolean; /** draw edges as endless lines */ lines?: boolean; pick?: number }
export type XY = [number, number]
export type Structure = SegObj | DsuObj | PointsObj | TrieObj | FlowObj | MaskObj | SetObj | PlotObj | SeqObj
const KINDS = ['seg', 'dsu', 'points', 'trie', 'flow', 'mask', 'set', 'plot', 'seq']
export const isStructure = (o: Obj): o is Structure => KINDS.includes(o.type)

type At = { x: number; y: number }
export const newTree = (at: At): SegObj => ({ id: uid(), ...at, type: 'seg', op: 'sum', cells: ['2', '1', '5', '3', '4', '7', '6', '2'], q: [1, 5] })
export const newDsu = (at: At): DsuObj => ({ id: uid(), ...at, type: 'dsu', parent: [1, 1, 1, 3, 5, 5, 7], size: [4, 1, 2, 1, 2, 1, 1] })
export const newPoints = (at: At): PointsObj => ({ id: uid(), ...at, type: 'points', pts: [[1, 2], [7, 1], [9, 5], [4, 7], [4, 3], [6, 4]], edges: [], x0: 0, y0: 0, x1: 10, y1: 8, hull: true })

/** Includes the names on the left, so neighbours keep clear of them. */
export function structureBox(o: Structure): { x: number; y: number; w: number; h: number } {
  if (o.type === 'seg') return { x: o.x - 50, y: o.y, w: Math.max(1, o.cells.length) * CELL + 50, h: treeOf(o).rows * ROW + CELL + 22 + (o.q ? 34 : 0) }
  if (o.type === 'dsu') { const f = forest(o); return { x: o.x - 72, y: o.y, w: f.w + 72, h: f.table + 2 * CELL + 22 } }
  if (o.type === 'trie') { const l = trieLayout(o); return { x: o.x - 10, y: o.y, w: l.w + 20, h: l.h } }
  if (o.type === 'seq') return seqBox(o)
  if (o.type === 'plot') return { x: o.x, y: o.y, w: o.w, h: plotHeight(o) }
  if (o.type === 'mask') { const l = maskLayout(o); return { x: o.x - 64, y: o.y, w: l.w + 64, h: l.h } }
  if (o.type === 'set') { const l = setLayout(o); return { x: o.x - 12 - Math.min(16, o.name.length) * 10, y: o.y, w: l.w + 12 + Math.min(16, o.name.length) * 10, h: l.h } }
  if (o.type === 'flow') {
    const xs = o.nodes.map(n => n.x), ys = o.nodes.map(n => n.y), l = Math.min(...xs) - R, t = Math.min(...ys) - R
    // The source and the sink have their names beside them.
    return { x: o.x + l - 60, y: o.y + t - 6, w: Math.max(...xs) + R - l + 104, h: Math.max(...ys) + R - t + 12 }
  }
  return { x: o.x - 26, y: o.y - 8, w: (o.x1 - o.x0) * UNIT + 38, h: (o.y1 - o.y0) * UNIT + 34 }
}

/**
 * A part of a structure an arrow can hold on to, as a box in the structure's own coordinates.
 * A key that is a number changes when an earlier part is deleted; a text key belongs to its part for good.
 */
export type Part = { key: string | number; x: number; y: number; w: number; h: number; round?: boolean }
export function partsOf(o: Structure): Part[] {
  const dot = (key: string | number, p: At, r: number): Part => ({ key, x: p.x - r, y: p.y - r, w: r * 2, h: r * 2, round: true })
  switch (o.type) {
    case 'seg': {
      const t = treeOf(o)
      return [...t.bars.filter(b => !b.leaf).map((b): Part => ({ key: `n${b.id}`, x: b.l * CELL + 3, y: b.row * ROW, w: (b.r - b.l + 1) * CELL - 5, h: 33 })),
        ...o.cells.map((_, i): Part => ({ key: `c${i}`, x: i * CELL, y: t.rows * ROW, w: CELL, h: CELL }))]
    }
    case 'dsu': return forest(o).at.map((p, i) => dot(`e${i + 1}`, p, R))
    case 'points': return o.pts.map((p, i) => dot(i, { x: (p[0] - o.x0) * UNIT, y: (o.y1 - p[1]) * UNIT }, 8))
    case 'trie': { const t = buildTrie(o.words); return trieLayout(o, t).at.map((p, i) => dot(`t${t[i]!.prefix}`, p, R)) }
    case 'flow': return o.nodes.map(n => dot(n.id, n, R))
    case 'plot': return []
    case 'seq': {
      const l = seqLayout(o)
      return [...l.nodes.map((p, i) => dot(`n${i}`, p, R)), ...l.cells.map((c, i): Part => ({ key: `i${i}`, x: c.x, y: c.y, w: CELL, h: CELL }))]
    }
    case 'set': {
      // Text keys, so an arrow stays on its value when others come and go.
      if (!o.hash) { const top = 22 + above(o); return sortedOf(o).map((v, i): Part => ({ key: `v${v}${o.multi ? `#${i}` : ''}`, x: i * CELL, y: top, w: CELL, h: CELL })) }
      const t = hashTable(o), rows = setLayout(o).rows
      return rows.flatMap((b, r) => (t.chains.get(b) ?? []).map((v, k): Part => ({ key: `v${v}`, x: 44 + k * (CELL + 18), y: 22 + r * ROWH, w: CELL, h: CELL })))
    }
    case 'mask': {
      const l = maskLayout(o), n = o.names.length
      return [...l.cells.map((c): Part => ({ key: `m${c.m}`, x: c.x, y: c.y, w: l.wide, h: BOX })), ...o.names.map((_, i): Part => ({ key: `b${i}`, x: (n - 1 - i) * CELL, y: l.bits, w: CELL, h: CELL }))]
    }
  }
}

// ---- segment tree and Fenwick tree ----

export const ROW = 40
/** Past this, a tree is too wide to learn anything from. */
export const MAX_LEAVES = 64
export const isInt = (s: string) => /^-?\d{1,30}$/.test(s)
const abs = (x: bigint) => (x < 0n ? -x : x)
const gcd = (a: bigint, b: bigint): bigint => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a }
const JOIN: Record<Op, (a: bigint, b: bigint) => bigint> = { sum: (a, b) => a + b, min: (a, b) => (a < b ? a : b), max: (a, b) => (a > b ? a : b), gcd }
const fold = (op: Op, v: (bigint | null)[]): bigint | null => {
  let out: bigint | null = op === 'gcd' ? 0n : null
  for (const x of v) { if (x === null) return null; out = out === null ? x : JOIN[op](out, x) }
  return out
}

/**
 * One node, covering cells l to r. `use` says what the query does with it:
 * takes it, subtracts it (Fenwick only), or just passes through.
 */
export type Bar = { id: number; l: number; r: number; row: number; value: string; leaf: boolean; use?: 'take' | 'minus' | 'pass' }
export type TreeShape = { bars: Bar[]; /** rows above the cells */ rows: number; result: string | null; used: number; passed: number }

export function treeOf(o: SegObj): TreeShape {
  const v = o.cells.map(c => (isInt(c) ? BigInt(c) : null)), n = v.length
  const show = (x: bigint | null) => (x === null ? '?' : String(x))
  const q = o.q && n ? [Math.max(0, Math.min(o.q[0], n - 1)), Math.max(0, Math.min(o.q[1], n - 1))] as const : null
  const bars: Bar[] = []
  let rows = 0
  let result: string | null = null
  if (!n) return { bars, rows, result, used: 0, passed: 0 }
  if (o.fenwick) {
    const low = (i: number) => i & -i
    rows = Math.floor(Math.log2(n)) + 1
    const walk = (i: number) => { const out: number[] = []; for (; i > 0; i -= low(i)) out.push(i); return out }
    const add = q ? walk(q[1] + 1) : [], sub = q ? walk(q[0]) : []
    for (let i = 1; i <= n; i++) {
      const value = fold('sum', v.slice(i - low(i), i)), a = add.includes(i), s = sub.includes(i)
      bars.push({ id: i, l: i - low(i), r: i - 1, row: rows - 1 - Math.log2(low(i)), value: show(value), leaf: false, ...(a && s ? { use: 'pass' } : a ? { use: 'take' } : s ? { use: 'minus' } : {}) })
    }
    if (q) {
      const all = fold('sum', v.slice(0, q[1] + 1)), before = q[0] ? fold('sum', v.slice(0, q[0])) : 0n
      result = all === null || before === null ? '?' : q[0] ? `${all} − ${before < 0n ? `(${before})` : before} = ${all - before}` : String(all)
    }
  } else {
    // Combines from the bottom, the way the real one does, so every value comes from its two children.
    const build = (id: number, l: number, r: number, row: number, reached: boolean): bigint | null => {
      const inside = reached && q && q[0] <= l && r <= q[1], touches = reached && q && q[0] <= r && l <= q[1]
      const bar: Bar = { id, l, r, row, value: '', leaf: l === r, ...(inside ? { use: 'take' } : touches ? { use: 'pass' } : {}) }
      bars.push(bar)
      rows = Math.max(rows, row)
      const deeper = !!touches && !inside, m = (l + r) >> 1
      const x = l === r ? fold(o.op, [v[l]!]) : fold(o.op, [build(id * 2, l, m, row + 1, deeper), build(id * 2 + 1, m + 1, r, row + 1, deeper)])
      bar.value = show(x)
      return x
    }
    build(1, 0, n - 1, 0, true)
    for (const b of bars) if (b.leaf) b.row = rows
    if (q) result = show(fold(o.op, v.slice(q[0], q[1] + 1)))
  }
  return { bars, rows, result, used: bars.filter(b => b.use === 'take' || b.use === 'minus').length, passed: bars.filter(b => b.use === 'pass').length }
}

/** A tree over an array, kept in step with it. */
export const treeFrom = (a: ArrayObj, y: number): SegObj => ({ id: uid(), x: a.x, y, type: 'seg', op: 'sum', cells: a.cells, base: a.base, source: { id: a.id, name: a.name } })
export const canTree = (a: ArrayObj) => !a.str && a.cells.length > 1 && a.cells.length <= MAX_LEAVES && a.cells.every(isInt)

/** Puts an edited object back. Editing the cells of a linked tree edits its array. */
export function replace(objs: Obj[], o: Obj): Obj[] {
  const was = o.type === 'seg' ? objs.find(q => q.id === o.id) : undefined
  const edited = o.type === 'seg' && o.source && was?.type === 'seg' && was.cells !== o.cells ? { id: o.source.id, cells: o.cells } : null
  return objs.map((q): Obj => {
    if (q.id === o.id) return o
    if (!edited || q.type !== 'array' || q.id !== edited.id) return q
    const n = edited.cells.length
    return { ...q, cells: edited.cells, marks: q.marks.filter(i => i < n), pointers: q.pointers.map(p => ({ ...p, i: Math.min(p.i, n - 1) })) }
  })
}
/** Brings linked trees up to date. When the next test replaces the array, its tree moves to the new one. */
export function syncTrees(objs: Obj[]): Obj[] {
  if (!objs.some(o => o.type === 'seg' && o.source)) return objs
  const arrays = objs.filter((o): o is ArrayObj => o.type === 'array')
  return objs.map((o): Obj => {
    if (o.type !== 'seg' || !o.source) return o
    const s = o.source, a = arrays.find(q => q.id === s.id) ?? arrays.find(q => q.live && q.name === s.name && canTree(q))
    if (!a) { const { source: _, ...own } = o; return own }
    if (a.id === s.id && a.name === s.name && a.cells === o.cells && a.base === o.base) return o
    const n = a.cells.length
    return { ...o, cells: a.cells, base: a.base, q: o.q && n ? [Math.min(o.q[0], n - 1), Math.min(o.q[1], n - 1)] : undefined, source: { id: a.id, name: a.name } }
  })
}

// ---- union-find ----

/** The walk from x up to its root, both included. */
export function pathOf(parent: number[], x: number): number[] {
  const out = [x]
  // Bounded, so a damaged file can't hang the page.
  while (out.length <= parent.length) {
    const p = parent[x - 1]
    if (!p || p === x) break
    out.push(x = p)
  }
  return out
}
export const rootOf = (parent: number[], x: number) => pathOf(parent, x).at(-1)!
/** Hangs one root under the other. Nothing is compressed here, so the trees show what joining alone does. */
export function join(o: DsuObj, a: number, b: number): DsuObj {
  let top = rootOf(o.parent, b), low = rootOf(o.parent, a)
  if (top === low) return o
  if (!o.plain && o.size[low - 1]! > o.size[top - 1]!) [top, low] = [low, top]
  return { ...o, parent: o.parent.map((p, i) => (i === low - 1 ? top : p)), size: o.size.map((s, i) => (i === top - 1 ? s + o.size[low - 1]! : s)) }
}
/** find(x) with path compression: everything on the walk now hangs straight from the root. */
export function compress(o: DsuObj, x: number): DsuObj {
  const path = pathOf(o.parent, x), root = path.at(-1)!
  if (path.length < 3) return o
  return { ...o, parent: o.parent.map((p, i) => (path.includes(i + 1) ? root : p)) }
}

const PITCH = 54, LEVEL = 66
/** Node centres with roots on top, and where the tables start. */
export function forest(o: DsuObj): { at: At[]; w: number; table: number } {
  const n = o.parent.length, kids: number[][] = Array.from({ length: n + 1 }, () => [])
  const roots: number[] = []
  o.parent.forEach((p, i) => (p === i + 1 ? roots : kids[p] ?? roots).push(i + 1))
  const at: At[] = Array.from({ length: n }, () => ({ x: R, y: R }))
  let next = 0, deep = 0
  const put = (u: number, d: number): number => {
    deep = Math.max(deep, d)
    const xs = kids[u]!.map(v => put(v, d + 1))
    const x = xs.length ? (xs[0]! + xs.at(-1)!) / 2 : next++ * PITCH
    at[u - 1] = { x: x + R, y: d * LEVEL + R + 2 }
    return x
  }
  for (const r of roots) { put(r, 0); next += 0.35 }
  return { at, w: Math.max(n * CELL, ...at.map(p => p.x + R)), table: deep * LEVEL + 2 * R + 30 }
}
export function dsuFacts(o: DsuObj): string[] {
  const roots = o.parent.flatMap((p, i) => (p === i + 1 ? [i] : []))
  const out = [`${roots.length} ${roots.length === 1 ? 'set' : 'sets'}`, `largest ${Math.max(...roots.map(i => o.size[i]!))}`]
  if (o.pick) { const p = pathOf(o.parent, o.pick); out.push(p.length > 1 ? `${p.join(' → ')}, ${p.length - 1} ${p.length === 2 ? 'step' : 'steps'}` : `${o.pick} is a root`) }
  return out
}

// ---- points ----

export const UNIT = 30
export const PLANE = { min: 4, max: 40 }
const cross = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** Corners of the convex hull, counterclockwise from the lowest of the leftmost points (Andrew's monotone chain). */
export function hullOf(pts: XY[]): XY[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((q, i, l) => !i || q[0] !== l[i - 1]![0] || q[1] !== l[i - 1]![1])
  if (p.length < 3) return p
  const half = (l: XY[]) => {
    const h: XY[] = []
    for (const q of l) { while (h.length > 1 && cross(h.at(-2)!, h.at(-1)!, q) <= 0) h.pop(); h.push(q) }
    return h.slice(0, -1)
  }
  return [...half(p), ...half([...p].reverse())]
}
/** Twice the area, which is always whole for whole coordinates. */
export const area2 = (h: XY[]) => Math.abs(h.reduce((s, a, i) => { const b = h[(i + 1) % h.length]!; return s + a[0] * b[1] - b[0] * a[1] }, 0))

/** The part of the endless line through a and b that lies in the window, or null when there is none. */
export function lineAcross(o: Pick<PointsObj, 'x0' | 'y0' | 'x1' | 'y1'>, a: XY, b: XY): [XY, XY] | null {
  const d: XY = [b[0] - a[0], b[1] - a[1]]
  if (!d[0] && !d[1]) return null
  let lo = -Infinity, hi = Infinity
  for (const [k, min, max] of [[0, o.x0, o.x1], [1, o.y0, o.y1]] as const) {
    if (!d[k]) { if (a[k] < min || a[k] > max) return null; continue }
    const s = (min - a[k]) / d[k], t = (max - a[k]) / d[k]
    lo = Math.max(lo, Math.min(s, t))
    hi = Math.min(hi, Math.max(s, t))
  }
  return lo < hi ? [[a[0] + d[0] * lo, a[1] + d[1] * lo], [a[0] + d[0] * hi, a[1] + d[1] * hi]] : null
}

/** Reads a table with two columns of small whole numbers as points. */
export function pointsFrom(rows: string[][], at: At): PointsObj | null {
  if (!rows.length || rows.length > 80 || !rows.every(r => r.length === 2 && r.every(isInt))) return null
  const pts = rows.map((r): XY => [Number(r[0]), Number(r[1])])
  const neg = pts.flat().some(v => v < 0), most = neg ? PLANE.max / 2 : PLANE.max
  if (pts.flat().some(v => Math.abs(v) > most)) return null
  const side = (k: 0 | 1) => Math.min(most, Math.max(6, ...pts.map(p => Math.abs(p[k]) + 1)))
  const x1 = side(0), y1 = side(1)
  return { id: uid(), ...at, type: 'points', pts, edges: [], x0: neg ? -x1 : 0, y0: neg ? -y1 : 0, x1, y1, hull: true }
}
export function dropPoint(o: PointsObj, i: number): PointsObj {
  const fix = (k: number) => (k > i ? k - 1 : k)
  return { ...o, pick: undefined, pts: o.pts.filter((_, k) => k !== i), edges: o.edges.filter(e => !e.includes(i)).map(([a, b]): XY => [fix(a), fix(b)]) }
}
export const toggleEdge = (o: PointsObj, a: number, b: number): PointsObj => {
  const same = (e: XY) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)
  return a === b ? o : { ...o, edges: o.edges.some(same) ? o.edges.filter(e => !same(e)) : [...o.edges, [a, b]] }
}
export function pointFacts(o: PointsObj): string[] {
  const out = [`${o.pts.length} ${o.pts.length === 1 ? 'point' : 'points'}`]
  if (o.hull) { const h = hullOf(o.pts); if (h.length > 2) out.push(`hull ${h.length} corners`, `area ${area2(h) / 2}`) }
  const p = o.pick === undefined ? undefined : o.pts[o.pick]
  if (p) out.push(`point ${o.pick! + 1} is (${p[0]}, ${p[1]})`)
  return out
}
