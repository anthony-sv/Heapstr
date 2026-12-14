import { R, uid } from './model.ts'
import type { Base, GraphObj, Node } from './model.ts'

/** c is the capacity and f the flow, both whole. `path` is the augmenting path found last: places in `edges`, and whether each is used backwards. */
export type FlowEdge = { a: number; b: number; c: number; f: number }
export type Hop = [edge: number, back: 0 | 1]
export type FlowObj = Base & { type: 'flow'; nodes: Node[]; edges: FlowEdge[]; s: number; t: number; path?: Hop[]; residual?: boolean; pick?: number }
type At = { x: number; y: number }

export const FLOW = { nodes: 40, edges: 120, cap: 1e9 }
export const newFlow = (at: At): FlowObj => ({
  id: uid(), ...at, type: 'flow', s: 1, t: 6,
  nodes: [[R, 110], [160, R + 8], [160, 202], [330, R + 8], [330, 202], [470, 110]].map(([x, y], i) => ({ id: i + 1, x: x!, y: y! })),
  edges: [[1, 2, 16], [1, 3, 13], [3, 2, 4], [2, 4, 12], [4, 3, 9], [3, 5, 14], [5, 4, 7], [4, 6, 20], [5, 6, 4]].map(([a, b, c]) => ({ a: a!, b: b!, c: c!, f: 0 })),
})

const ends = (e: FlowEdge, back: 0 | 1) => (back ? [e.b, e.a] : [e.a, e.b]) as [number, number]
/** How much more an edge can take, or give back. */
export const room = (e: FlowEdge, back: 0 | 1) => (back ? e.f : e.c - e.f)
export const valueOf = (o: FlowObj) => o.edges.reduce((s, e) => s + (e.a === o.s ? e.f : 0) - (e.b === o.s ? e.f : 0), 0)

/** Breadth-first search over what's left: how each node was reached. */
function reach(o: FlowObj): Map<number, Hop | null> {
  const out = new Map<number, Hop[]>()
  o.edges.forEach((e, i) => { for (const back of [0, 1] as const) if (room(e, back) > 0) { const [u] = ends(e, back); out.set(u, [...(out.get(u) ?? []), [i, back]]) } })
  const by = new Map<number, Hop | null>([[o.s, null]])
  for (const u of by.keys()) for (const h of out.get(u) ?? []) { const v = ends(o.edges[h[0]]!, h[1])[1]; if (!by.has(v)) by.set(v, h) }
  return by
}
/** The shortest path with room left on it, or null when the flow is as large as it gets. */
export function findPath(o: FlowObj): Hop[] | null {
  const by = reach(o), out: Hop[] = []
  if (o.s === o.t || !by.has(o.t)) return null
  for (let u = o.t; u !== o.s;) { const h = by.get(u)!; out.push(h); u = ends(o.edges[h[0]]!, h[1])[0] }
  return out.reverse()
}
/** The stored path, unless an edit has made it useless. */
export function pathNow(o: FlowObj): { hops: Hop[]; nodes: number[]; least: number } | null {
  if (!o.path?.length) return null
  const nodes = [o.s]
  let least = Infinity
  for (const [i, back] of o.path) {
    const e = o.edges[i]
    if (!e || ends(e, back)[0] !== nodes.at(-1) || room(e, back) <= 0) return null
    nodes.push(ends(e, back)[1])
    least = Math.min(least, room(e, back))
  }
  return nodes.at(-1) === o.t ? { hops: o.path, nodes, least } : null
}
export function pushPath(o: FlowObj): FlowObj {
  const p = pathNow(o)
  if (!p) return { ...o, path: undefined }
  return { ...o, path: undefined, edges: o.edges.map((e, i) => { const h = p.hops.find(q => q[0] === i); return h ? { ...e, f: e.f + (h[1] ? -p.least : p.least) } : e }) }
}
export function maximise(o: FlowObj): FlowObj {
  let now: FlowObj = { ...o, path: undefined }
  for (let path = findPath(now); path; path = findPath(now)) now = pushPath({ ...now, path })
  return now
}
/** When nothing more fits: the nodes still reachable from the source, and the full edges leaving them. */
export function minCut(o: FlowObj): { side: Set<number>; edges: Set<number>; size: number } | null {
  const by = reach(o)
  if (by.has(o.t)) return null
  const edges = new Set(o.edges.flatMap((e, i) => (by.has(e.a) && !by.has(e.b) ? [i] : [])))
  return { side: new Set(by.keys()), edges, size: [...edges].reduce((s, i) => s + o.edges[i]!.c, 0) }
}
export const reset = (o: FlowObj): FlowObj => ({ ...o, path: undefined, edges: o.edges.map(e => (e.f ? { ...e, f: 0 } : e)) })

/** Changing what the flow runs through starts it again, unless the flow still fits. */
export function setCap(o: FlowObj, i: number, c: number): FlowObj {
  const next = { ...o, path: undefined, edges: o.edges.map((e, k) => (k === i ? { ...e, c } : e)) }
  return c < o.edges[i]!.f ? reset(next) : next
}
export function dropEdge(o: FlowObj, i: number): FlowObj {
  const next = { ...o, path: undefined, edges: o.edges.filter((_, k) => k !== i) }
  return o.edges[i]?.f ? reset(next) : next
}
export function linkNodes(o: FlowObj, a: number, b: number): FlowObj {
  const i = o.edges.findIndex(e => e.a === a && e.b === b)
  if (i >= 0) return dropEdge(o, i)
  return a === b || o.edges.length >= FLOW.edges ? o : { ...o, path: undefined, edges: [...o.edges, { a, b, c: 1, f: 0 }] }
}
/** Keeps the labels 1..n. The source and the sink stay. */
export function dropNode(o: FlowObj, id: number): FlowObj {
  if (id === o.s || id === o.t) return o
  const fix = (x: number) => (x > id ? x - 1 : x), touched = o.edges.some(e => e.f && (e.a === id || e.b === id))
  const next: FlowObj = { ...o, path: undefined, pick: undefined, s: fix(o.s), t: fix(o.t), nodes: o.nodes.filter(n => n.id !== id).map(n => ({ ...n, id: fix(n.id) })), edges: o.edges.filter(e => e.a !== id && e.b !== id).map(e => ({ ...e, a: fix(e.a), b: fix(e.b) })) }
  return touched ? reset(next) : next
}
export function setEnd(o: FlowObj, end: 's' | 't', id: number): FlowObj {
  const other = end === 's' ? 't' : 's'
  return reset({ ...o, [end]: id, ...(o[other] === id ? { [other]: o[end] } : {}) })
}

/** A directed graph with whole weights as a network. Starts at a node nothing enters and ends at one nothing leaves, where there are such nodes. */
export function flowFrom(g: GraphObj, x: number, y: number): FlowObj | null {
  if (!g.directed || g.nodes.length < 2 || g.nodes.length > FLOW.nodes || !g.edges.length || g.edges.length > FLOW.edges) return null
  if (!g.edges.every(e => /^\d{1,10}$/.test(e.w ?? '') && Number(e.w) <= FLOW.cap)) return null
  const ids = [...g.nodes].sort((a, b) => a.id - b.id), no = new Map(ids.map((n, i) => [n.id, i + 1]))
  const edges = g.edges.filter(e => e.a !== e.b && no.has(e.a) && no.has(e.b)).map(e => ({ a: no.get(e.a)!, b: no.get(e.b)!, c: Number(e.w), f: 0 }))
  const all = [...no.values()]
  const s = all.find(u => edges.some(e => e.a === u) && !edges.some(e => e.b === u)) ?? 1
  const t = all.findLast(u => u !== s && edges.some(e => e.b === u) && !edges.some(e => e.a === u)) ?? (s === all.length ? 1 : all.length)
  const dx = Math.min(...ids.map(n => n.x)) - R, dy = Math.min(...ids.map(n => n.y)) - R
  return { id: uid(), x, y, type: 'flow', s, t, edges, nodes: ids.map((n, i) => ({ id: i + 1, x: n.x - dx, y: n.y - dy })) }
}

export type Arc = { edge: number; back: 0 | 1; a: number; b: number; label: string; bend: number }
/** What to draw: the edges as they are, or the residual network, where flow can also be taken back. Arcs between the same two nodes bend apart. */
export function arcsOf(o: FlowObj): Arc[] {
  const arcs = o.edges.flatMap((e, edge): Omit<Arc, 'bend'>[] => (o.residual
    ? ([0, 1] as const).flatMap(back => { const [a, b] = ends(e, back), r = room(e, back); return r > 0 ? [{ edge, back, a, b, label: String(r) }] : [] })
    : [{ edge, back: 0, a: e.a, b: e.b, label: `${e.f}/${e.c}` }]))
  const seen = new Map<string, number>()
  return arcs.map(q => {
    const k = seen.get(`${q.a},${q.b}`) ?? 0
    seen.set(`${q.a},${q.b}`, k + 1)
    return { ...q, bend: arcs.filter(x => (x.a === q.a && x.b === q.b) || (x.a === q.b && x.b === q.a)).length > 1 ? 13 + 24 * k : 0 }
  })
}

export function flowFacts(o: FlowObj): string[] {
  const p = pathNow(o), cut = minCut(o), value = valueOf(o)
  if (p) return [`flow ${value}`, p.nodes.join(' → '), `room for ${p.least}`]
  return cut ? [`flow ${value}, the most possible`, `min cut ${cut.size} over ${cut.edges.size} ${cut.edges.size === 1 ? 'edge' : 'edges'}`] : [`flow ${value}`, 'more fits']
}
