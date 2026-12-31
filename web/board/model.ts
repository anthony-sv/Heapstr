import { inferShape, parseShape, readInput } from '../../shared/shape.ts'
import type { Case, Edge, Shape } from '../../shared/shape.ts'
import type { Lang } from '../../shared/types.ts'
import type { Kind, Look } from './shapes.ts'
import { structureBox } from './structures.ts'
import type { Structure } from './structures.ts'
import { trieFrom } from './tries.ts'

export type Base = {
  id: string; x: number; y: number
  /** came from a test, so the next test replaces it */ live?: boolean
  /** can't be moved, changed or erased until unlocked */ locked?: boolean
  /** raised above (or sunk below) the usual order by Bring to front and Send to back */ lift?: number
  /** turned this many degrees, and grown by this factor, around the middle of its box */ rot?: number; scale?: number
}
export type ArrayObj = Base & { type: 'array'; name: string; cells: string[]; str: boolean; pointers: { name: string; i: number }[]; marks: number[]; /** number of the first cell; 1 unless set */ base?: 0 | 1; /** standing up, with the first cell at the top ('down') or at the bottom ('up'), like a stack */ tall?: 'down' | 'up'; /** letters being looked for in a string */ find?: string; /** what is looked for is a regular expression */ regex?: true }
export type Node = { id: number; x: number; y: number }
export type GEdge = { a: number; b: number; w?: string }
export type GraphObj = Base & { type: 'graph'; name: string; directed: boolean; nodes: Node[]; edges: GEdge[]; root?: number }
export type GridObj = Base & { type: 'grid'; name: string; rows: string[][]; nums: boolean; fields?: string[]; palette: string; marks: string[] }
type Dim = 'length' | 'rows' | 'cols' | 'nodes' | 'edges'
export type Link = { id: string; dim: Dim }
/** `links` ties a size such as n to the objects it measures, so it can't drift from them. */
export type VarsObj = Base & { type: 'vars'; vars: [string, string][]; links?: Record<string, Link[]> }
export type TextObj = Base & { type: 'text'; text: string }
/** One sweep of the partial eraser: a path and its radius, relative to the stroke. */
export type Cut = { r: number; p: number[][] }
export type StrokeObj = Base & { type: 'stroke'; points: number[][]; color: string; cuts?: Cut[]; /** highlighter: wide, and blended so what it covers stays readable */ hl?: boolean }
/** What an arrow's end is attached to, and where on it. */
export type Hold = { id: string; dx: number; dy: number; gap: number; /** a node of a graph, or a part of a structure */ node?: number | string; /** how many parts there were, to notice that one was deleted */ of?: number; /** on a figure or a part: the place as a share of its size, so it survives resizing */ share?: [number, number] }
/** Ends are relative to x and y. `bend` is how far the middle is pulled off the straight line. */
export type ArrowObj = Base & Look & { type: 'arrow'; /** what the heads look like; a filled triangle unless set */ tip?: 'open' | 'dot'; /** Markdown and math, on the line */ text?: string; a: [number, number]; b: [number, number]; bend: number; color: string; head: 'end' | 'both' | 'none'; from?: Hold; to?: Hold }
/** `sides` is for regular polygons, `points` for ones drawn corner by corner. */
export type ShapeObj = Base & Look & { type: 'shape'; /** Markdown and math, in the middle */ text?: string; kind: Kind; w: number; h: number; color: string; fill?: boolean; sides?: number; points?: [number, number][] }
export type InkObj = StrokeObj | ArrowObj | ShapeObj
/** Keeps one text per language, so switching back and forth loses nothing. */
export type CodeObj = Base & { type: 'code'; toolchain: string; lang: Lang; codes: Partial<Record<Lang, string>>; input: string; w: number; h: number; /** made from a test, so the next one takes its place */ test?: boolean }
/** A picture or an animated GIF, kept by Heapstr (see shared/preview.ts). `w` and `h` are its size on the board. */
export type ImageObj = Base & { type: 'image'; src: string; w: number; h: number }
export type Obj = Structure | CodeObj | ArrayObj | GraphObj | GridObj | VarsObj | TextObj | InkObj | ImageObj
export const isInk = (o: Obj | null | undefined): o is InkObj => o?.type === 'stroke' || o?.type === 'arrow' || o?.type === 'shape'
export type View = { x: number; y: number; z: number }
export type BoardData = { objs: Obj[]; view: View }

export const CELL = 42
export const R = 19
export const uid = () => Math.random().toString(36).slice(2, 10)
export const emptyBoard = (): BoardData => ({ objs: [], view: { x: 90, y: 110, z: 1 } })

export function box(o: Obj): { x: number; y: number; w: number; h: number } {
  switch (o.type) {
    case 'array': if (o.tall) return { x: o.x, y: o.y, w: CELL + 24 + (o.pointers.length ? 34 : 0), h: Math.max(1, o.cells.length) * CELL }
      return { x: o.x, y: o.y, w: Math.max(1, o.cells.length) * CELL, h: CELL + 24 + (o.pointers.length ? 34 : 0) }
    case 'code': case 'shape': case 'image': return { x: o.x, y: o.y, w: o.w, h: o.h }
    case 'grid': return { x: o.x, y: o.y, w: (o.rows[0]?.length ?? 1) * CELL, h: o.rows.length * CELL }
    case 'seg': case 'dsu': case 'points': case 'trie': case 'flow': case 'mask': case 'set': case 'plot': case 'seq': return structureBox(o)
    case 'vars': return { x: o.x, y: o.y, w: o.vars.length * 84, h: 36 }
    case 'text': { const l = o.text.split('\n'); return { x: o.x, y: o.y, w: Math.max(...l.map(s => s.length), 4) * 10, h: l.length * 26 } }
    case 'graph': {
      const xs = o.nodes.map(n => n.x), ys = o.nodes.map(n => n.y)
      if (!xs.length) return { x: o.x, y: o.y, w: 80, h: 40 }
      const l = Math.min(...xs) - R, t = Math.min(...ys) - R
      return { x: o.x + l, y: o.y + t, w: Math.max(...xs) + R - l, h: Math.max(...ys) + R - t }
    }
    case 'arrow': {
      // Both ends and the middle of the bend, which is close enough to the curve's own box.
      const { a, b } = o, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const xs = [a[0], b[0], (a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * o.bend], ys = [a[1], b[1], (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * o.bend]
      const l = Math.min(...xs), t = Math.min(...ys)
      return { x: o.x + l, y: o.y + t, w: Math.max(...xs) - l, h: Math.max(...ys) - t }
    }
    case 'stroke': {
      const xs = o.points.map(p => p[0]!), ys = o.points.map(p => p[1]!)
      const l = Math.min(...xs), t = Math.min(...ys)
      return { x: o.x + l, y: o.y + t, w: Math.max(...xs) - l, h: Math.max(...ys) - t }
    }
  }
}

/** How an object is turned and grown, around the middle of its box; null when it is neither. */
export type Turn = { c: [number, number]; rot: number; s: number }
export function turnOf(o: Obj, size: typeof box = box): Turn | null {
  const rot = o.rot ?? 0, s = o.scale ?? 1
  if (!rot && s === 1) return null
  const b = size(o)
  return { c: [b.x + b.w / 2, b.y + b.h / 2], rot, s }
}
/** From the object's own coordinates to the board's. */
export function fromLocal(t: Turn | null, p: [number, number]): [number, number] {
  if (!t) return p
  const a = (t.rot * Math.PI) / 180, x = (p[0] - t.c[0]) * t.s, y = (p[1] - t.c[1]) * t.s
  return [t.c[0] + x * Math.cos(a) - y * Math.sin(a), t.c[1] + x * Math.sin(a) + y * Math.cos(a)]
}
/** From the board's coordinates to the object's own, as if it weren't turned or grown. */
export function toLocal(t: Turn | null, p: [number, number]): [number, number] {
  if (!t) return p
  const a = (-t.rot * Math.PI) / 180, x = (p[0] - t.c[0]) / t.s, y = (p[1] - t.c[1]) / t.s
  return [t.c[0] + x * Math.cos(a) - y * Math.sin(a), t.c[1] + x * Math.sin(a) + y * Math.cos(a)]
}
/** For SVG: the same turn as a transform attribute. */
export const turnSvg = (t: Turn | null) => (t ? `translate(${t.c[0]} ${t.c[1]}) rotate(${t.rot}) scale(${t.s}) translate(${-t.c[0]} ${-t.c[1]})` : undefined)
/** The space it covers on the board once turned and grown. */
export function outer(o: Obj, size: typeof box = box): { x: number; y: number; w: number; h: number } {
  const b = size(o), t = turnOf(o, size)
  if (!t) return b
  const ps = ([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] as [number, number][]).map(p => fromLocal(t, p))
  const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

export function bounds(objs: Obj[], size: typeof box = box) {
  if (!objs.length) return null
  const b = objs.map(size)
  const x = Math.min(...b.map(q => q.x)), y = Math.min(...b.map(q => q.y))
  return { x, y, w: Math.max(...b.map(q => q.x + q.w)) - x, h: Math.max(...b.map(q => q.y + q.h)) - y }
}

const tier = (o: Obj) => (o.type === 'stroke' && o.hl ? 1 : isInk(o) ? 2 : 0)
/** Back to front: things, then highlights, then ink and arrows, unless something was sent to the front or back. */
export const drawOrder = (objs: Obj[]): Obj[] => objs.map((o, i) => ({ o, i })).sort((p, q) => (p.o.lift ?? 0) - (q.o.lift ?? 0) || tier(p.o) - tier(q.o) || p.i - q.i).map(p => p.o)

/** Whether any of `objs` would cover any of `others`, ink included, with a little room around each. */
export function covers(objs: Obj[], others: Obj[], room = 16): boolean {
  const theirs = others.map(box)
  return objs.map(box).some(a => theirs.some(b => a.x < b.x + b.w + room && b.x < a.x + a.w + room && a.y < b.y + b.h + room && b.y < a.y + a.h + room))
}

/** Moves a new object right, past anything it would cover. */
export function place<T extends Obj>(o: T, others: Obj[]): T {
  const gap = 40
  const taken = others.filter(q => !isInk(q)).map(box)
  let { x } = o
  for (let tries = 0; tries <= taken.length; tries++) {
    const b = box({ ...o, x } as Obj)
    const hit = taken.filter(t => b.x < t.x + t.w + gap && t.x < b.x + b.w + gap && b.y < t.y + t.h + gap && t.y < b.y + b.h + gap)
    if (!hit.length) break
    x += Math.max(...hit.map(t => t.x + t.w)) + gap - b.x
  }
  return { ...o, x: Math.round(x) }
}

/** Moves something made from another object down, past anything it would cover. */
export function placeBelow<T extends Obj>(o: T, others: Obj[]): T {
  const gap = 32
  const taken = others.filter(q => !isInk(q) && q.id !== o.id).map(box)
  let { y } = o
  for (let tries = 0; tries <= taken.length; tries++) {
    const b = box({ ...o, y } as Obj)
    const hit = taken.filter(t => b.x < t.x + t.w + gap && t.x < b.x + b.w + gap && b.y < t.y + t.h + gap && t.y < b.y + b.h + gap)
    if (!hit.length) break
    y += Math.max(...hit.map(t => t.y + t.h)) + gap - b.y
  }
  return { ...o, y: Math.round(y) }
}

// ---- partial eraser ----
// Erasing hides parts of a stroke with a mask instead of splitting it, so what's left keeps its exact shape.

export const INK = 2.5
export const MARK = 11
/** Half the width of a stroke. */
const half = (s: StrokeObj) => (s.hl ? MARK : INK)
const toSegment = (x: number, y: number, a: number[], b: number[]) => {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / len)) : 0
  return Math.hypot(x - a[0]! - t * dx, y - a[1]! - t * dy)
}
const toPath = (x: number, y: number, p: number[][]) => {
  let d = Infinity
  for (let i = 0; i < p.length; i++) d = Math.min(d, toSegment(x, y, p[i]!, p[i + 1] ?? p[i]!))
  return d
}
/** Points along a stroke, close enough together that nothing slips between them. */
function along(points: number[][], step = 2): number[][] {
  const out: number[][] = [points[0]!]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!
    const n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) / step))
    for (let k = 1; k <= n; k++) out.push([a[0]! + ((b[0]! - a[0]!) * k) / n, a[1]! + ((b[1]! - a[1]!) * k) / n])
  }
  return out
}
/** True when this spot of the stroke (in board coordinates) has been rubbed out. */
export const isErased = (s: StrokeObj, x: number, y: number) => !!s.cuts?.some(c => toPath(x - s.x, y - s.y, c.p) <= c.r)

/** Applies an eraser sweep (board coordinates) to every stroke it touches. Other objects are left alone. */
export function rub(objs: Obj[], path: number[][], r: number): Obj[] {
  const xs = path.map(p => p[0]!), ys = path.map(p => p[1]!), m = r + MARK
  const [l, t, right, bottom] = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]
  return objs.map(o => {
    if (o.type !== 'stroke' || o.locked) return o
    const b = outer(o)
    if (b.x > right || b.x + b.w < l || b.y > bottom || b.y + b.h < t) return o
    // A turned or grown stroke is rubbed in its own coordinates.
    const turn = turnOf(o), rr = r / (o.scale ?? 1)
    const p = path.map(q => { const w = toLocal(turn, [q[0]!, q[1]!]); return [Math.round((w[0] - o.x) * 10) / 10, Math.round((w[1] - o.y) * 10) / 10] })
    return along(o.points).some(q => toPath(q[0]!, q[1]!, p) < rr + half(o)) ? { ...o, cuts: [...(o.cuts ?? []), { r: Math.round(rr * 10) / 10, p }] } : o
  })
}
/** Removes strokes with nothing left to see. */
export const dropErased = (objs: Obj[]): Obj[] => objs.filter(o => o.type !== 'stroke' || !o.cuts || !across(o).every(q => o.cuts!.some(c => toPath(q[0]!, q[1]!, c.p) <= c.r - 1)))
/** Points over the whole width of a stroke, so a thin eraser through a highlight doesn't count as erasing it. */
function across(s: StrokeObj): number[][] {
  const mid = along(s.points)
  if (!s.hl) return mid
  const w = MARK - 3
  return mid.flatMap((p, i) => {
    const q = mid[i + 1] ?? p, o = mid[i - 1] ?? p, l = Math.hypot(q[0]! - o[0]!, q[1]! - o[1]!) || 1
    const nx = (-(q[1]! - o[1]!) / l) * w, ny = ((q[0]! - o[0]!) / l) * w
    return [p, [p[0]! + nx, p[1]! + ny], [p[0]! - nx, p[1]! - ny]]
  })
}

// ---- graph layout and facts ----

export type LayoutKind = 'tree' | 'circle' | 'spread'
const adjacency = (nodes: Node[], edges: GEdge[], directed = false) => {
  const adj = new Map<number, number[]>(nodes.map(n => [n.id, []]))
  for (const e of edges) { adj.get(e.a)?.push(e.b); if (!directed) adj.get(e.b)?.push(e.a) }
  return adj
}

export function layout(nodes: Node[], edges: GEdge[], kind: LayoutKind, root?: number): Node[] {
  const n = nodes.length
  if (!n) return nodes
  const pos = new Map<number, [number, number]>()
  if (kind === 'tree') {
    const adj = adjacency(nodes, edges)
    const seen = new Set<number>()
    let nextX = 0
    const place = (start: number) => {
      // Iterative so a long path can't overflow the stack.
      const order: [number, number][] = [[start, 0]]
      const kids = new Map<number, number[]>()
      seen.add(start)
      for (let i = 0; i < order.length; i++) {
        const [u, d] = order[i]!
        const k = adj.get(u)!.filter(v => !seen.has(v) && seen.add(v))
        kids.set(u, k)
        for (const v of k) order.push([v, d + 1])
      }
      const depth = new Map(order)
      const stack: [number, boolean][] = [[start, false]]
      while (stack.length) {
        const [u, done] = stack.pop()!
        const k = kids.get(u)!
        if (!k.length) pos.set(u, [nextX++ * 58, depth.get(u)! * 74])
        else if (!done) { stack.push([u, true]); for (const v of [...k].reverse()) stack.push([v, false]) }
        else pos.set(u, [(pos.get(k[0]!)![0] + pos.get(k.at(-1)!)![0]) / 2, depth.get(u)! * 74])
      }
      nextX += 0.4
    }
    if (root && adj.has(root)) place(root)
    for (const v of nodes) if (!seen.has(v.id)) place(v.id)
  } else {
    const r = Math.max(70, (n * 56) / (2 * Math.PI))
    const p = nodes.map((_, i): [number, number] => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [r + r * Math.cos(a), r + r * Math.sin(a)] })
    if (kind === 'spread') {
      const at = new Map(nodes.map((v, i) => [v.id, i]))
      const k = 92
      for (let it = 0; it < 260; it++) {
        const t = 24 * (1 - it / 260) + 0.5
        const f = p.map(() => [0, 0] as [number, number])
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = p[i]![0] - p[j]![0] || 0.1, dy = p[i]![1] - p[j]![1] || 0.1
          const d = Math.max(1, Math.hypot(dx, dy)), s = (k * k) / (d * d)
          f[i]![0] += dx * s; f[i]![1] += dy * s; f[j]![0] -= dx * s; f[j]![1] -= dy * s
        }
        for (const e of edges) {
          const i = at.get(e.a), j = at.get(e.b)
          if (i === undefined || j === undefined || i === j) continue
          const dx = p[i]![0] - p[j]![0], dy = p[i]![1] - p[j]![1], s = Math.hypot(dx, dy) / k
          f[i]![0] -= dx * s; f[i]![1] -= dy * s; f[j]![0] += dx * s; f[j]![1] += dy * s
        }
        const cx = p.reduce((s, q) => s + q[0], 0) / n, cy = p.reduce((s, q) => s + q[1], 0) / n
        for (let i = 0; i < n; i++) {
          f[i]![0] += (cx - p[i]![0]) * 0.4; f[i]![1] += (cy - p[i]![1]) * 0.4
          const d = Math.max(1, Math.hypot(...f[i]!))
          p[i]![0] += (f[i]![0] / d) * Math.min(d, t); p[i]![1] += (f[i]![1] / d) * Math.min(d, t)
        }
      }
    }
    nodes.forEach((v, i) => pos.set(v.id, p[i]!))
  }
  const l = Math.min(...[...pos.values()].map(q => q[0])), t = Math.min(...[...pos.values()].map(q => q[1]))
  return nodes.map(v => ({ id: v.id, x: pos.get(v.id)![0] - l + R, y: pos.get(v.id)![1] - t + R }))
}

export function distances(g: GraphObj, from: number): Map<number, number> {
  const adj = adjacency(g.nodes, g.edges, g.directed)
  const d = new Map([[from, 0]])
  const q = [from]
  for (const u of q) for (const v of adj.get(u) ?? []) if (!d.has(v)) { d.set(v, d.get(u)! + 1); q.push(v) }
  return d
}

export function graphFacts(g: GraphObj): string[] {
  const n = g.nodes.length, m = g.edges.length
  const und = { ...g, directed: false }
  const seen = new Set<number>()
  let parts = 0, bipartite = true
  for (const v of g.nodes) if (!seen.has(v.id)) {
    parts++
    const d = distances(und, v.id)
    d.forEach((_, k) => seen.add(k))
    for (const e of g.edges) if (d.has(e.a) && d.get(e.a)! % 2 === d.get(e.b)! % 2) bipartite = false
  }
  const out = [`${n} nodes`, `${m} edges`]
  const tree = parts === 1 && m === n - 1
  if (tree && !g.directed) {
    const far = (s: number) => [...distances(und, s)].reduce((a, b) => (b[1] > a[1] ? b : a))
    out.push('tree', `diameter ${n ? far(far(g.nodes[0]!.id)[0])[1] : 0}`)
  } else {
    if (n) out.push(parts === 1 ? 'connected' : `${parts} components`)
    if (g.directed) {
      const deg = new Map(g.nodes.map(v => [v.id, 0]))
      for (const e of g.edges) deg.set(e.b, (deg.get(e.b) ?? 0) + 1)
      const q = [...deg].filter(x => !x[1]).map(x => x[0])
      for (const u of q) for (const e of g.edges) if (e.a === u) { deg.set(e.b, deg.get(e.b)! - 1); if (!deg.get(e.b)) q.push(e.b) }
      out.push(q.length === n ? 'acyclic' : 'has a cycle')
    } else if (m) out.push(bipartite ? 'bipartite' : 'has an odd cycle')
  }
  return out
}

const ints = (cells: string[]): bigint[] | null => (cells.length && cells.every(c => /^-?\d+$/.test(c)) ? cells.map(BigInt) : null)
export function arrayFacts(a: ArrayObj): string[] {
  const v = a.str ? null : ints(a.cells)
  if (!v) return [`length ${a.cells.length}`, `${new Set(a.cells).size} distinct`]
  const set = new Set(v)
  let mex = 0n
  while (set.has(mex)) mex++
  const out = [`n ${v.length}`, `sum ${v.reduce((x, y) => x + y, 0n)}`, `min ${v.reduce((x, y) => (x < y ? x : y))}`, `max ${v.reduce((x, y) => (x > y ? x : y))}`, `mex ${mex}`]
  if (v.every(x => x >= 0n)) out.push(`xor ${v.reduce((x, y) => x ^ y, 0n)}`)
  let inv = 0
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (v[i]! > v[j]!) inv++
  out.push(`inversions ${inv}`)
  return out
}
/** Smallest first, or largest first when `down`. Numbers sort as numbers, anything else as text. */
export const sortCells = (cells: string[], down = false) => {
  const v = ints(cells)
  const up = v ? v.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map(String) : [...cells].sort()
  return down ? up.reverse() : up
}
export const prefixSums = (cells: string[]): string[] | null => {
  let s = 0n
  return ints(cells)?.map(x => String((s += x))) ?? null
}

// ---- test input <-> board ----

const MAX = { cells: 120, nodes: 80, side: 40 }

function measure(o: Obj, dim: Dim): number | null {
  if (o.type === 'array') return dim === 'length' ? o.cells.length : null
  if (o.type === 'grid') return dim === 'rows' ? o.rows.length : dim === 'cols' ? o.rows[0]?.length ?? 0 : null
  if (o.type === 'graph') return dim === 'nodes' ? o.nodes.length : dim === 'edges' ? o.edges.length : null
  return null
}

/** Updates linked sizes after an edit, and drops them once everything they measured is gone. */
export function syncSizes(objs: Obj[]): Obj[] {
  if (!objs.some(o => o.type === 'vars' && o.links)) return objs
  const at = new Map(objs.map(o => [o.id, o]))
  return objs.flatMap((o): Obj[] => {
    if (o.type !== 'vars' || !o.links) return [o]
    const vars = o.vars.flatMap(([name, v]): [string, string][] => {
      const links = o.links![name]
      if (!links) return [[name, v]]
      const link = links.find(l => at.has(l.id))
      return link ? [[name, String(measure(at.get(link.id)!, link.dim) ?? v)]] : []
    })
    return vars.length ? [{ ...o, vars }] : []
  })
}

function sizeLinks(shape: Shape, objs: Obj[]): Record<string, Link[]> {
  const out: Record<string, Link[]> = {}
  for (const it of shape.items) {
    if (it.k === 'scalars') continue
    const o = objs.find(q => 'name' in q && q.name === it.name)
    if (!o) continue
    const dims: [string | null, Dim][] = it.k === 'array' || it.k === 'str' ? [[it.len, 'length']] : it.k === 'matrix' || it.k === 'grid' ? [[it.rows, 'rows'], [it.cols, 'cols']] :
      it.k === 'rows' ? [[it.count, 'rows']] : it.k === 'graph' ? [[it.n, 'nodes'], [it.m, 'edges']] : [[it.n, 'nodes']]
    for (const [name, dim] of dims) if (name && /^[A-Za-z]\w*$/.test(name)) (out[name] ??= []).push({ id: o.id, dim })
  }
  return out
}

/** Throws with a readable reason when the case is too large to draw. */
export function caseToObjs(c: Case, at: { x: number; y: number }, live: boolean, shape?: Shape): Obj[] {
  const out: Obj[] = []
  let y = at.y
  const base = () => ({ id: uid(), x: at.x, y, ...(live ? { live } : {}) })
  const push = (o: Obj, gap = 64) => { out.push(o); const b = box(o); y = b.y + b.h + gap }
  const big = (what: string) => { throw new Error(`Too big to draw: ${what}. Try a small generated test.`) }
  const vars = Object.entries(c).flatMap(([k, v]): [string, string][] => (v.k === 'num' ? [[k, String(v.v)]] : []))
  if (vars.length) push({ ...base(), type: 'vars', vars }, 48)
  for (const [name, v] of Object.entries(c)) {
    if (v.k === 'array' || v.k === 'str') {
      if (v.v.length > MAX.cells) big(`${name} has ${v.v.length.toLocaleString('en')} elements`)
      push({ ...base(), type: 'array', name, str: v.k === 'str', cells: v.k === 'str' ? [...v.v] : v.v.map(String), pointers: [], marks: [] })
    } else if (v.k === 'matrix' || v.k === 'grid') {
      if (v.v.length > MAX.side || (v.v[0]?.length ?? 0) > MAX.side) big(`${name} is ${v.v.length}×${v.v[0]?.length ?? 0}`)
      const rows = v.k === 'grid' ? v.v.map(r => [...r]) : v.v.map(r => r.map(String))
      const palette = v.k === 'grid' ? [...new Set([...'.#', ...v.v.join('')])].slice(0, 8).join('') : ''
      push({ ...base(), type: 'grid', name, rows, nums: v.k === 'matrix', fields: v.k === 'matrix' ? v.fields : undefined, palette, marks: [] })
    } else if (v.k === 'graph') {
      if (v.n > MAX.nodes) big(`the graph has ${v.n.toLocaleString('en')} nodes`)
      const edges = v.edges.map((e): GEdge => (e[2] === undefined ? { a: e[0], b: e[1] } : { a: e[0], b: e[1], w: String(e[2]) }))
      const nodes = Array.from({ length: v.n }, (_, i) => ({ id: i + 1, x: 0, y: 0 }))
      const g: GraphObj = { ...base(), type: 'graph', name, directed: v.directed, nodes, edges }
      const isTree = edges.length === v.n - 1 && distances({ ...g, directed: false }, 1).size === v.n
      g.nodes = layout(nodes, edges, isTree ? 'tree' : 'spread', 1)
      push(g)
    }
  }
  if (shape && out[0]?.type === 'vars') out[0].links = sizeLinks(shape, out)
  return out
}

/** Collects the named objects back into a case. Anything missing is reported by writeInput. */
export function objsToCase(objs: Obj[]): Case {
  const c: Case = {}
  const int = (s: string, where: string) => { if (!/^-?\d+$/.test(s)) throw new Error(`${where} contains "${s}", which isn't an integer`); return BigInt(s) }
  // Objects from the test win over your own copies with the same name.
  for (const o of [...objs].sort((a, b) => Number(!!b.live) - Number(!!a.live))) {
    if (o.type === 'vars') { for (const [k, v] of o.vars) c[k] ??= { k: 'num', v: int(v, k) } }
    else if (o.type === 'array') c[o.name] ??= o.str ? { k: 'str', v: o.cells.join('') } : { k: 'array', v: o.cells.map(x => int(x, o.name)) }
    else if (o.type === 'grid') c[o.name] ??= o.nums ? { k: 'matrix', v: o.rows.map(r => r.map(x => int(x, o.name))), fields: o.fields } : { k: 'grid', v: o.rows.map(r => r.join('')) }
    else if (o.type === 'graph') c[o.name] ??= {
      k: 'graph', n: o.nodes.length, directed: o.directed,
      edges: o.edges.map((e): Edge => (e.w === undefined ? [e.a, e.b] : [e.a, e.b, int(e.w, 'An edge weight')])),
    }
  }
  return c
}

/** Turns pasted text into live objects where it can, or plain text where it can't. */
export function textToObjs(text: string, at: { x: number; y: number }): Obj[] {
  const plain = (): Obj[] => [{ id: uid(), ...at, type: 'text', text: text.trim() }]
  const lines = text.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (!lines.length || text.length > 20_000) return []
  // Words of different lengths, with or without their number in front. Words of one length could also be a grid.
  const words = /^\d+$/.test(lines[0]!) && Number(lines[0]) === lines.length - 1 ? lines.slice(1) : lines
  if (words.length > 1 && words.every(w => /^[a-z]+$/.test(w)) && (words !== lines || new Set(words.map(w => w.length)).size > 1)) {
    const trie = trieFrom(words, at)
    if (trie) return [trie]
  }
  const toks = lines.map(l => l.split(/[\s,]+/).filter(Boolean))
  const isInts = toks.every(l => l.every(t => /^-?\d+$/.test(t)))
  const tryShape = (shape: Shape, src: string) => { try { return caseToObjs(readInput(shape, src)[0] ?? {}, at, false, shape) } catch { return null } }
  if (isInts && lines.length === 1 && toks[0]!.length > 1) return caseToObjs({ a: { k: 'array', v: toks[0]!.map(BigInt) } }, at, false)
  if (!isInts && lines.length > 1 && lines.every(l => l.length === lines[0]!.length && !/\s/.test(l)) && lines[0]!.length <= MAX.side && lines.length <= MAX.side)
    return caseToObjs({ g: { k: 'grid', v: lines } }, at, false)
  const even = isInts && lines.length > 1 && toks.every(l => l.length === toks[0]!.length)
  const guess = even && toks[0]!.length > 2 ? null : inferShape([text], '')
  const shape = guess && parseShape(guess)
  // Plain rows are too weak a guess here; a bare edge list would often match by accident.
  if (shape && shape.items.some(i => i.k !== 'scalars') && !shape.items.some(i => i.k === 'rows')) {
    const made = tryShape(shape, text)
    if (made?.length) return made
  }
  const w = toks[0]!.length
  if (even) {
    const v = toks.map(l => l.map(Number))
    if (w === 2 && v.every(([a, b]) => a! > 0 && b! > 0 && a! <= 80 && b! <= 80 && a !== b))
      return caseToObjs({ edges: { k: 'graph', n: Math.max(...v.flat()), directed: false, edges: v.map(([a, b]): Edge => [a!, b!]) } }, at, false)
    return caseToObjs({ g: { k: 'matrix', v: toks.map(l => l.map(BigInt)) } }, at, false)
  }
  return plain()
}
