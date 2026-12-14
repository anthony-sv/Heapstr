/** What the home screen shows for each item, without loading all of it. */
export type Preview = { kind: 'board'; objs: unknown[] } | { kind: 'code'; lines: string[] } | { kind: 'text'; text: string } | null

type Loose = Record<string, unknown>
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown) => typeof v === 'string'
const all = (v: unknown, ok: (x: unknown) => boolean) => Array.isArray(v) && v.every(ok)
const rec = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v)

const oneOf = (v: unknown, ...ok: unknown[]) => v === undefined || ok.includes(v)
/** The parts figures and arrows have in common. */
const drawn = (o: Loose) => str(o.color) && (o.text === undefined || str(o.text)) && oneOf(o.line, 'dashed', 'dotted')

const index = (v: unknown) => Number.isInteger(v) && (v as number) >= 0
const sized = (v: unknown) => (v as unknown[]).length > 0 && (v as unknown[]).length <= 400
const span = (a: unknown, b: unknown) => Number.isInteger(a) && Number.isInteger(b) && (b as number) > (a as number) && (b as number) - (a as number) <= 100
/** Parents, numbered from 1, that always lead to a root. */
const rooted = (v: unknown) => all(v, p => index(p) && (p as number) >= 1 && (p as number) <= (v as number[]).length) && sized(v) && (v as number[]).every((_, i, l) => {
  let x = i + 1
  for (let steps = 0; steps < l.length && l[x - 1] !== x; steps++) x = l[x - 1]!
  return l[x - 1] === x
})

/** Keeps the board objects that are well formed. Boards can come from other people's files. */
export function cleanObjs(board: unknown): Loose[] {
  const objs = rec(board) ? board.objs : null
  if (!Array.isArray(objs)) return []
  return objs.filter((o): o is Loose => {
    if (!rec(o) || !str(o.id) || !num(o.x) || !num(o.y)) return false
    switch (o.type) {
      case 'text': return str(o.text)
      case 'array': return str(o.name) && all(o.cells, str) && all(o.marks, num) && all(o.pointers, p => rec(p) && str(p.name) && num(p.i))
      case 'grid': return str(o.name) && all(o.rows, r => all(r, str)) && all(o.marks, str) && str(o.palette)
      case 'graph': return str(o.name) && all(o.nodes, n => rec(n) && num(n.id) && num(n.x) && num(n.y)) && all(o.edges, e => rec(e) && num(e.a) && num(e.b))
      case 'seg': return all(o.cells, str) && sized(o.cells) && ['sum', 'min', 'max', 'gcd'].includes(o.op as string) && (o.q === undefined || (all(o.q, index) && (o.q as unknown[]).length === 2)) && (o.source === undefined || (rec(o.source) && str(o.source.id) && str(o.source.name)))
      case 'dsu': return rooted(o.parent) && all(o.size, num) && (o.size as unknown[]).length === (o.parent as unknown[]).length
      case 'points': return span(o.x0, o.x1) && span(o.y0, o.y1) && all(o.pts, p => all(p, num) && (p as unknown[]).length === 2) && all(o.edges, e => all(e, index) && (e as unknown[]).length === 2)
      case 'vars': return all(o.vars, v => all(v, str) && (v as unknown[]).length === 2)
      case 'stroke': return str(o.color) && all(o.points, p => all(p, num) && (p as unknown[]).length >= 2) && (o.points as unknown[]).length > 0
      case 'shape': return drawn(o) && num(o.w) && num(o.h) && ['rect', 'ellipse', 'triangle', 'diamond', 'polygon', 'free'].includes(o.kind as string) && (o.kind !== 'free' || (all(o.points, p => all(p, num) && (p as unknown[]).length === 2) && (o.points as unknown[]).length > 2)) && (o.sides === undefined || (num(o.sides) && (o.sides as number) >= 3 && (o.sides as number) <= 12))
      case 'arrow': return drawn(o) && oneOf(o.tip, 'open', 'dot') && str(o.head) && num(o.bend) && [o.a, o.b].every(p => all(p, num) && (p as unknown[]).length === 2) && [o.from, o.to].every(h => h === undefined || (rec(h) && str(h.id) && num(h.dx) && num(h.dy) && num(h.gap)))
      case 'code': return num(o.w) && num(o.h) && str(o.lang) && str(o.input) && rec(o.codes) && Object.values(o.codes).every(str)
      default: return false
    }
  })
}

/** A light copy for drawing small: fewer objects and fewer points per stroke. */
export const sketch = (objs: Loose[]): Loose[] => objs.slice(0, 60).map(o => {
  if (o.type !== 'stroke') return o
  const p = o.points as unknown[], every = Math.ceil(p.length / 60)
  return { ...o, points: p.filter((_, i) => i % every === 0 || i === p.length - 1) }
})

/** Plain words from a Markdown statement, for a glimpse of it. */
export const glimpse = (md: string): string => md
  .replace(/^#+ .*$/gm, '').replace(/^\s*(?:- )?\**(?:time|memory) limit.*$/gim, '').replace(/```[\s\S]*?```/g, '')
  .replace(/\\(?:leq?)\b ?/g, '≤ ').replace(/[$*`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 420)
