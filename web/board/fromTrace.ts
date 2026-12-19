import type { Frame, Trace, Vars } from '../../shared/lesson.ts'
import { asForest, asGraph, pointersInto } from '../learn/draw.ts'
import type { Places } from '../learn/draw.ts'
import { bounds, box, place, uid } from './model.ts'
import type { ArrayObj, GraphObj, GridObj, Obj } from './model.ts'
import { okValue, SET } from './sets.ts'
import type { DsuObj } from './structures.ts'

// ---- a drawing as a program's input ----

export type Drawn = ArrayObj | GraphObj | GridObj
export const isDrawn = (o: Obj): o is Drawn => (o.type === 'array' && o.cells.length > 0) || (o.type === 'graph' && o.nodes.length > 0) || (o.type === 'grid' && !!o.rows[0]?.length)

/** Writes a drawing the way contests do: the size first, then the values, edges or rows. */
export function toInput(o: Drawn): string {
  const lines = (first: string, rest: string[]) => [first, ...rest].join('\n') + '\n'
  if (o.type === 'array') return lines(`${o.cells.length}`, [o.cells.join(o.str ? '' : ' ')])
  if (o.type === 'grid') return lines(`${o.rows.length} ${o.rows[0]!.length}`, o.rows.map(r => r.join(o.nums ? ' ' : '')))
  const weighted = o.edges.some(e => e.w !== undefined)
  return lines(`${o.nodes.length} ${o.edges.length}`, o.edges.map(e => `${e.a} ${e.b}${weighted ? ` ${e.w ?? 1}` : ''}`))
}

/** How a drawing is called in a list of them. */
export const describe = (o: Drawn): string => o.type === 'array' ? `${o.name}, ${o.cells.length} ${o.str ? 'letters' : 'cells'}` : o.type === 'grid' ? `${o.name}, ${o.rows.length} × ${o.rows[0]!.length} grid` : `${o.name}, graph with ${o.nodes.length} nodes`

// ---- a moment of a recording as drawings ----

const PER_ROW = 6

/** Turns what the variables hold into ordinary objects, stacked from `at` down. Names too big to draw come back in `skipped`. */
export function toObjs(t: Trace, vars: Vars, changed: Frame['changed'], places: Places, at: { x: number; y: number }): { objs: Obj[]; skipped: string[] } {
  const objs: Obj[] = [], skipped: string[] = []
  let y = at.y
  const push = (make: (b: { id: string; x: number; y: number }) => Obj, gap = 56) => {
    const o = make({ id: uid(), x: at.x, y })
    objs.push(o)
    const b = box(o)
    y = b.y + b.h + gap
  }
  const names = Object.keys(vars).filter(k => k !== '_')
  const isList = new Set(t.pointers.map(p => p[0]))
  const plain = names.flatMap((k): [string, string][] => { const v = vars[k]!; return v.t === 'scalar' && v.v && !v.iter && !(v.chars && isList.has(k)) ? [[k, v.v]] : [] })
  for (let i = 0; i < plain.length; i += PER_ROW) push(b => ({ ...b, type: 'vars', vars: plain.slice(i, i + PER_ROW) }), i + PER_ROW < plain.length ? 14 : 48)

  const grid = (name: string, rows: string[][], fields?: string[]) => {
    const w = Math.max(...rows.map(r => r.length))
    if (!w) return
    const flat = rows.flat(), letters = !fields && flat.every(c => c.length === 1) && flat.some(c => /\D/.test(c))
    const palette = letters ? [...new Set(['.', '#', ...flat])].slice(0, 8).join('') : ''
    push(b => ({ ...b, type: 'grid', name, nums: !letters, fields, palette, marks: [], rows: rows.map(r => [...r, ...Array<string>(w - r.length).fill('')]) }))
  }
  for (const k of names) {
    const v = vars[k]!
    if (v.t === 'big') { skipped.push(k); continue }
    if (v.t !== 'scalar' && !v.v.length) continue
    const mark = changed[k], marks = Array.isArray(mark) ? mark : []
    const list = (cells: string[], str: boolean, indexed: boolean) => push(b => ({ ...b, type: 'array', name: k, str, cells, base: 0, marks: marks.filter(i => i < cells.length), pointers: indexed ? pointersInto(t, vars, k, 0, cells.length) : [] }))
    if (v.t === 'scalar') { if (v.chars && isList.has(k)) list(v.chars, true, true) }
    else if (v.t === 'dict') {
      const keys = v.v.map(e => e[0]), values = v.v.map(e => e[1])
      if (keys.every(x => x.length <= 4)) grid(k, [values], keys)
      else grid(k, [keys, values])
    } else if (v.t === 'rows') {
      const g = asGraph(k, v, t.hints), spots = places[k]
      if (g && spots) push(b => ({ ...b, type: 'graph', name: k, directed: g.directed, edges: g.edges, nodes: [...spots.values()].filter(n => n.id < g.n).map(n => ({ ...n })) }))
      else grid(k, v.v)
    } else if (v.t === 'set' && v.sorted && v.v.length <= SET.most && v.v.every(okValue)) {
      // A std::set becomes the board's set, with its iterators.
      const its = pointersInto(t, vars, k, 0, v.v.length, true).filter(p => p.name.length <= 8).slice(0, 4)
      const log = historyOf(t, k, v.v)
      push(b => ({ ...b, type: 'set', name: k, items: v.v, ...(log ? { log } : {}), ...(t.hints?.as[k] === 'tree' ? { tree: true } : {}), ...(new Set(v.v).size < v.v.length ? { multi: true } : {}), ...(its.length ? { its } : {}) }))
    } else if (v.t === 'list' && asForest(t, k, v)) {
      // Union-find: the board's own, numbered from 1 as it counts.
      const f = asForest(t, k, v)!, ids = f.parent.map((_, i) => i).slice(f.first)
      const parent = ids.map(i => f.parent[i]! - f.first + 1), size = ids.map(() => 1)
      // Each element counts towards every set above it; asForest made sure the walk ends.
      for (const i of ids) { let x = i; while (f.parent[x] !== x) { x = f.parent[x]!; size[x - f.first]!++ } }
      push(b => ({ ...b, type: 'dsu', parent, size } satisfies Omit<DsuObj, 'x' | 'y' | 'id'> & typeof b))
    } else {
      // A list of equally long strings with walls in it is how most people read a map.
      const w = v.v[0]?.length ?? 0
      if (v.t === 'list' && v.v.length > 1 && w > 1 && v.v.every(r => r.length === w && !/[\s…]/.test(r)) && v.v.some(r => /[.#]/.test(r)) && !v.v.every(r => /^-?[\d.]+$/.test(r))) grid(k, v.v.map(r => [...r]))
      else list(v.v, v.v.length > 0 && v.v.every(c => c.length === 1) && v.v.some(c => /\D/.test(c)), v.t === 'list')
    }
  }
  return { objs, skipped }
}

/**
 * The inserts and erases that led to a set holding `now`, read from one step to the next, so the
 * board builds the same red-black tree. When one step both adds and takes out, the adds go first.
 */
export function historyOf(t: Trace, name: string, now: string[]): string[] | null {
  const log: string[] = []
  let was: string[] = []
  const key = (v: string[]) => v.join('\0')
  for (const s of t.steps) {
    const x = s.vars[name]
    const v = x?.t === 'set' ? x.v : []
    const left = new Map<string, number>()
    for (const a of was) left.set(a, (left.get(a) ?? 0) + 1)
    for (const a of v) { const n = left.get(a) ?? 0; if (n) left.set(a, n - 1); else log.push(`+${a}`) }
    for (const [a, n] of left) for (let i = 0; i < n; i++) log.push(`-${a}`)
    was = v
    if (key(v) === key(now)) return log.length <= 400 ? log : null
  }
  return null
}

/** Moves a group right until it covers nothing. */
export function clear(made: Obj[], others: Obj[]): Obj[] {
  const b = bounds(made)
  if (!b) return made
  const by = place({ id: '', type: 'shape', kind: 'rect', color: '', ...b }, others).x - Math.round(b.x)
  return by ? made.map(o => ({ ...o, x: o.x + by })) : made
}

// ---- what went wrong, in plain words ----

export function problemOf(t: Trace, input: string): string | null {
  const e = t.error
  if (e) {
    const at = e.line ? `Line ${e.line}: ` : ''
    const short = /^EOFError/.test(e.text) || (e.line !== null && t.reads.includes(e.line) && /literal for int\(\) with base 10: ''|could not convert string to float: ''|not enough values to unpack|list index out of range/.test(e.text))
    return short ? `${at}the program wanted more input than it got${input.trim() ? '' : ', because the input is empty'}. (${e.text})` : at + e.text
  }
  if (!t.cut) return null
  const full = `The recording was full after ${t.steps.length.toLocaleString('en')} steps`
  return t.folded ? `${full}, even with each loop cut short after ${t.folded} rounds, so the rest is missing. Use a smaller input, or add // heapstr: skip and a function's name to run it without stepping inside.`
    : `${full}, so the rest is missing. Use a smaller input, or check for an endless loop.`
}
