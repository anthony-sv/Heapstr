import { layout, R } from '../board/model.ts'
import type { GEdge, Node } from '../board/model.ts'
import type { Trace, Val, Vars } from '../../shared/lesson.ts'

export type Graph = { first: number; n: number; edges: GEdge[]; directed: boolean }
const GRAPH_NAME = /^(g|gr|graph|adj|adjacency|tree|children|neighbou?rs|nei)$/i

/** Reads a list of neighbour lists as a graph, when it plausibly is one. */
export function asGraph(name: string, v: Val): Graph | null {
  if (v.t !== 'rows' || v.v.length < 2 || v.v.length > 40) return null
  const n = v.v.length
  const jagged = new Set(v.v.map(r => r.length)).size > 1
  if (!GRAPH_NAME.test(name) && !jagged) return null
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
    const g = asGraph(k, v)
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
export function pointersInto(t: Trace, vars: Vars, list: string, axis: number, length: number): Pointer[] {
  return t.pointers.flatMap(([l, name, ax]) => {
    const v = vars[name]
    if (l !== list || ax !== axis || v?.t !== 'scalar' || !/^\d+$/.test(v.v) || +v.v >= length) return []
    return [{ name, i: +v.v }]
  })
}

/** The stretch between a left and a right pointer, for two-pointer code. */
export function windowOf(p: Pointer[]): [number, number] | null {
  for (const [a, b] of [['l', 'r'], ['left', 'right'], ['lo', 'hi'], ['i', 'j'], ['start', 'end']] as const) {
    const x = p.find(q => q.name === a), y = p.find(q => q.name === b)
    if (x && y && x.i <= y.i) return [x.i, y.i]
  }
  return null
}
