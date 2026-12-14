import { calc, COMMANDS, gcd, isqrt } from './calc.ts'
import type { CalcResult } from './calc.ts'

// Arithmetic as people type it. Whole numbers stay exact at any size; everything else is a double.

type Val = bigint | number
export type Answer = CalcResult & { /** the number by itself, to go on calculating with */ raw?: string }
export type Outcome = Answer | { error: string }
export type Options = { /** angles in degrees */ deg?: boolean; /** what `ans` stands for */ ans?: string }

class Wrong extends Error {}
/** Words for a sum that isn't finished yet, as opposed to one that can't work. */
const UNFINISHED = 'Finish the calculation'
const wrong = (why: string): never => { throw new Wrong(why) }

const MOST_BITS = 14_000n
const big = (v: Val): bigint | null => (typeof v === 'bigint' ? v : Number.isSafeInteger(v) ? BigInt(v) : null)
const num = (v: Val) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : wrong('Too big to work with')
}
/** Whole results go back to being exact. */
const tidy = (v: number): Val => (Number.isNaN(v) ? wrong('That has no real answer') : !Number.isFinite(v) ? wrong('Too big to show') : Number.isSafeInteger(v) ? BigInt(v) : v)
const bitsIn = (v: bigint) => BigInt((v < 0n ? -v : v).toString(2).length)
const whole = (v: Val, what: string): bigint => big(v) ?? wrong(`${what} needs whole numbers`)
const floorDiv = (a: bigint, b: bigint) => { const q = a / b; return a % b && (a < 0n) !== (b < 0n) ? q - 1n : q }

function power(a: Val, b: Val): Val {
  const x = big(a), y = big(b)
  if (x !== null && y !== null && y >= 0n) {
    if (x === 0n || x === 1n || x === -1n) return x ** (y > 1n ? 2n - (y & 1n) : y)
    return bitsIn(x) * y <= MOST_BITS ? x ** y : wrong('Too big to show. Use pow a b m for a remainder')
  }
  if (x === 0n) return wrong("Can't divide by zero")
  return tidy(num(a) ** num(b))
}
function factorial(v: Val): Val {
  const n = whole(v, 'A factorial')
  if (n < 0n) return wrong('Factorials start at 0')
  if (n > 1400n) return wrong('Too big to show. Use fact n m for a remainder')
  let r = 1n
  for (let i = 2n; i <= n; i++) r *= i
  return r
}

const NAMES: Record<string, number> = { pi: Math.PI, π: Math.PI, tau: 2 * Math.PI, e: Math.E }
const WORDS = ['mod', 'and', 'or', 'xor']
const near0 = (v: number) => (Math.abs(v) < 1e-15 ? 0 : v)
/** One-argument functions on doubles. `turn` converts the angle in, `back` converts it out. */
const ONE: Record<string, (x: number, deg: boolean) => number> = {
  sin: (x, d) => near0(Math.sin(d ? ((x % 360) * Math.PI) / 180 : x)),
  cos: (x, d) => near0(Math.cos(d ? ((x % 360) * Math.PI) / 180 : x)),
  tan: (x, d) => { const a = d ? ((x % 360) * Math.PI) / 180 : x; return near0(Math.cos(a)) ? near0(Math.tan(a)) : wrong("tan isn't defined there") },
  asin: (x, d) => Math.asin(x) * (d ? 180 / Math.PI : 1),
  acos: (x, d) => Math.acos(x) * (d ? 180 / Math.PI : 1),
  atan: (x, d) => Math.atan(x) * (d ? 180 / Math.PI : 1),
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  exp: Math.exp,
  cbrt: Math.cbrt,
}
/** Logarithms also take whole numbers too large for a double. */
function log(v: Val, base: 'e' | 2 | 10): number {
  const of = base === 2 ? Math.log2 : base === 10 ? Math.log10 : Math.log
  if (v <= 0) return wrong('Logarithms need a number above 0')
  if (typeof v === 'number') return of(v)
  const shift = bitsIn(v) - 53n
  return shift <= 0n ? of(Number(v)) : of(Number(v >> shift)) + Number(shift) * of(2)
}
const FUNCTIONS = new Set([...Object.keys(ONE), 'sqrt', 'ln', 'log', 'log2', 'log10', 'abs', 'floor', 'ceil', 'round', 'min', 'max', 'gcd', 'lcm', 'hypot', 'atan2', 'pow', 'fact', 'mod', 'root'])

type Tok = { t: 'num'; v: Val } | { t: 'name' | 'op'; v: string }
function tokens(src: string): Tok[] {
  const out: Tok[] = []
  const re = /\s+|0x[\da-f]+|0b[01]+|(\d+\.?\d*|\.\d+)(?:e([+-]?\d+))?|(log10|log2|atan2|[a-z]+|π)|(\/\/|<<|>>|[-+*/%^!(),&|√])|(.)/gu
  for (const m of src.matchAll(re)) {
    if (/^\s/.test(m[0])) continue
    if (/^0[xb]/.test(m[0])) out.push({ t: 'num', v: BigInt(m[0]) })
    else if (m[1]) {
      // 1.5e3 is a whole number, so it is read digit by digit instead of as a double.
      const [int = '', frac = ''] = m[1].split('.'), exp = Number(m[2] ?? 0), places = exp - frac.length
      if (exp > 4000) wrong('Too big to show')
      out.push({ t: 'num', v: places >= 0 ? BigInt((int + frac || '0') + '0'.repeat(places)) : tidy(Number(m[0])) })
    } else if (m[3]) out.push({ t: 'name', v: m[3] })
    else if (m[4]) out.push({ t: 'op', v: m[4] })
    else wrong(m[5] === '.' ? UNFINISHED : `Can't read “${m[5]}”`)
  }
  return out
}

class Reader {
  toks: Tok[]
  at = 0
  deg: boolean
  ans: Val | null
  depth = 0
  /** what the last inexact step gives when rounded down, worked out exactly */
  down: { of: Val; floor: bigint } | null = null
  /** the last remainder of something negative, which C++ gives differently */
  rest: { of: Val; cpp: bigint } | null = null
  constructor(toks: Tok[], deg: boolean, ans: Val | null) { this.toks = toks; this.deg = deg; this.ans = ans }
  peek() { return this.toks[this.at] }
  is(...v: string[]) { const t = this.peek(); return !!t && t.t !== 'num' && v.includes(t.v) }
  take(...v: string[]): string | null { const t = this.peek(); if (!this.is(...v)) return null; this.at++; return t!.v as string }

  all(): Val {
    const v = this.bits()
    const t = this.peek()
    if (!t) return v
    return wrong(t.v === ')' ? 'There is a ) too many' : t.v === ',' ? 'Write numbers without commas' : `Didn't expect “${t.v}” there`)
  }
  /** or, xor, and, then shifts: loosest first, as in C++. */
  bits(level = 0): Val {
    if (++this.depth > 400) return wrong('Too many brackets')
    const ops = [['|', 'or'], ['xor'], ['&', 'and'], ['<<', '>>']][level]
    if (!ops) { const v = this.sum(); this.depth--; return v }
    let a = this.bits(level + 1)
    for (let op; (op = this.take(...ops)); ) {
      const x = whole(a, op), y = whole(this.bits(level + 1), op)
      if (level === 3) {
        if (y < 0n || y > 10_000n) wrong('Shift by 0 or more')
        a = op === '<<' ? x << y : x >> y
      } else a = level === 0 ? x | y : level === 1 ? x ^ y : x & y
    }
    this.depth--
    return a
  }
  sum(): Val {
    let a = this.product()
    for (let op; (op = this.take('+', '-')); ) {
      const b = this.product(), x = big(a), y = big(b)
      a = x !== null && y !== null ? (op === '+' ? x + y : x - y) : tidy(op === '+' ? num(a) + num(b) : num(a) - num(b))
    }
    return a
  }
  times(a: Val, b: Val): Val {
    const x = big(a), y = big(b)
    return x !== null && y !== null ? x * y : tidy(num(a) * num(b))
  }
  product(): Val {
    let a = this.signed()
    for (;;) {
      const op = this.take('*', '/', '//', '%', 'mod')
      if (!op) {
        // 2pi, 3(4 + 5) and (1 + 2)(3 + 4)
        if (!this.starts(true)) return a
        a = this.times(a, this.raised())
        continue
      }
      const b = this.signed(), x = big(a), y = big(b)
      if (op === '*') { a = this.times(a, b); continue }
      if (b === 0n) return wrong(op === '%' || op === 'mod' ? 'No remainder when dividing by zero' : "Can't divide by zero")
      const exact = x !== null && y !== null
      if (op === '/') {
        if (exact && x % y === 0n) a = x / y
        else { a = tidy(num(a) / num(b)); if (exact) this.down = { of: a, floor: floorDiv(x, y) } }
      } else if (op === '//') a = exact ? floorDiv(x, y) : tidy(Math.floor(num(a) / num(b)))
      else if (exact) { a = x - y * floorDiv(x, y); if (x < 0n || y < 0n) this.rest = { of: a, cpp: x % y } }
      else { const p = num(a), q = num(b); a = tidy(p - q * Math.floor(p / q)) }
    }
  }
  /** Whether what follows can be multiplied without a sign in between. */
  starts(functions: boolean): boolean {
    const t = this.peek()
    if (!t) return false
    // Two numbers side by side are more likely a missing sign than a product.
    if (t.t === 'num') return false
    return t.t === 'op' ? t.v === '(' || (functions && t.v === '√') : !WORDS.includes(t.v) && (functions || !FUNCTIONS.has(t.v))
  }
  signed(): Val {
    if (this.take('-')) { const v = this.signed(); return typeof v === 'bigint' ? -v : tidy(-v) }
    if (this.take('+')) return this.signed()
    return this.raised()
  }
  raised(): Val {
    const a = this.factorials()
    return this.take('^') ? power(a, this.signed()) : a
  }
  factorials(): Val {
    let v = this.one()
    while (this.take('!')) v = factorial(v)
    return v
  }
  one(): Val {
    const t = this.peek()
    if (!t) return wrong(UNFINISHED)
    this.at++
    if (t.t === 'num') return t.v
    if (t.v === '(') { const v = this.bits(); return this.close(v) }
    if (t.v === '√') return this.sqrt(this.argument())
    if (t.t === 'op') return wrong(`Something is missing before “${t.v}”`)
    if (t.v === 'ans') return this.ans ?? wrong('There is no answer to use yet')
    if (FUNCTIONS.has(t.v)) return this.call(t.v)
    if (COMMANDS.has(t.v) && this.is('(')) return this.command(t.v)
    return NAMES[t.v] ?? wrong(`Don't know “${t.v}”`)
  }
  /** Closing brackets at the very end can be left out. */
  close<T>(v: T): T { if (!this.take(')') && this.peek()) wrong('A ) is missing'); return v }
  /** sin 30 and sin 2pi, without brackets. Stops before another function, so sin x cos x is a product. */
  argument(): Val {
    if (this.take('-')) { const v = this.argument(); return typeof v === 'bigint' ? -v : -v }
    const open = this.is('(')
    let v = this.raised()
    while (!open && this.starts(false)) v = this.times(v, this.raised())
    return v
  }
  list(): Val[] {
    this.at++
    const args = [this.bits()]
    while (this.take(',')) args.push(this.bits())
    return this.close(args)
  }
  call(name: string): Val { return this.apply(name, this.is('(') ? this.list() : [this.argument()]) }
  /** A contest command in the middle of something longer, such as C(5, 2) * 2. */
  command(name: string): Val {
    const r = calc(`${name} ${this.list().map(v => whole(v, name)).join(' ')}`)
    return r && /^-?\d+$/.test(r.value) ? BigInt(r.value) : wrong(r ? r.value : `For example: ${COMMANDS.get(name)}`)
  }
  sqrt(v: Val): Val {
    if (v < 0) return wrong("Negative numbers don't have a real square root")
    const x = big(v)
    if (x === null) return tidy(Math.sqrt(num(v)))
    const floor = isqrt(x)
    if (floor * floor === x) return floor
    const root = x < 2n ** 1000n ? Math.sqrt(Number(x)) : wrong('Too big. Use isqrt for the whole part')
    this.down = { of: root, floor }
    return root
  }
  apply(name: string, a: Val[]): Val {
    const [x, y] = a as [Val, Val | undefined]
    const two = (): Val => (a.length === 2 ? y! : wrong(`${name} takes two numbers: ${name}(a, b)`))
    if (['min', 'max', 'gcd', 'lcm', 'hypot'].includes(name)) {
      if (a.length < 2) wrong(`${name} takes two or more numbers: ${name}(a, b)`)
      if (name === 'min' || name === 'max') return a.reduce((p, q) => ((name === 'min' ? q < p : q > p) ? q : p))
      if (name === 'hypot') return tidy(Math.hypot(...a.map(num)))
      const w = a.map(v => whole(v, name))
      return name === 'gcd' ? w.reduce(gcd) : w.reduce((p, q) => { const g = gcd(p, q); return g ? (p / g) * q : 0n })
    }
    if (name === 'atan2') return tidy(Math.atan2(num(x), num(two())) * (this.deg ? 180 / Math.PI : 1))
    if (name === 'pow') return power(x, two())
    if (name === 'mod') { const p = whole(x, 'mod'), q = whole(two(), 'mod'); return q ? p - q * floorDiv(p, q) : wrong('No remainder when dividing by zero') }
    // root(27, 3) is the cube root. Pow alone would give 2.9999999999999996 for some of these.
    if (name === 'root') {
      const n = num(two()), v = num(x), odd = n % 2 !== 0, r = v < 0 && odd ? -((-v) ** (1 / n)) : v ** (1 / n), near = Math.round(r)
      return tidy(near ** n === v ? near : r)
    }
    if (name === 'log' && a.length === 2) { const r = log(x, 'e') / log(y!, 'e'), near = Math.round(r); return tidy(Math.abs(r - near) < 1e-13 * Math.max(1, near) ? near : r) }
    if (a.length !== 1) return wrong(`${name} takes one number`)
    switch (name) {
      case 'sqrt': return this.sqrt(x)
      case 'fact': return factorial(x)
      case 'ln': return tidy(log(x, 'e'))
      case 'log': case 'log10': return tidy(log(x, 10))
      case 'log2': return tidy(log(x, 2))
      case 'abs': return x < 0 ? (typeof x === 'bigint' ? -x : -x) : x
      case 'floor': case 'ceil': case 'round':
        if (typeof x === 'bigint') return x
        if (this.down?.of === x && name !== 'round') return name === 'floor' ? this.down.floor : this.down.floor + 1n
        return tidy(Math[name](x))
      default: return tidy(ONE[name]!(num(x), this.deg))
    }
  }
}

/** Thirteen digits hide the noise at the end of a double, so 0.1 + 0.2 is 0.3. */
export function show(v: Val): string {
  if (typeof v === 'bigint') return `${v}`
  const size = Math.abs(v)
  if (size >= 1e15 || size < 1e-6) return v.toExponential(12).replace(/\.?0+e/, 'e').replace('e+', 'e')
  return `${Number(v.toPrecision(13))}`
}
function about(v: Val, r: Reader): string {
  if (typeof v !== 'bigint') {
    // Shown as whole, but off by the last digit of a double: 45 degrees has a tangent of 0.9999999999999999.
    if (/^-?\d+$/.test(show(v))) return 'about'
    const floor = r.down?.of === v ? r.down.floor : Math.abs(v) < 2 ** 53 ? BigInt(Math.floor(v)) : null
    return floor === null ? 'about' : `rounds down to ${floor}`
  }
  const digits = `${v}`.replace('-', '').length
  const fits = v < 2n ** 31n && v >= -(2n ** 31n) ? 'fits 32-bit' : v < 2n ** 63n && v >= -(2n ** 63n) ? 'fits 64-bit, overflows 32-bit' : `overflows 64-bit, ${digits} digits`
  return r.rest && r.rest.of === v && r.rest.cpp !== v ? `${fits}. C++ gives ${r.rest.cpp}` : fits
}

const clean = (q: string) => q.trim().replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\*\*/g, '^')

/** Works out an expression, or one of the contest commands such as `inv 3 998244353`. */
export function evaluate(q: string, { deg = false, ans }: Options = {}): Outcome {
  let s = clean(q)
  if (!s) return { error: UNFINISHED }
  // Commands also work written as calls: C(50, 25).
  const call = /^([a-z]+)\s*\(([^()]*)\)$/i.exec(s), word = (call?.[1] ?? /^[a-z]+(?=\s)/i.exec(s)?.[0] ?? '').toLowerCase()
  // root(27, 3) is a cube root; only root 7 asks for a primitive root.
  const known = COMMANDS.has(word) && !(word === 'root' && call?.[2]!.includes(','))
  if (known) {
    const full = (ans === undefined ? s : s.replace(/\bans\b/gi, ans))
    const r = calc(call ? `${word} ${full.slice(full.indexOf('(') + 1, -1).replace(/\s+/g, '').replace(/,/g, ' ')}` : full)
    if (r) return { ...r, ...(/^-?\d+$/.test(r.value) ? { raw: r.value } : {}) }
  }
  if (/^[-\d,.\s+*/]+$/.test(s)) s = s.replace(/\b\d{1,3}(,\d{3})+\b/g, n => n.replace(/,/g, ''))
  try {
    const saved = ans === undefined ? null : new Reader(tokens(ans.toLowerCase()), false, null).all()
    const r = new Reader(tokens(s.toLowerCase()), deg, saved), v = r.all()
    const value = show(v)
    if (value.length > 4300) return { error: 'Too big to show' }
    return { value, detail: about(v, r), raw: typeof v === 'bigint' ? `${v}` : String(v) }
  } catch (e) {
    if (!(e instanceof Wrong)) return { error: 'Too big to work with' }
    return { error: known && !FUNCTIONS.has(word) ? `For example: ${COMMANDS.get(word)}` : e.message }
  }
}

/** For a box that also takes other words: an answer only when the text is clearly a calculation. */
export function quick(q: string): Answer | null {
  const s = clean(q).toLowerCase(), first = /^[a-z]+(?:10|2)?(?=[\s(\d])/.exec(s)?.[0] ?? ''
  if (!/\d|\bpi\b/.test(s) || !(COMMANDS.has(first) || FUNCTIONS.has(first) || /[-+*/^%!√]|\d\s*(mod|and|or|xor|<<|>>|&|\|)\s*\d|\d\s*pi\b|\de\d/.test(s))) return null
  const r = evaluate(q)
  return 'error' in r ? null : r
}
