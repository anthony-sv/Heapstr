import { evalExpr, rangeOf } from './constraints.ts'
import type { Constraints, Env } from './constraints.ts'
import { writeInput } from './shape.ts'
import type { Case, Edge, Shape } from './shape.ts'

export type ArrayStyle = 'random' | 'equal' | 'max' | 'min' | 'inc' | 'dec' | 'few' | 'zigzag'
export type TreeStyle = 'random' | 'path' | 'star' | 'binary' | 'caterpillar'
export type GenOptions = {
  seed: number
  size: 'small' | 'max' | 'min'
  /** for small: largest n, m, q... */
  cap?: number
  /** for small: largest element value */
  valueCap?: number
  array?: ArrayStyle
  tree?: TreeStyle
  /** with max and several test cases: one huge case, or as many as allowed */
  spread?: 'one' | 'many'
}

export class Rng {
  s: number
  constructor(seed: number) { this.s = seed >>> 0 }
  next(): number { // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) >>> 0
  }
  int(lo: number, hi: number): number { return lo + Math.floor((this.next() / 2 ** 32) * (hi - lo + 1)) }
  big(lo: bigint, hi: bigint): bigint {
    if (hi <= lo) return lo
    const span = hi - lo + 1n
    if (span <= 0xffffffffn) return lo + BigInt(this.int(0, Number(span) - 1))
    return lo + (((BigInt(this.next()) << 64n) | (BigInt(this.next()) << 32n) | BigInt(this.next())) % span)
  }
  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i); [a[i], a[j]] = [a[j]!, a[i]!] }
    return a
  }
}

const min = (a: bigint, b: bigint) => (a < b ? a : b)
const max = (a: bigint, b: bigint) => (a > b ? a : b)
const idents = (e: string) => e.match(/[A-Za-z]\w*/g) ?? []

/** Variables that control how much data there is. */
export function sizeVars(shape: Shape): Set<string> {
  const s = new Set<string>()
  for (const it of shape.items) {
    const es = it.k === 'array' ? [it.len] : it.k === 'matrix' || it.k === 'grid' ? [it.rows, it.cols] :
      it.k === 'str' ? [it.len ?? ''] : it.k === 'graph' ? [it.n, it.m] : it.k === 'parents' ? [it.n] : it.k === 'rows' ? [it.count] : []
    es.flatMap(idents).forEach(v => s.add(v))
  }
  return s
}

/** Names the generator will use without a known range. */
export function missingRanges(shape: Shape, c: Constraints): string[] {
  const env: Env = {}
  const need: string[] = []
  for (const it of shape.items) {
    if (it.k === 'scalars') { need.push(...it.names); for (const n of it.names) env[n] = 5n }
    else if ((it.k === 'array' && !it.perm) || it.k === 'matrix') need.push(it.name)
    else if (it.k === 'rows') need.push(...it.fields)
    else if (it.k === 'graph' && it.weight) need.push(it.weight)
    else if (it.k === 'str' && !it.len) need.push(it.name)
  }
  if (shape.tests) need.unshift(shape.tests)
  return [...new Set(need)].filter(n => !rangeOf(c, n, env) && !rangeOf(c, `|${n}|`, env))
}

const MAX_CELLS = 3_000_000

export function generate(shape: Shape, c: Constraints, o: GenOptions): string {
  const rng = new Rng(o.seed)
  const cap = BigInt(o.cap ?? 6)
  const sizes = sizeVars(shape)
  const sum = c.sums.find(s => sizes.has(s.name))
  const sumHi = sum ? evalExpr(sum.hi) : null

  let t = 1
  if (shape.tests) {
    const [lo, hi] = rangeOf(c, shape.tests) ?? [1n, 10n]
    if (o.size === 'small') t = Number(min(hi, max(lo, BigInt(rng.int(1, Math.min(3, Number(cap)))))))
    else if (o.size === 'max') t = Number(o.spread === 'many' ? min(hi, 100_000n) : max(1n, lo))
    else t = Number(lo)
  }

  const cases: Case[] = []
  let left = sumHi
  for (let i = 0; i < t; i++) {
    const budget = left === null || !sum ? null
      : { name: sum.name, hi: max(1n, o.spread === 'many' ? sumHi! / BigInt(t) : left - BigInt(t - i - 1)) }
    const one = genCase(shape, c, o, rng, cap, sizes, budget)
    const used = sum && one[sum.name]
    if (left !== null && used && used.k === 'num') left -= used.v
    cases.push(one)
  }
  return writeInput(shape, cases)
}

function genCase(
  shape: Shape, c: Constraints, o: GenOptions, rng: Rng, cap: bigint, sizes: Set<string>, budget: { name: string; hi: bigint } | null,
): Case {
  const env: Env = {}
  const out: Case = {}
  const graphs = shape.items.filter(x => x.k === 'graph')

  /** A range, and the parity its values must have when the constraints ask for one. */
  type Bounds = [bigint, bigint, bigint?]
  const bounds = (name: string, isSize: boolean): Bounds => {
    let [lo, hi] = rangeOf(c, name, env) ?? rangeOf(c, `|${name}|`, env) ?? (isSize ? [1n, 10n] : [1n, 1_000_000_000n])
    if (budget?.name === name) hi = min(hi, budget.hi)
    for (const ord of c.orders) {
      const s = ord.strict ? 1n : 0n
      if (ord.a === name && env[ord.b] !== undefined) hi = min(hi, env[ord.b]! - s)
      if (ord.b === name && env[ord.a] !== undefined) lo = max(lo, env[ord.a]! + s)
    }
    if (o.size === 'small') {
      if (isSize) hi = min(hi, max(lo, cap))
      else if (o.valueCap !== undefined) {
        const v = BigInt(o.valueCap)
        hi = min(hi, max(lo, v))
        if (lo < -v) lo = min(hi, -v)
      }
    }
    const want = c.parity.find(p => p.name === name)
    if (!want) return [lo, max(lo, hi)]
    const par = want.odd ? 1n : 0n, odd = (v: bigint) => ((v % 2n) + 2n) % 2n
    if (odd(lo) !== par) lo++
    if (odd(hi) !== par) hi--
    return lo <= hi ? [lo, hi, par] : [lo, lo, par]
  }
  /** A random value in range, moved by one when it has the wrong parity; the ends already have the right one. */
  const big = ([lo, hi, par]: Bounds) => {
    const v = rng.big(lo, hi)
    return par === undefined || ((v % 2n) + 2n) % 2n === par ? v : v + 1n <= hi ? v + 1n : v - 1n
  }
  const value = (b: Bounds, isSize: boolean) =>
    o.size === 'max' && isSize ? b[1] : o.size === 'min' && isSize ? b[0] : big(b)
  const size = (e: string) => Number(max(0n, evalExpr(e, env)))
  const guard = (n: number) => {
    if (n > MAX_CELLS) throw new Error(`That would generate ${n.toLocaleString('en')} values. Check the constraints.`)
    return n
  }

  // Assign every scalar first. Node counts come before edge counts, and sizes before plain values.
  const names = shape.items.flatMap(x => (x.k === 'scalars' ? x.names : []))
  const edgeOf = (n: string) => graphs.find(g => !g.tree && g.m === n)
  const rank = (n: string) => (edgeOf(n) ? 1 : sizes.has(n) ? 0 : 2)
  for (const name of [...names].sort((a, b) => rank(a) - rank(b))) {
    const isSize = sizes.has(name)
    const b = bounds(name, isSize)
    // A node count has to leave room for the edges the constraints demand.
    for (const q of graphs) if (!q.tree && q.n === name) {
      const edges = rangeOf(c, q.m, env)
      if (!edges) continue
      const room = (n: bigint) => (q.directed ? n * (n - 1n) : (n * (n - 1n)) / 2n)
      let least = b[0]
      while (least < 100_000n && room(least) < edges[0]) least++
      b[0] = least
      if (q.connected) b[1] = min(b[1], edges[1] + 1n)
      b[1] = max(b[0], b[1])
    }
    const g = edgeOf(name)
    if (g) {
      const n = evalExpr(g.n, env)
      const most = g.directed ? n * (n - 1n) : (n * (n - 1n)) / 2n
      if (o.size === 'small') b[1] = min(rangeOf(c, name, env)?.[1] ?? most, cap * 2n)
      b[1] = min(b[1], most)
      b[0] = min(b[1], g.connected ? max(b[0], n - 1n) : b[0])
    }
    env[name] = value(b, isSize)
  }
  // Respect limits such as n*m <= 10^5 by shrinking the largest size involved.
  for (const p of c.products) {
    const vars = idents(p.expr).filter(v => sizes.has(v) && env[v] !== undefined)
    if (!vars.length) continue
    try {
      for (let k = 0; k < 200; k++) {
        const hi = evalExpr(p.hi, env), now = evalExpr(p.expr, env)
        if (now <= hi) break
        const big = vars.reduce((a, b) => (env[a]! >= env[b]! ? a : b))
        const lo = rangeOf(c, big, env)?.[0] ?? 1n
        if (env[big]! <= lo) break
        env[big] = max(lo, min(env[big]! - 1n, (env[big]! * hi) / now))
        const want = c.parity.find(q => q.name === big)
        if (want && ((env[big]! % 2n) + 2n) % 2n !== (want.odd ? 1n : 0n) && env[big]! > lo) env[big]!--
      }
    } catch { /* refers to something outside this input */ }
  }
  for (const n of names) out[n] = { k: 'num', v: env[n]! }

  const style = o.array ?? 'random'
  const series = (n: number, b: Bounds): bigint[] => {
    const [lo, hi] = b
    const a: bigint[] = new Array(n)
    const pool = [big(b), big(b), big(b)]
    for (let i = 0; i < n; i++) {
      a[i] = style === 'equal' ? pool[0]! : style === 'max' ? hi : style === 'min' ? lo :
        style === 'few' ? pool[rng.int(0, 2)]! : style === 'zigzag' ? (i % 2 ? hi : lo) : big(b)
    }
    if (style === 'inc' || style === 'dec') {
      a.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))
      if (style === 'dec') a.reverse()
    }
    return a
  }
  const text = (n: number, chars: string) => {
    if (style === 'equal' || style === 'max' || style === 'min') return (style === 'max' ? chars.at(-1)! : chars[0]!).repeat(n)
    let s = ''
    for (let i = 0; i < n; i++) s += style === 'zigzag' ? chars[i % Math.min(2, chars.length)] : chars[rng.int(0, chars.length - 1)]
    return s
  }
  const parentOf = (i: number, n: number) => {
    const spine = Math.ceil(n / 2)
    const s = o.tree ?? 'random'
    return s === 'path' ? i - 1 : s === 'star' ? 0 : s === 'binary' ? (i - 1) >> 1 :
      s === 'caterpillar' ? (i < spine ? i - 1 : i - spine) : rng.int(0, i - 1)
  }
  const treeEdges = (n: number): [number, number][] => {
    const label = rng.shuffle(Array.from({ length: n }, (_, i) => i + 1))
    const e: [number, number][] = []
    for (let i = 1; i < n; i++) {
      const p = parentOf(i, n)
      e.push(rng.int(0, 1) ? [label[p]!, label[i]!] : [label[i]!, label[p]!])
    }
    return rng.shuffle(e)
  }

  for (const it of shape.items) switch (it.k) {
    case 'scalars': break
    case 'array': {
      const n = guard(size(it.len))
      if (it.perm) {
        const p = Array.from({ length: n }, (_, i) => BigInt(i + 1))
        out[it.name] = { k: 'array', v: style === 'inc' ? p : style === 'dec' ? p.reverse() : rng.shuffle(p) }
      } else out[it.name] = { k: 'array', v: series(n, bounds(it.name, false)) }
      break
    }
    case 'matrix': {
      const h = size(it.rows), w = size(it.cols)
      guard(h * w)
      const b = bounds(it.name, false)
      out[it.name] = { k: 'matrix', v: Array.from({ length: h }, () => series(w, b)) }
      break
    }
    case 'grid': {
      const h = size(it.rows), w = size(it.cols)
      guard(h * w)
      out[it.name] = { k: 'grid', v: Array.from({ length: h }, () => text(w, it.chars)) }
      break
    }
    case 'str': {
      const n = it.len !== null ? size(it.len) : Number(value(bounds(it.name, true), true))
      out[it.name] = { k: 'str', v: text(guard(n), it.chars) }
      break
    }
    case 'rows': {
      const b = it.fields.map(f => bounds(f, false))
      const rows: bigint[][] = []
      for (let i = guard(size(it.count)); i > 0; i--) {
        let row = b.map(x => (style === 'max' ? x[1] : style === 'min' ? x[0] : big(x)))
        for (let tries = 0; tries < 100; tries++) {
          let good = true
          for (const ord of c.orders) {
            const x = it.fields.indexOf(ord.a), y = it.fields.indexOf(ord.b)
            if (x < 0 || y < 0) continue
            if (row[x]! > row[y]!) [row[x], row[y]] = [row[y]!, row[x]!]
            if (ord.strict && row[x] === row[y]) good = false
          }
          for (const [p, q] of c.distinct) {
            const x = it.fields.indexOf(p), y = it.fields.indexOf(q)
            if (x >= 0 && y >= 0 && row[x] === row[y]) good = false
          }
          if (good) break
          row = b.map(big)
        }
        rows.push(row)
      }
      out[it.name] = { k: 'matrix', v: rows, fields: it.fields }
      break
    }
    case 'graph': {
      const n = guard(size(it.n)), m = guard(size(it.m))
      const w = it.weight ? bounds(it.weight, false) : null
      const weigh = (e: [number, number]): Edge => (w ? [...e, style === 'max' ? w[1] : big(w)] : e)
      const key = (u: number, v: number) => (it.directed || u < v ? u * (n + 1) + v : v * (n + 1) + u)
      let e: [number, number][] = []
      // A shaped base (path, star...) makes graphs harder than uniform random edges.
      if (it.tree || it.connected || (o.tree && m >= n - 1)) e = treeEdges(n)
      if (!it.tree) {
        e = e.slice(0, m)
        const seen = new Set(e.map(([u, v]) => key(u, v)))
        const most = it.directed ? n * (n - 1) : (n * (n - 1)) / 2
        if (m > most) throw new Error(`${n} nodes can't have ${m} distinct edges`)
        if (m > most / 2) {
          const all: [number, number][] = []
          for (let u = 1; u <= n; u++) for (let v = it.directed ? 1 : u + 1; v <= n; v++) if (u !== v && !seen.has(key(u, v))) all.push([u, v])
          for (const x of rng.shuffle(all).slice(0, m - e.length)) e.push(x)
        } else while (e.length < m) {
          const u = rng.int(1, n), v = rng.int(1, n)
          if (u === v || seen.has(key(u, v))) continue
          seen.add(key(u, v))
          e.push([u, v])
        }
        rng.shuffle(e)
      }
      out[it.name] = { k: 'graph', n, directed: it.directed, edges: e.map(weigh) }
      break
    }
    case 'parents': {
      const n = guard(size(it.n))
      const edges: Edge[] = []
      for (let i = 1; i < n; i++) edges.push([parentOf(i, n) + 1, i + 1])
      out[it.name] = { k: 'graph', n, directed: false, edges }
    }
  }
  return out
}

export type Preset = { id: string; label: string; why: string; opts: Omit<GenOptions, 'seed'> }

/** Only offers cases that make sense for this input. */
export function presets(shape: Shape): Preset[] {
  const has = (...k: string[]) => shape.items.some(x => k.includes(x.k))
  const nums = shape.items.some(x => (x.k === 'array' && !x.perm) || x.k === 'matrix')
  const out: Preset[] = [
    { id: 'small', label: 'Small random', why: 'Easy to check by hand', opts: { size: 'small', cap: 6, valueCap: 10 } },
    { id: 'min', label: 'Smallest', why: 'Edge cases like n = 1', opts: { size: 'min' } },
    { id: 'max', label: 'Largest random', why: 'Checks the time limit', opts: { size: 'max' } },
  ]
  if (shape.tests) out.push({ id: 'many', label: 'Most test cases', why: 'Catches clearing big arrays per test', opts: { size: 'max', spread: 'many' } })
  if (nums || has('rows')) out.push({ id: 'big', label: 'All at maximum', why: 'Catches integer overflow', opts: { size: 'max', array: 'max' } })
  if (nums || has('str', 'grid')) out.push({ id: 'equal', label: 'All equal', why: 'Ties and duplicates', opts: { size: 'max', array: 'equal' } })
  if (has('array')) out.push(
    { id: 'inc', label: 'Sorted', why: 'Worst case for naive pivots', opts: { size: 'max', array: 'inc' } },
    { id: 'dec', label: 'Reversed', why: 'Most inversions', opts: { size: 'max', array: 'dec' } })
  if (nums) out.push({ id: 'few', label: 'Few distinct', why: 'Stresses counting and grouping', opts: { size: 'max', array: 'few' } })
  if (nums || has('str')) out.push({ id: 'zigzag', label: 'Alternating', why: 'Low, high, low, high', opts: { size: 'max', array: 'zigzag' } })
  if (has('graph', 'parents')) out.push(
    { id: 'path', label: 'Long path', why: 'Deep recursion, stack overflow', opts: { size: 'max', tree: 'path' } },
    { id: 'star', label: 'Star', why: 'One node of huge degree', opts: { size: 'max', tree: 'star' } },
    { id: 'binary', label: 'Binary tree', why: 'Balanced, log depth', opts: { size: 'max', tree: 'binary' } },
    { id: 'caterpillar', label: 'Caterpillar', why: 'Deep with many leaves', opts: { size: 'max', tree: 'caterpillar' } })
  return out
}
