import { layout } from '../board/model.ts'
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

/** Node positions from the finished graph, so nodes stay put while it is being built. */
export function placeGraphs(t: Trace): Record<string, Map<number, Node>> {
  const out: Record<string, Map<number, Node>> = {}
  const most: Record<string, Graph> = {}
  for (const s of t.steps) for (const [k, v] of Object.entries(s.vars)) {
    const g = asGraph(k, v)
    if (g && g.edges.length >= (most[k]?.edges.length ?? 0)) most[k] = g
  }
  for (const [k, g] of Object.entries(most)) {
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
