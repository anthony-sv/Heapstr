// Formulas for plots on the board: read once into a function, then sampled to draw.
// Nothing is run with eval: the text is read by a small parser that knows only arithmetic,
// a few named functions, and sums and products such as prod(k, 1, n, 1 - x^2/(k^2 pi^2)).

export type Formula = (vars: Record<string, number>) => number
export type Read = { f: Formula; names: string[] } | { error: string }

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2,
  sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  cot: v => 1 / Math.tan(v), fact: v => (Number.isInteger(v) && v >= 0 && v <= 170 ? factorial(v) : NaN),
}
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI }
export const isFunc = (name: string) => Object.hasOwn(FUNCS, name)
/** sum(k, from, to, ...) and prod(...) run at most this many rounds, so a plot never hangs. */
export const MOST_ROUNDS = 2000

function factorial(n: number): number { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r }

/** What each mark pasted from math is read as: π, ×, ·, −, ², ³ and friends. */
const MARKS: Record<string, string> = { '×': '*', '·': '*', '⋅': '*', '÷': '/', '−': '-', '–': '-' }, POWERS = '²³⁴'
/** A piece of a formula, and where it stands in the text. */
export type Tok = ({ t: 'num'; v: number } | { t: 'name' | 'op' | 'bad'; v: string }) & { a: number; b: number }
export function tokens(s: string): Tok[] {
  const out: Tok[] = []
  for (let i = 0; i < s.length;) {
    const c = s[i]!, from = i
    if (/\s/.test(c)) { i++; continue }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)), name = /^[a-z_][a-z_0-9]*/i.exec(s.slice(i))
    if (num) out.push({ t: 'num', v: Number(num[0]), a: from, b: i += num[0].length })
    else if (name) out.push({ t: 'name', v: name[0], a: from, b: i += name[0].length })
    else if (c === 'π') out.push({ t: 'name', v: 'pi', a: from, b: ++i })
    else if (POWERS.includes(c)) out.push({ t: 'op', v: '^', a: from, b: from }, { t: 'num', v: POWERS.indexOf(c) + 2, a: from, b: ++i })
    else { const v = MARKS[c] ?? c; out.push({ t: '+-*/^(),|'.includes(v) ? 'op' : 'bad', v, a: from, b: ++i }) }
  }
  return out
}

type Node = (vars: Record<string, number>) => number

/** Reads a formula. `known` are the names it may use, besides constants and the variables of sums. */
export function readFormula(text: string, known: string[]): Read {
  const toks = tokens(text), bad = toks.find(t => t.t === 'bad')
  if (bad) return { error: `"${bad.v}" can't be read here` }
  if (!toks.length) return { error: 'Type a formula, like sin(x)/x' }
  let i = 0
  const used = new Set<string>()
  const scope: string[][] = [known]
  const peek = () => toks[i]
  const isOp = (v: string) => { const t = toks[i]; return t?.t === 'op' && t.v === v }
  const fail = (msg: string): never => { throw new Error(msg) }
  const expect = (v: string) => { if (!isOp(v)) fail(i < toks.length ? `Expected "${v}"` : `Missing "${v}" at the end`); i++ }

  const sum = (): Node => {
    let left = product()
    while (isOp('+') || isOp('-')) {
      const op = (toks[i++] as { v: string }).v, a = left, b = product()
      left = op === '+' ? v => a(v) + b(v) : v => a(v) - b(v)
    }
    return left
  }
  // Writing 2x, 2pi or 3(x + 1) multiplies, as in math.
  const startsFactor = () => { const t = peek(); return !!t && (t.t === 'num' || t.t === 'name' || (t.t === 'op' && t.v === '(')) }
  const product = (): Node => {
    let left = unary()
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (toks[i++] as { v: string }).v, a = left, b = unary()
        left = op === '*' ? v => a(v) * b(v) : v => a(v) / b(v)
      } else if (startsFactor()) { const a = left, b = power(); left = v => a(v) * b(v) }
      else return left
    }
  }
  const unary = (): Node => {
    if (isOp('-')) { i++; const a = unary(); return v => -a(v) }
    if (isOp('+')) { i++; return unary() }
    return power()
  }
  const power = (): Node => {
    const base = atom()
    if (!isOp('^')) return base
    i++
    const ex = unary()
    return v => base(v) ** ex(v)
  }
  const args = (): Node[] => {
    expect('(')
    const list = [sum()]
    while (isOp(',')) { i++; list.push(sum()) }
    expect(')')
    return list
  }
  const atom = (): Node => {
    const t = peek()
    if (!t) return fail('The formula stops too early')
    if (t.t === 'num') { i++; const n = t.v; return () => n }
    if (t.t === 'op' && t.v === '(') { i++; const a = sum(); expect(')'); return a }
    if (t.t === 'op' && t.v === '|') { i++; const a = sum(); expect('|'); return v => Math.abs(a(v)) }
    if (t.t === 'op') return fail(`"${t.v}" is out of place`)
    i++
    const name = t.v
    if (name === 'sum' || name === 'prod') {
      // sum(k, from, to, body): the first argument names the counter.
      expect('(')
      const k = peek()
      if (k?.t !== 'name') return fail(`${name}( needs a counter first, like ${name}(k, 1, n, …)`)
      i++
      expect(',')
      const from = sum(); expect(',')
      const to = sum(); expect(',')
      scope.push([k.v])
      const body = sum()
      scope.pop()
      expect(')')
      const counter = k.v, isSum = name === 'sum'
      return v => {
        const a = Math.ceil(from(v)), b = Math.floor(to(v))
        if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN
        let acc = isSum ? 0 : 1
        const inner = { ...v }
        for (let j = a, n = 0; j <= b && n < MOST_ROUNDS; j++, n++) { inner[counter] = j; acc = isSum ? acc + body(inner) : acc * body(inner) }
        return acc
      }
    }
    // Own keys only, so names such as toString are not mistaken for functions.
    const fn: ((v: number) => number) | undefined = Object.hasOwn(FUNCS, name) ? FUNCS[name] : undefined
    if (fn) { const list = args(); if (list.length > 1) fail(`${name}( takes one value`); const a = list[0]!; return v => fn(a(v)) }
    if (scope.some(s => s.includes(name))) { used.add(name); return v => v[name] ?? NaN }
    if (Object.hasOwn(CONSTS, name)) { const c = CONSTS[name]!; return () => c }
    return fail(`Unknown name "${name}"${/^[a-z]{2,}$/.test(name) && name.split('').every(c => scope.some(s => s.includes(c))) ? `: write ${name.split('').join('*')} to multiply` : ''}`)
  }

  try {
    const f = sum()
    if (i < toks.length) fail(`"${(toks[i] as { v: unknown }).v}" is out of place`)
    return { f, names: [...used] }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

/** A plain number, possibly written as a formula such as -3pi or 2^10. */
export function readNumber(text: string): number | null {
  const r = readFormula(text, [])
  if ('error' in r) return null
  const v = r.f({})
  return Number.isFinite(v) ? v : null
}

/**
 * The curve of `f` over [x0, x1], as runs of points: a run breaks where f has no value or leaves the window.
 * Where f has no value at one point but has on both sides, as sin(x)/x at 0, the gap is filled from just beside it.
 */
export function sample(f: Formula, vars: Record<string, number>, x0: number, x1: number, y0: number, y1: number, n = 400): [number, number][][] {
  const runs: [number, number][][] = []
  let run: [number, number][] = []
  const tiny = (x1 - x0) * 1e-7
  const at = (x: number) => { let y = f({ ...vars, x }); if (!Number.isFinite(y)) y = (f({ ...vars, x: x - tiny }) + f({ ...vars, x: x + tiny })) / 2; return y }
  const room = (y1 - y0) * 0.5
  for (let k = 0; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, y = at(x)
    if (!Number.isFinite(y) || y < y0 - room || y > y1 + room) { if (run.length > 1) runs.push(run); run = []; continue }
    run.push([x, y])
  }
  if (run.length > 1) runs.push(run)
  return runs
}

/** Round steps for an axis: 1, 2 or 5 times a power of ten, about `want` of them across. */
export function ticks(lo: number, hi: number, want = 6): number[] {
  const span = hi - lo
  if (!(span > 0)) return []
  const raw = span / want, p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map(m => m * p).find(s => s >= raw) ?? 10 * p
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)))
  return out
}

/** Multiples of π (or of π/2 when few fit) within [lo, hi], with their labels. */
export function piTicks(lo: number, hi: number): [number, string][] {
  const halves = (hi - lo) / Math.PI < 4
  const step = halves ? Math.PI / 2 : Math.PI
  const out: [number, string][] = []
  for (let k = Math.ceil(lo / step); k * step <= hi + 1e-9; k++) {
    if (!k) continue
    const whole = halves ? k / 2 : k, sign = whole < 0 ? '−' : '', a = Math.abs(whole)
    out.push([k * step, halves && k % 2 ? `${sign}${a * 2 === 1 ? '' : a * 2}π/2` : `${sign}${a === 1 ? '' : a}π`])
  }
  return out
}

/** A tick label: big round numbers as 50k or 2M, so they fit under the axis. */
export function tick(v: number): string {
  for (const [n, unit] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']] as const)
    if (Math.abs(v) >= Math.max(1e4, n) && Number.isInteger(Number((v / n).toPrecision(12)) * 10)) return `${Number((v / n).toPrecision(3))}${unit}`
  return short(v)
}

/** A number short enough to read under a pointer. */
export const short = (v: number) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : String(Number(v.toPrecision(4))))
