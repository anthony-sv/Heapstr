// Reads constraints the way people paste them: LaTeX, unicode, or flattened text
// where "2·10^5" has lost its superscript and reads "2·105".

export type Env = Record<string, bigint>
export type Range = { name: string; raw: string; lo: string; hi: string; loStrict: boolean; hiStrict: boolean }
export type Constraints = {
  ranges: Range[]
  /** left must be <= right (or < when strict) */
  orders: { a: string; b: string; strict: boolean }[]
  distinct: [string, string][]
  /** limits on expressions such as n*m */
  products: { expr: string; hi: string }[]
  /** "sum of n over all test cases" */
  sums: { name: string; hi: string }[]
  /** "n is even", "a_i are odd", "an even integer n" */
  parity: { name: string; odd: boolean }[]
  notes: string[]
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const SUB = '₀₁₂₃₄₅₆₇₈₉'

export function normalize(text: string): string {
  return text
    .replace(/[\u{1d400}-\u{1d7ff}]/gu, c => c.normalize('NFKC')) // math italic letters
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, s => '^' + [...s].map(c => SUP.indexOf(c)).join(''))
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, c => '_' + SUB.indexOf(c))
    .replace(/ᵢ/g, '_i').replace(/ⱼ/g, '_j')
    .replace(/\\(leq?|leqslant)(?![a-z])|⩽|<=/g, '≤')
    .replace(/\\(neq?)(?![a-z])|!=/g, '≠')
    .replace(/\\lt(?![a-z])/g, '<')
    .replace(/\\(cdot|times)(?![a-z])|[·⋅×∙]/g, '*')
    .replace(/\\(left|right|,|;|:|!|quad)/g, ' ')
    .replace(/\\[lr]?vert(?![a-z])/g, '|')
    .replace(/[−–]/g, '-')
    .replace(/\{,\}/g, ',')
    .replace(/\$/g, ' ')
    .replace(/\\(?:text|mathrm|mathit|mathbf|textbf|boldsymbol|textit|mathtt|texttt|mathsf|textsf)\{([^}]*)\}/g, '$1')
    .replace(/\^\{([^}]*)\}/g, '^($1)')
    .replace(/_\{([^}]*)\}/g, (_, s: string) => '_' + s.replace(/[^\w]/g, ''))
    .replace(/\b\d{1,3}(,\d{3})+\b/g, s => s.replace(/,/g, ''))
}

/** a_i, ai and a_ij all describe the elements of `a`. */
export function baseName(name: string): string {
  const u = name.indexOf('_')
  // a_i and b_{ij} are elements of a and b; s_x and e_y are names of their own, such as coordinates.
  if (u > 0) return /^\{?([ijk]{1,2}|\d+)\}?$/.test(name.slice(u + 1)) ? name.slice(0, u) : name
  return /^[A-Za-z](i|j|ij)$/.test(name) ? name[0]! : name
}
export const isSubscripted = (raw: string) => baseName(raw) !== raw

type Tok = { t: 'num' | 'id' | 'op' | 'rel' | 'other'; v: string }

function tokenize(src: string, notes: string[]): Tok[] {
  const out: Tok[] = []
  const re = /\s+|(\d+(?:e\d+)?)|(\|[A-Za-z]\w*\|)|([A-Za-z]+(?:_\w+)?)|([≤<≠])|([-+*/^(),])|(.)/gu
  for (const m of src.matchAll(re)) {
    // A line break ends an expression, so "10^5\n-10^9 ≤ a" is not a subtraction.
    // Formulas that were wrapped around an operator still join up.
    if (m[0].includes('\n') && !['rel', 'op'].includes(out.at(-1)?.t ?? 'op') && !/^[≤<≠+*/^),]/.test(src.slice(m.index + m[0].length))) {
      out.push({ t: 'other', v: '\n' })
      continue
    }
    if (m[1]) {
      let v = m[1]
      const flat = /^10([1-9]|1[0-8])$/.exec(v)
      const next = src.slice(m.index + v.length).trimStart()[0]
      if (flat && next !== '^' && out.at(-1)?.v !== '^') {
        notes.push(`Read ${v} as 10^${flat[1]}`)
        v = `1e${flat[1]}`
      }
      out.push({ t: 'num', v })
    } else if (m[2] || m[3]) out.push({ t: 'id', v: (m[2] ?? m[3])! })
    else if (m[4]) out.push({ t: 'rel', v: m[4] })
    else if (m[5]) out.push({ t: 'op', v: m[5] })
    else if (m[6]) out.push({ t: 'other', v: m[6] })
  }
  return out
}

/** Recursive descent over tokens. `lookup` returning null means "just parse". */
class Expr {
  toks: Tok[]
  p: number
  env: Env | null
  constructor(toks: Tok[], p: number, env: Env | null) { this.toks = toks; this.p = p; this.env = env }
  peek() { return this.toks[this.p] }
  is(v: string) { const t = this.peek(); return t?.t === 'op' && t.v === v }
  sum(): bigint {
    let a = this.product()
    while (this.is('+') || this.is('-')) {
      const save = this.p
      const plus = this.toks[this.p++]!.v === '+'
      try { const b = this.product(); a = plus ? a + b : a - b } catch (e) {
        if (this.env) throw e
        this.p = save; break
      }
    }
    return a
  }
  product(): bigint {
    let a = this.power()
    for (;;) {
      if (this.is('*')) { this.p++; a *= this.power() }
      else if (this.is('/')) { this.p++; const b = this.power(); a = b === 0n ? a : a / b }
      else if (this.is('(')) {
        const save = this.p
        try { a *= this.power() } catch { this.p = save; return a }
      } else if (this.peek()?.t === 'id' && this.toks[this.p - 1]?.t === 'num' && this.peek()!.v.length === 1) a *= this.power()
      else return a
    }
  }
  power(): bigint {
    const a = this.atom()
    if (!this.is('^')) return a
    this.p++
    const b = this.atom()
    if (b < 0n || b > 4096n) throw new Error('exponent out of range')
    return a ** b
  }
  atom(): bigint {
    const t = this.peek()
    if (!t) throw new Error('unexpected end')
    this.p++
    if (t.t === 'num') {
      const [m, e] = t.v.split('e')
      if (e && Number(e) > 4096) throw new Error('number too large')
      return BigInt(m!) * 10n ** BigInt(e ?? 0)
    }
    if (t.t === 'id') {
      if (!this.env) return 1n
      const v = this.env[t.v] ?? this.env[baseName(t.v)]
      if (v === undefined) throw new Error(`unknown value "${t.v}"`)
      return v
    }
    if (t.v === '-') return -this.power()
    if (t.v === '(') {
      const v = this.sum()
      if (!this.is(')')) throw new Error('expected )')
      this.p++
      return v
    }
    throw new Error(`unexpected "${t.v}"`)
  }
}

export function evalExpr(text: string, env: Env = {}): bigint {
  const toks = tokenize(normalize(text).replace(/\^\(/g, '^('), [])
  const e = new Expr(toks, 0, env)
  const v = e.sum()
  if (e.p !== toks.length) throw new Error(`unexpected "${toks[e.p]!.v}"`)
  return v
}

type Term = { text: string; id: string | null }

export function parseConstraints(text: string): Constraints {
  const c: Constraints = { ranges: [], orders: [], distinct: [], products: [], sums: [], parity: [], notes: [] }
  const toks = tokenize(normalize(text), c.notes)
  c.notes = [...new Set(c.notes)]

  const term = (p: number): [Term, number] | null => {
    const e = new Expr(toks, p, null)
    try { e.sum() } catch { return null }
    const part = toks.slice(p, e.p)
    return [{ text: part.map(t => t.v).join(''), id: part.length === 1 && part[0]!.t === 'id' ? part[0]!.v : null }, e.p]
  }
  // "n, m" is a list; "10^5, 1 ≤ m" is the end of one chain and the start of another.
  const list = (p: number): [Term[], number] | null => {
    const first = term(p)
    if (!first) return null
    const items = [first[0]]
    let q = first[1]
    while (first[0].id && toks[q]?.v === ',') {
      const next = term(q + 1)
      if (!next?.[0].id) break
      items.push(next[0]); q = next[1]
    }
    return [items, q]
  }

  let p = 0
  while (p < toks.length) {
    const start = list(p)
    if (!start || toks[start[1]]?.t !== 'rel') { p++; continue }
    const groups = [start[0]]
    const rels: string[] = []
    let q = start[1]
    while (toks[q]?.t === 'rel') {
      const next = list(q + 1)
      if (!next) break
      rels.push(toks[q]!.v); groups.push(next[0]); q = next[1]
    }
    if (!rels.length) { p++; continue }
    p = q
    if (rels.includes('≠')) {
      const a = groups[0]![0]!.id, b = groups[1]![0]!.id
      if (a && b) c.distinct.push([baseName(a), baseName(b)])
      continue
    }
    const first = groups[0]!, last = groups.at(-1)!
    const lo = first.length === 1 && groups.length > 2 ? first[0]!.text : null
    const end = groups.length - 1
    for (let g = lo === null ? 0 : 1; g < end; g++) {
      for (const t of groups[g]!) {
        if (!t.id) { if (/[A-Za-z]/.test(t.text)) c.products.push({ expr: t.text, hi: last[0]!.text }); continue }
        c.ranges.push({
          name: baseName(t.id), raw: t.id, lo: lo ?? '1', hi: last[0]!.text,
          loStrict: lo !== null && g === 1 && rels[0] === '<', hiStrict: g === end - 1 && rels[end - 1] === '<',
        })
      }
      if (g + 1 < end) for (const a of groups[g]!) for (const b of groups[g + 1]!)
        if (a.id && b.id) c.orders.push({ a: baseName(a.id), b: baseName(b.id), strict: rels[g] === '<' })
    }
  }

  const sumRe = /sum\s+of\s+(?:all\s+)?(?:the\s+)?(?:values\s+of\s+)?([A-Za-z])\b[^.]*?(?:exceed|at most|≤|bounded by)\s*((?:\d+(?:e\d+)?)(?:\s*\*\s*\d+)?(?:\^\(?\d+\)?)?)/gi
  for (const m of normalize(text).matchAll(sumRe)) {
    const t = tokenize(m[2]!, c.notes)
    c.sums.push({ name: m[1]!, hi: t.map(x => x.v).join('') })
  }
  const name = String.raw`([A-Za-z](?:_\{?\w+\}?|\w*))`
  const parity = [
    // "if n is odd, print -1" is a case to handle, not a promise about the input.
    new RegExp(String.raw`(?<!\b(?:if|when|whether|unless)\s+)\b${name}\s+(?:is|are)\s+(?:always\s+|all\s+)?(even|odd)\b`, 'gi'),
    new RegExp(String.raw`\b(even|odd)\s+(?:positive\s+|non-negative\s+|negative\s+)?(?:integers?|numbers?|values?)\s+${name}`, 'gi'),
  ]
  for (const [i, re] of parity.entries()) for (const m of text.matchAll(re)) {
    const [id, word] = i === 0 ? [m[1]!, m[2]!] : [m[2]!, m[1]!]
    const n = baseName(id)
    if (!c.parity.some(x => x.name === n)) c.parity.push({ name: n, odd: word.toLowerCase() === 'odd' })
  }
  c.notes = [...new Set(c.notes)]
  return c
}

/** Inclusive [lo, hi] for a name, or null when nothing is known or a bound can't be evaluated yet. */
export function rangeOf(c: Constraints, name: string, env: Env = {}): [bigint, bigint] | null {
  let out: [bigint, bigint] | null = null
  for (const r of c.ranges) {
    if (r.name !== name && r.raw !== name) continue
    try {
      const lo = evalExpr(r.lo, env) + (r.loStrict ? 1n : 0n)
      const hi = evalExpr(r.hi, env) - (r.hiStrict ? 1n : 0n)
      out = out ? [lo > out[0] ? lo : out[0], hi < out[1] ? hi : out[1]] : [lo, hi]
    } catch { /* depends on a value we don't have */ }
  }
  return out
}

/** Environment with every plain variable at its maximum; used by the hints. */
export function maxEnv(c: Constraints): Env {
  const env: Env = {}
  for (let pass = 0; pass < 3; pass++) for (const r of c.ranges) {
    const v = rangeOf(c, r.name, env)
    if (v) env[r.name] = v[1]
  }
  return env
}
