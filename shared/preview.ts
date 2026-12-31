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
const upTo = (v: unknown, most: number) => index(v) && (v as number) <= most
const trie = (o: Loose) => all(o.words, w => str(w) && /^\S{1,48}$/.test(w as string)) && sized(o.words) && (o.words as string[]).length <= 40 && (o.words as string[]).join('').length <= 400
  && (o.find === undefined || (str(o.find) && (o.find as string).length <= 120)) && (o.read === undefined || index(o.read))
const flow = (o: Loose) => {
  const n = Array.isArray(o.nodes) ? o.nodes.length : 0, node = (v: unknown) => upTo(v, n) && v !== 0
  return n > 1 && n <= 60 && node(o.s) && node(o.t) && o.s !== o.t && (o.nodes as unknown[]).every((q, i) => rec(q) && q.id === i + 1 && num(q.x) && num(q.y))
    && all(o.edges, e => rec(e) && node(e.a) && node(e.b) && e.a !== e.b && upTo(e.c, 1e9) && upTo(e.f, e.c as number)) && (o.edges as unknown[]).length <= 200
    && (o.path === undefined || all(o.path, h => all(h, index) && (h as unknown[]).length === 2))
}
const mask = (o: Loose) => {
  const n = Array.isArray(o.names) ? o.names.length : 0, most = 2 ** n - 1
  return n > 0 && n <= 6 && all(o.names, str) && upTo(o.m, most) && (o.k === undefined || upTo(o.k, most)) && oneOf(o.op, 'and', 'or', 'xor') && (o.at === undefined || index(o.at))
    && (o.weights === undefined || (all(o.weights, w => str(w) && /^-?\d{1,9}$/.test(w as string)) && (o.weights as unknown[]).length === n))
}
/** Parents, numbered from 1, that always lead to a root. */
const rooted = (v: unknown) => all(v, p => index(p) && (p as number) >= 1 && (p as number) <= (v as number[]).length) && sized(v) && (v as number[]).every((_, i, l) => {
  let x = i + 1
  for (let steps = 0; steps < l.length && l[x - 1] !== x; steps++) x = l[x - 1]!
  return l[x - 1] === x
})

/**
 * Pictures on boards: kept by Heapstr itself, or carried inside a lesson file. Never an address on the
 * internet, because a picture from somewhere else tells that place who opened the board.
 */
export const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' } as const
export const KEPT_IMAGE = /^\/api\/images\/[a-f0-9]{24}\.(png|jpg|gif|webp)$/
export const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/
export const okImage = (src: unknown) => typeof src === 'string' && (KEPT_IMAGE.test(src) || DATA_IMAGE.test(src))
/** What a file really is, by its first bytes, whatever its name or type says. */
export function imageKind(b: Uint8Array): keyof typeof IMAGE_TYPES | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x)
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpg'
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'gif'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp'
  return null
}

/** Keeps the board objects that are well formed. Boards can come from other people's files. */
/** A set's values: short words with no spaces, and only numbers when it is drawn as a hash table. */
const setOk = (o: Loose) => str(o.name) && all(o.items, v => str(v) && /^\S{1,30}$/.test(v as string)) && (o.items as unknown[]).length <= 64
  && (o.hash === undefined || o.hash === true) && (o.multi === undefined || o.multi === true)
  && (!o.hash || (o.items as string[]).every(v => /^-?\d{1,30}$/.test(v)))
  && [o.q, o.pick].every(v => v === undefined || (str(v) && (v as string).length <= 30)) && (o.most === undefined || upTo(o.most, 64))
  && (o.its === undefined || (all(o.its, p => rec(p) && str(p.name) && (p.name as string).length <= 8 && upTo(p.i, 64)) && (o.its as unknown[]).length <= 4))
  && (o.tree === undefined || o.tree === true) && (o.log === undefined || (all(o.log, v => str(v) && /^[-+*]\S{1,30}$/.test(v as string)) && (o.log as unknown[]).length <= 400))
/** A stack, queue, deque or heap. */
const seqOk = (o: Loose) => str(o.name) && ['stack', 'queue', 'deque', 'heap'].includes(o.kind as string) && all(o.items, v => str(v) && /^\S{1,30}$/.test(v as string)) && (o.items as unknown[]).length <= (o.kind === 'heap' ? 31 : 40)
  && oneOf(o.mono, 'up', 'down') && (o.min === undefined || o.min === true) && (o.out === undefined || all(o.out, str)) && (o.path === undefined || all(o.path, index))
/** A plot: up to four formulas, its window as typed, and its size. */
const plotOk = (o: Loose) => all(o.fns, f => str(f) && (f as string).length <= 200) && (o.fns as unknown[]).length >= 1 && (o.fns as unknown[]).length <= 4
  && all(o.range, r => str(r) && (r as string).length <= 40) && (o.range as unknown[]).length === 4 && num(o.w) && num(o.h) && (o.w as number) > 0 && (o.h as number) > 0
  && (o.pi === undefined || o.pi === true)
  && (o.slider === undefined || (rec(o.slider) && str(o.slider.name) && (o.slider.name as string).length <= 1 && str(o.slider.min) && str(o.slider.max) && num(o.slider.value)))
export function cleanObjs(board: unknown): Loose[] {
  const objs = rec(board) ? board.objs : null
  if (!Array.isArray(objs)) return []
  return objs.filter((o): o is Loose => {
    if (!rec(o) || !str(o.id) || !num(o.x) || !num(o.y)) return false
    if ((o.rot !== undefined && !num(o.rot)) || (o.scale !== undefined && !(num(o.scale) && (o.scale as number) >= 0.05 && (o.scale as number) <= 20))) return false
    switch (o.type) {
      case 'text': return str(o.text)
      case 'seq': return seqOk(o)
      case 'array': return oneOf(o.tall, 'down', 'up') && (o.regex === undefined || o.regex === true) && (o.find === undefined || (str(o.find) && (o.find as string).length <= 100)) && str(o.name) && all(o.cells, str) && all(o.marks, num) && all(o.pointers, p => rec(p) && str(p.name) && num(p.i))
      case 'grid': return str(o.name) && all(o.rows, r => all(r, str)) && all(o.marks, str) && str(o.palette)
      case 'graph': return str(o.name) && all(o.nodes, n => rec(n) && num(n.id) && num(n.x) && num(n.y)) && all(o.edges, e => rec(e) && num(e.a) && num(e.b))
      case 'seg': return all(o.cells, str) && sized(o.cells) && ['sum', 'min', 'max', 'gcd'].includes(o.op as string) && (o.q === undefined || (all(o.q, index) && (o.q as unknown[]).length === 2)) && (o.source === undefined || (rec(o.source) && str(o.source.id) && str(o.source.name)))
      case 'dsu': return rooted(o.parent) && all(o.size, num) && (o.size as unknown[]).length === (o.parent as unknown[]).length
      case 'points': return span(o.x0, o.x1) && span(o.y0, o.y1) && all(o.pts, p => all(p, num) && (p as unknown[]).length === 2) && all(o.edges, e => all(e, index) && (e as unknown[]).length === 2)
      case 'trie': return trie(o)
      case 'flow': return flow(o)
      case 'mask': return mask(o)
      case 'set': return setOk(o)
      case 'plot': return plotOk(o)
      case 'vars': return all(o.vars, v => all(v, str) && (v as unknown[]).length === 2)
      case 'stroke': return str(o.color) && all(o.points, p => all(p, num) && (p as unknown[]).length >= 2) && (o.points as unknown[]).length > 0
      case 'shape': return drawn(o) && num(o.w) && num(o.h) && ['rect', 'ellipse', 'triangle', 'diamond', 'polygon', 'free'].includes(o.kind as string) && (o.kind !== 'free' || (all(o.points, p => all(p, num) && (p as unknown[]).length === 2) && (o.points as unknown[]).length > 2)) && (o.sides === undefined || (num(o.sides) && (o.sides as number) >= 3 && (o.sides as number) <= 12))
      case 'arrow': return drawn(o) && oneOf(o.tip, 'open', 'dot') && str(o.head) && num(o.bend) && [o.a, o.b].every(p => all(p, num) && (p as unknown[]).length === 2) && [o.from, o.to].every(h => h === undefined || (rec(h) && str(h.id) && num(h.dx) && num(h.dy) && num(h.gap)))
      case 'code': return num(o.w) && num(o.h) && str(o.lang) && str(o.input) && rec(o.codes) && Object.values(o.codes).every(str)
      case 'image': return num(o.w) && num(o.h) && (o.w as number) > 0 && (o.h as number) > 0 && okImage(o.src)
      default: return false
    }
  })
}

/** A light copy for drawing small: fewer objects and fewer points per stroke. */
export const sketch = (objs: Loose[]): Loose[] => objs.slice(0, 60).map(o => {
  // A picture carried in the file itself is too big for a thumbnail; it shows as a frame.
  if (o.type === 'image') return DATA_IMAGE.test(o.src as string) ? { ...o, src: '' } : o
  if (o.type !== 'stroke') return o
  const p = o.points as unknown[], every = Math.ceil(p.length / 60)
  return { ...o, points: p.filter((_, i) => i % every === 0 || i === p.length - 1) }
})

/** Plain words from a Markdown statement, for a glimpse of it. */
export const glimpse = (md: string): string => md
  .replace(/^#+ .*$/gm, '').replace(/^\s*(?:- )?\**(?:time|memory) limit.*$/gim, '').replace(/```[\s\S]*?```/g, '')
  .replace(/\\(?:leq?)\b ?/g, '≤ ').replace(/[$*`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 420)
