import { box, CELL, fromLocal, R, toLocal, turnOf } from './model.ts'
import type { ArrayObj, ArrowObj, Hold, Obj, ShapeObj } from './model.ts'
import { contains, edgeNear } from './shapes.ts'
import { isStructure, partsOf } from './structures.ts'

export type P = [number, number]
type Size = (o: Obj) => { x: number; y: number; w: number; h: number }
const round = (p: P): P => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]
const add = (p: P, x: number, y: number): P => [p[0] + x, p[1] + y]
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Where an arrow holds cell `i`: above or below it, or left or right of it in an array that stands up. */
function cellEdge(o: ArrayObj, i: number, near: boolean): P {
  const n = o.cells.length, k = Math.max(0, Math.min(n - 1, i))
  return o.tall ? [near ? -2 : CELL + 22, ((o.tall === 'up' ? n - 1 - k : k) + 0.5) * CELL] : [(k + 0.5) * CELL, near ? -2 : CELL + 19]
}

/**
 * Where an arrow's end goes when it is let go at `p`. On a node, a cell or anything else it
 * takes hold, and follows from then on. `gap` keeps the tip from covering what it points at.
 */
export function snap(p: P, objs: Obj[], size: Size = box): { at: P; hold?: Hold } {
  // Each thing is asked in its own coordinates, as if it weren't turned or grown; the place found is turned back.
  const turned = (o: Obj, found: { at: P; hold?: Hold }) => { const t = turnOf(o, size); return t ? { ...found, at: round(fromLocal(t, found.at)) } : found }
  for (const o of [...objs].reverse()) {
    if (o.type === 'arrow' || o.type === 'code') continue
    const t = turnOf(o, size)
    if (!t) continue
    const one = snapPlain(toLocal(t, p), [o], size)
    if (one.hold) return turned(o, one)
  }
  return snapPlain(p, objs.filter(o => !turnOf(o, size)), size)
}
function snapPlain(p: P, objs: Obj[], size: Size): { at: P; hold?: Hold } {
  const edge = (o: ShapeObj) => {
    const { at } = edgeNear(o, p[0], p[1])
    return { at: round(at), hold: { id: o.id, dx: at[0] - o.x, dy: at[1] - o.y, gap: 4, share: [(at[0] - o.x) / (o.w || 1), (at[1] - o.y) / (o.h || 1)] as P } }
  }
  const figures = objs.filter((o): o is ShapeObj => o.type === 'shape').reverse()
  const close = figures.find(o => edgeNear(o, p[0], p[1]).far < 13)
  if (close) return edge(close)
  for (const o of [...objs].reverse()) {
    if (o.type === 'stroke' || o.type === 'arrow' || o.type === 'shape') continue
    const hold = (at: P, gap: number, node?: number) => ({ at: round(at), hold: { id: o.id, dx: at[0] - o.x, dy: at[1] - o.y, gap, ...(node === undefined ? {} : { node }) } })
    if (o.type === 'graph') {
      const n = o.nodes.find(q => dist([q.x + o.x, q.y + o.y], p) < R + 9)
      if (n) return hold([n.x + o.x, n.y + o.y], R + 4, n.id)
      continue
    }
    if (isStructure(o)) {
      const parts = partsOf(o), x = p[0] - o.x, y = p[1] - o.y
      const t = parts.find(q => (q.round ? dist([q.x + q.w / 2, q.y + q.h / 2], [x, y]) < q.w / 2 + 9 : x >= q.x && x <= q.x + q.w && y >= q.y - 3 && y <= q.y + q.h + 3))
      if (t) {
        // Round parts are held by the middle, boxes by the nearer of their top and bottom edges.
        const share: P = [0.5, t.round ? 0.5 : y < t.y + t.h / 2 ? 0 : 1], at: P = [o.x + t.x + t.w * share[0], o.y + t.y + t.h * share[1]]
        return { at: round(at), hold: { id: o.id, dx: at[0] - o.x, dy: at[1] - o.y, gap: t.round ? t.w / 2 + 4 : 3, node: t.key, share, ...(typeof t.key === 'number' ? { of: parts.length } : {}) } }
      }
    }
    const b = size(o)
    if (o.type === 'array' && o.tall) {
      if (!o.cells.length || p[0] < b.x - 16 || p[0] > b.x + b.w + 4 || p[1] < b.y || p[1] > b.y + b.h) continue
      const n = o.cells.length, row = Math.min(n - 1, Math.floor((p[1] - b.y) / CELL)), i = o.tall === 'up' ? n - 1 - row : row, near = p[0] < b.x + CELL / 2
      const [dx, dy] = cellEdge(o, i, near)
      return { at: round([o.x + dx, o.y + dy]), hold: { id: o.id, dx, dy, gap: 3, node: i, share: [near ? 0 : 1, 0.5] } }
    }
    if (o.type === 'array') {
      if (!o.cells.length || p[0] < b.x || p[0] > b.x + b.w || p[1] < b.y - 16 || p[1] > b.y + b.h + 4) continue
      const i = Math.min(o.cells.length - 1, Math.floor((p[0] - b.x) / CELL))
      return hold([b.x + (i + 0.5) * CELL, p[1] < b.y + CELL / 2 ? b.y - 2 : b.y + CELL + 19], 3)
    }
    if (p[0] < b.x - 4 || p[0] > b.x + b.w + 4 || p[1] < b.y - 4 || p[1] > b.y + b.h + 4) continue
    if (o.type === 'grid') {
      const cell = (v: number, n: number) => (Math.min(n - 1, Math.max(0, Math.floor(v / CELL))) + 0.5) * CELL
      return hold([b.x + cell(p[0] - b.x, o.rows[0]?.length ?? 1), b.y + cell(p[1] - b.y, o.rows.length)], 15)
    }
    return hold(p, 3)
  }
  // Inside a figure, with nothing in it to point at: the figure itself is meant.
  const around = figures.find(o => contains(o, p[0], p[1]))
  return around ? edge(around) : { at: round(p) }
}

/** Arrows along one side of the same array arc over its cells instead of running through them. */
export function naturalBend(a: P, b: P, from: Hold | undefined, to: Hold | undefined, objs: Obj[]): number {
  const held = from && from.id === to?.id ? objs.find(o => o.id === from.id) : undefined
  if (held?.type === 'array' && held.tall) {
    if (Math.abs(a[0] - b[0]) > 1 || a[1] === b[1]) return 0
    const left = from!.share?.[0] === 0, down = b[1] > a[1]
    return Math.min(80, 16 + Math.abs(b[1] - a[1]) * 0.22) * (left === down ? 1 : -1)
  }
  if (!from || !to || from.id !== to.id || Math.abs(from.dy - to.dy) > 1 || a[0] === b[0]) return 0
  if (objs.find(o => o.id === from.id)?.type !== 'array') return 0
  const up = from.dy < CELL / 2, right = b[0] > a[0]
  return Math.min(80, 16 + Math.abs(b[0] - a[0]) * 0.22) * (up === right ? -1 : 1)
}

/** Moves the ends that hold on to something, and lets go of what has been deleted. */
export function follow(objs: Obj[]): Obj[] {
  if (!objs.some(o => o.type === 'arrow' && (o.from || o.to))) return objs
  const by = new Map(objs.map(o => [o.id, o]))
  const end = (o: ArrowObj, p: P, h: Hold | undefined): [P, Hold | undefined] => {
    const t = h && by.get(h.id)
    if (!h || !t) return [p, undefined]
    const turn = turnOf(t)
    if (!turn) return plainEnd(o, p, h, t)
    // Worked out as if it weren't turned, then turned with it.
    const local = toLocal(turn, [p[0] + o.x, p[1] + o.y])
    const [q, kept] = plainEnd(o, [local[0] - o.x, local[1] - o.y], h, t)
    const w = fromLocal(turn, [q[0] + o.x, q[1] + o.y])
    return [round([w[0] - o.x, w[1] - o.y]), kept]
  }
  const plainEnd = (o: ArrowObj, p: P, h: Hold, t: Obj): [P, Hold | undefined] => {
    if (h.share && t.type === 'shape') return [round([t.x + h.share[0] * t.w - o.x, t.y + h.share[1] * t.h - o.y]), h]
    // An array that was stood up, laid down or grew: the arrow stays with its cell.
    if (t.type === 'array' && t.cells.length && (t.tall || h.node !== undefined)) {
      const i = typeof h.node === 'number' ? h.node : Math.floor(h.dx / CELL), near = h.share ? h.share[0] === 0 : h.dy < CELL / 2, [dx, dy] = cellEdge(t, i, near)
      return [round([t.x + dx - o.x, t.y + dy - o.y]), typeof h.node === 'number' && h.share && h.dx === dx && h.dy === dy ? h : { ...h, dx, dy, node: i, share: [near ? 0 : 1, 0.5] }]
    }
    if (h.node === undefined) return [round([t.x + h.dx - o.x, t.y + h.dy - o.y]), h]
    if (isStructure(t)) {
      const parts = partsOf(t), s = h.share ?? [0.5, 0.5]
      const at = (q: (typeof parts)[number]): P => [t.x + q.x + q.w * s[0] - o.x, t.y + q.y + q.h * s[1] - o.y]
      // After a deletion the numbers have shifted, so whatever is still in the same place is meant.
      const shrunk = h.of !== undefined && parts.length < h.of
      const q = shrunk ? parts.find(q => dist(at(q), p) < 0.2) : parts.find(q => q.key === h.node)
      if (!q) return [p, undefined]
      return [round(at(q)), h.of === undefined || (h.of === parts.length && q.key === h.node) ? h : { ...h, node: q.key, of: parts.length }]
    }
    if (t.type !== 'graph') return [p, undefined]
    const at = (n: { x: number; y: number }): P => [t.x + n.x - o.x, t.y + n.y - o.y]
    // Deleting a node renumbers the ones after it, so trust the place over the number.
    const n = t.nodes.find(q => dist(at(q), p) < 0.2) ?? t.nodes.find(q => q.id === h.node)
    return n ? [round(at(n)), n.id === h.node ? h : { ...h, node: n.id }] : [p, undefined]
  }
  return objs.map(o => {
    if (o.type !== 'arrow' || (!o.from && !o.to)) return o
    const [a, from] = end(o, o.a, o.from), [b, to] = end(o, o.b, o.to)
    return from === o.from && to === o.to && dist(a, o.a) < 0.01 && dist(b, o.b) < 0.01 ? o : { ...o, a, b, from, to }
  })
}

const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** The drawn curve in the arrow's own coordinates, with room left at ends that hold something. */
export function curveOf(o: ArrowObj): { line: string; heads: string[]; start: P; mid: P; end: P; at: (t: number) => P } {
  const { a, b } = o, len = dist(a, b) || 1
  const n: P = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], m = lerp(a, b, 0.5)
  const c = add(m, n[0] * o.bend * 2, n[1] * o.bend * 2)
  const at = (t: number) => lerp(lerp(a, c, t), lerp(c, b, t), t)
  const cut = (from: P, gap: number, back: boolean) => {
    const goal = Math.min(gap, len * 0.35)
    for (let i = 0; i <= 100; i++) { const t = back ? 1 - i / 200 : i / 200; if (dist(at(t), from) >= goal) return t }
    return back ? 1 : 0
  }
  const t0 = cut(a, o.from?.gap ?? 0, false), t1 = cut(b, o.to?.gap ?? 0, true)
  const HEAD = o.thick ? 20 : 13
  const head = (t: number, back: boolean): [string, number] => {
    // Aim along the last stretch, so the head sits right on tight curves too.
    let s = t
    while (dist(at(s), at(t)) < HEAD && (back ? s < 1 : s > 0)) s += back ? 0.01 : -0.01
    const tip = at(t), tail = at(s), l = dist(tip, tail) || 1, u: P = [(tip[0] - tail[0]) / l, (tip[1] - tail[1]) / l]
    const k = add(tip, -u[0] * HEAD, -u[1] * HEAD), w = HEAD * 0.52
    const f = (p: P) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`
    if (o.tip === 'dot') {
      const r = HEAD * 0.42, c = add(tip, -u[0] * r, -u[1] * r)
      return [`M${f([c[0] - r, c[1]])}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, t + (s - t) * 0.4]
    }
    if (o.tip === 'open') return [`M${f([k[0] - u[1] * w, k[1] + u[0] * w])}L${f(tip)}L${f([k[0] + u[1] * w, k[1] - u[0] * w])}`, t]
    return [`M${f(tip)}L${f([k[0] - u[1] * w, k[1] + u[0] * w])}L${f([k[0] + u[1] * w, k[1] - u[0] * w])}Z`, back ? Math.min(0.5, t + (s - t) * 0.6) : Math.max(0.5, t + (s - t) * 0.6)]
  }
  const heads: string[] = []
  let from = t0, to = t1
  if (o.head !== 'none') { const [h, t] = head(t1, false); heads.push(h); to = t }
  if (o.head === 'both') { const [h, t] = head(t0, true); heads.push(h); from = t }
  const pts = Array.from({ length: 25 }, (_, i) => at(from + ((to - from) * i) / 24))
  return { line: `M${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`, heads, start: at(t0), mid: at(0.5), end: at(t1), at }
}

/** Where along the arrow the bend handle sits: off the middle when there's text there. */
export const bendAt = (o: ArrowObj) => (o.text ? 0.25 : 0.5)
/** The bend that brings the bend handle to `p` (board coordinates). Nearly straight becomes straight. */
export function bendTo(o: ArrowObj, p: P): number {
  const len = dist(o.a, o.b) || 1, m = lerp(o.a, o.b, 0.5)
  const v = ((p[0] - o.x - m[0]) * -(o.b[1] - o.a[1]) + (p[1] - o.y - m[1]) * (o.b[0] - o.a[0])) / len / (4 * bendAt(o) * (1 - bendAt(o)))
  return Math.abs(v) < 7 ? 0 : Math.round(v)
}

export function nearArrow(o: ArrowObj, x: number, y: number, r: number): boolean {
  const { at } = curveOf(o)
  for (let i = 0; i <= 40; i++) if (dist(at(i / 40), [x - o.x, y - o.y]) < r + dist(o.a, o.b) / 80) return true
  return false
}
