import { isFunc, tokens } from './plot.ts'

// A plot's formula as TeX, so sin(x)/x is drawn as a fraction. It reads the text the way readFormula does, but never
// gives up: a formula that is still being typed is drawn as far as it goes, with a box where something is missing.

/**
 * `at` ties each drawn piece to its place in the text, for a cursor: data-a and data-b are where it starts and ends.
 * `edit` also shows what math leaves out but was typed: the brackets around a numerator, and the dot of a product.
 */
export type TexOptions = { at?: boolean; edit?: boolean }

type Kind = 'plain' | 'group' | 'add' | 'neg' | 'mul' | 'frac' | 'pow' | 'fn' | 'loose'
type Part = {
  tex: string; kind: Kind
  /** a pair of brackets, without them */ inner?: string
  /** a function's name and what follows, so a power can stand between them; or a minus and what it is before */ head?: string; tail?: string
  /** starts with a digit, so a product needs its dot */ digit?: boolean
  /** ends with a sum, which would swallow what comes next */ open?: boolean
  /** a plain whole number */ whole?: boolean
}

const HEADS: Record<string, string> = {
  asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', sign: '\\operatorname{sgn}', round: '\\operatorname{round}', log: '\\log_{10}', log2: '\\log_{2}',
  ...Object.fromEntries(['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'ln', 'cot'].map(n => [n, `\\${n}`])),
}
const WRAPS: Record<string, [string, string]> = { abs: ['|', '|'], floor: ['\\lfloor', '\\rfloor'], ceil: ['\\lceil', '\\rceil'] }
const GREEK: Record<string, string> = { pi: '\\pi', tau: '\\tau' }
const plainText = (s: string) => [...s].map(c => (/[a-z0-9 ]/i.test(c) ? c : `\\char"${c.codePointAt(0)!.toString(16).toUpperCase()} `)).join('')
const wrap = (t: string) => `\\left(${t}\\right)`

export function toTex(text: string, o: TexOptions = {}): string {
  const toks = tokens(text)
  let i = 0
  const isOp = (v: string) => toks[i]?.t === 'op' && toks[i]!.v === v
  const at = (a: number, b: number, tex: string, leaf = true) => (o.at ? `{\\htmlData{a=${a},b=${b}${leaf ? ',leaf=1' : ''}}{${tex}}}` : tex)
  /** Where the next piece would be typed. */
  const here = () => (i > 0 ? toks[i - 1]!.b : 0)
  const slot = (p = here()): Part => ({ kind: 'plain', tex: o.at ? `\\htmlClass{slot}{\\htmlData{a=${p},b=${p}}{\\phantom{0}}}` : '\\square' })
  const op = (tex: string, cls = 'mathbin') => { const t = toks[i++]!; return `\\${cls}{${at(t.a, t.b, tex)}}` }
  const ghost = (p: number, c: string) => `\\htmlClass{ghost}{${at(p, p + 1, c)}}`
  /** What a fraction bar or a raised power already holds together needs no brackets. */
  const bare = (p: Part) => (p.kind === 'group' ? p.inner! : p.tex)

  const sum = (): Part => {
    let left = product()
    while (isOp('+') || isOp('-')) {
      const sign = op(String(toks[i]!.v)), right = product()
      left = { kind: 'add', tex: `${left.tex}${sign}${right.kind === 'neg' ? wrap(right.tex) : right.tex}`, digit: left.digit, open: right.open }
    }
    return left
  }
  const startsFactor = () => { const t = toks[i]; return !!t && (t.t === 'num' || t.t === 'name' || (t.t === 'op' && t.v === '(')) }
  const product = (): Part => {
    let left = unary()
    for (;;) {
      if (isOp('/')) {
        i++
        const right = unary()
        // -a/b is drawn with the minus in front of the line.
        left = left.kind === 'neg' ? neg(left.head!, { kind: 'frac', tex: `\\frac{${left.tail}}{${bare(right)}}` }) : { kind: 'frac', tex: `\\frac{${bare(left)}}{${bare(right)}}` }
      } else if (isOp('*') || startsFactor()) {
        const typed = isOp('*') ? op('\\cdot') : '', right = typed ? unary() : power()
        const join = right.digit ? typed || '\\cdot ' : o.edit && typed ? typed : left.kind === 'fn' || right.open ? '\\,' : ''
        left = { kind: 'mul', tex: `${left.open ? wrap(left.tex) : left.tex}${join}${right.kind === 'neg' ? wrap(right.tex) : right.tex}`, digit: left.digit, open: right.open }
      } else return left
    }
  }
  const neg = (sign: string, p: Part): Part => ({ kind: 'neg', tex: sign + p.tex, head: sign, tail: bare(p), open: p.open })
  const unary = (): Part => {
    if (!isOp('-') && !isOp('+')) return power()
    const sign = op(String(toks[i]!.v), 'mathord'), p = unary()
    return neg(sign, p)
  }
  const power = (): Part => {
    const base = atom()
    if (!isOp('^')) return base
    i++
    const ex = unary(), up = `^{${bare(ex)}}`
    if (base.kind === 'fn' && base.head && ex.whole) return { kind: 'fn', tex: `${base.head}${up}${base.tail}` }
    return { kind: 'pow', tex: `${base.kind === 'fn' || base.kind === 'loose' ? wrap(base.tex) : base.tex}${up}`, digit: base.digit }
  }
  /** What is between brackets, from "(" on. `b` is where they close. */
  const args = (): { list: Part[]; b: number; closed: boolean } => {
    i++
    const list = [isOp(')') ? slot() : sum()]
    while (isOp(',')) { i++; list.push(sum()) }
    const closed = isOp(')')
    if (closed) i++
    return { list, b: here(), closed }
  }
  const series = (name: string, a: number): Part => {
    const { list, b } = args(), [k, from, to, body] = [0, 1, 2, 3].map(n => list[n] ?? slot(b)) as [Part, Part, Part, Part]
    const rest = list.slice(4).map(p => `,${p.tex}`).join('')
    return { kind: 'loose', open: true, tex: at(a, b, `\\${name}\\limits_{${k.tex}=${from.tex}}^{${to.tex}}${body.kind === 'add' || body.kind === 'neg' ? wrap(body.tex) : body.tex}${rest}`, false) }
  }
  const atom = (): Part => {
    const t = toks[i]
    if (!t || t.t === 'bad') return slot()
    if (t.t === 'num') {
      i++
      const s = text.slice(t.a, t.b), sci = /^(.+)e\+?(-?\d+)$/i.exec(s)
      if (sci && !o.at) return { kind: 'loose', tex: `${sci[1]}\\cdot 10^{${sci[2]}}`, digit: true }
      return { kind: 'plain', tex: at(t.a, t.b, sci ? `\\mathrm{${s.replace(/[+-]/, '{$&}')}}` : /^\d/.test(s) || s[0] === '.' ? s : String(t.v)), digit: true, whole: /^\d+$/.test(s) || t.b - t.a === 1 }
    }
    if (t.t === 'op') {
      if (t.v === '(') {
        const { list, b, closed } = args(), inner = list.map(p => p.tex).join(',')
        return { kind: 'group', inner: o.edit ? `${ghost(t.a, '(')}${inner}${closed ? ghost(b - 1, ')') : ''}` : inner, tex: at(t.a, b, `\\left(${inner}\\right${closed ? ')' : '.'}`, false) }
      }
      if (t.v === '|') {
        i++
        const p = sum(), closed = isOp('|')
        if (closed) i++
        return { kind: 'plain', tex: at(t.a, here(), `\\left|${p.tex}\\right${closed ? '|' : '.'}`, false) }
      }
      return slot()
    }
    i++
    const name = t.v, call = isOp('(')
    if (call && (name === 'sum' || name === 'prod')) return series(name, t.a)
    if (call && isFunc(name)) {
      const from = toks[i]!.a, { list, b, closed } = args(), inner = list.map(p => p.tex).join(','), one = list[0]!
      if (name === 'sqrt') return { kind: 'loose', tex: at(t.a, b, `\\sqrt{${inner}}`, false) }
      if (name === 'exp') return { kind: 'loose', tex: at(t.a, b, `e^{${inner}}`, false) }
      if (name === 'fact') return { kind: 'loose', digit: one.digit, tex: at(t.a, b, `${list.length === 1 && one.kind === 'plain' ? inner : wrap(inner)}!`, false) }
      const w = WRAPS[name]
      if (w) return { kind: 'plain', tex: at(t.a, b, `\\left${w[0]} ${inner}\\right${closed ? w[1] : '.'}`, false) }
      const head = `\\mathop{${at(t.a, t.b, HEADS[name] ?? `\\operatorname{${name}}`)}}\\nolimits `, tail = '\\mathopen{}' + at(from, b, `\\left(${inner}\\right${closed ? ')' : '.'}`, false)
      return { kind: 'fn', tex: head + tail, head, tail }
    }
    return { kind: 'plain', tex: at(t.a, t.b, GREEK[name] ?? (name.length === 1 && name !== '_' ? name : `\\mathrm{${plainText(name)}}`)) }
  }

  if (!toks.length) return ''
  let out = ''
  while (i < toks.length) {
    const from = i, p = toks[i]!.t === 'bad' || isOp(')') || isOp(',') ? null : sum()
    if (p) out += p.tex
    // What doesn't belong here is still shown.
    if (i < toks.length && (i === from || !p || toks[i]!.t === 'bad' || isOp(')') || isOp(','))) { const t = toks[i++]!; out += at(t.a, t.b, `\\text{${plainText(text.slice(t.a, t.b))}}`) }
  }
  return out
}

/** A number or a mark of an axis as TeX: -2π, π/2, 1.5e+7. */
export function markTex(s: string): string {
  const half = /^([−-]?)(\d*π)\/2$/.exec(s), pi = (t: string) => t.replace('−', '-').replace('π', '\\pi ')
  if (half) return `${half[1] ? '-' : ''}\\frac{${pi(half[2]!)}}{2}`
  const sci = /^(-?[\d.]+)e\+?(-?\d+)$/.exec(s)
  if (sci) return `${Number(sci[1]) === 1 ? '' : `${Number(sci[1])}\\cdot `}10^{${sci[2]}}`
  return /[kMB]$/.test(s) ? `${pi(s.slice(0, -1))}\\mathrm{${s.at(-1)}}` : pi(s)
}
