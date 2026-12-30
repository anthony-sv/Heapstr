import type { RbShape, Trace, TraceStep, Val, Vars } from './lesson.ts'
import type { Instrumented } from './instrument.ts'
import { quietAt } from './hints.ts'
import type { Hints } from './hints.ts'

/** A value as recorder.h writes it. Long arrays stop after the last value that differs from what they're filled with. */
type Raw =
  | Exclude<Val, { t: 'list' | 'rows' | 'queue' | 'set' }>
  | { t: 'list' | 'queue' | 'set'; v: string[]; n?: number; fill?: string; sorted?: boolean; rb?: RbShape }
  | { t: 'rows'; v: string[][]; n?: number; row?: string[]; wide?: number; fill?: string }
type RawStep = { line: number; vars: Record<string, Raw>; stack: string[]; out: number; main?: boolean; fold?: boolean; ran?: number | null; last?: boolean }
type End = { end: true; cut: boolean; dry: boolean; line: number; error: string | null; out: string }

const MOST = 64

/** How much of a long array to show: what is ever used, and at least as much as n says. */
function lengths(steps: RawStep[]): Map<string, { rows: number; cols: number }> {
  const sizes: Record<string, number> = {}
  for (const s of steps) for (const k of ['n', 'm']) {
    const v = s.vars[k]
    if (v?.t === 'scalar' && /^\d{1,2}$/.test(v.v) && +v.v < MOST) sizes[k] = Math.max(sizes[k] ?? 0, +v.v)
  }
  const seen = new Map<string, { rows: number; cols: number; max: number; wide: number; zero: boolean; zeroCol: boolean }>()
  for (const s of steps) for (const [k, v] of Object.entries(s.vars)) {
    if ((v.t !== 'list' && v.t !== 'queue' && v.t !== 'rows') || (v.n === undefined && (v.t !== 'rows' || v.wide === undefined))) continue
    const e = seen.get(k) ?? { rows: 0, cols: 0, max: v.n ?? MOST, wide: 0, zero: false, zeroCol: false }
    e.rows = Math.max(e.rows, v.v.length)
    if (v.t === 'rows') {
      e.wide = v.wide ?? e.wide
      for (const r of v.v) { e.cols = Math.max(e.cols, r.length); if (r.length && r[0] !== v.fill) e.zeroCol = true }
      if (v.v[0]?.length) e.zero = true
    } else if (v.v.length && v.v[0] !== v.fill) e.zero = true
    seen.set(k, e)
  }
  // Counting from 1 needs one place more than n.
  const least = (hint: number | undefined, zero: boolean) => (hint === undefined ? 0 : zero ? hint : hint + 1)
  return new Map([...seen].map(([k, e]) => [k, {
    rows: e.rows ? Math.min(MOST, e.max, Math.max(e.rows, least(sizes.n, e.zero))) : 0,
    cols: e.cols ? Math.min(MOST, e.wide || MOST, Math.max(e.cols, least(sizes.m ?? sizes.n, e.zeroCol))) : 0,
  }]))
}
const pad = <T,>(v: T[], n: number, fill: T): T[] => (v.length >= n ? v : [...v, ...Array<T>(n - v.length).fill(fill)])

function settleValue(v: Raw, to: { rows: number; cols: number } | undefined): Val | null {
  if (!to) return v as Val
  if (!to.rows) return null // a big array nothing is ever put in
  if (v.t === 'rows') {
    const row = (r: string[]) => (v.wide === undefined ? r : pad(r, to.cols, v.fill ?? ''))
    return { t: 'rows', v: (v.n === undefined ? v.v : pad(v.v, to.rows, v.row ?? [])).map(row) }
  }
  if (v.t === 'list' || v.t === 'queue') return { t: v.t, v: pad(v.v, to.rows, v.fill ?? '') }
  return v as Val
}

/** Names a count of tests usually goes by: main that only counts them down is just handing out the work. */
const TEST_COUNT = /^(t|tt|tc|tests?|testcases?|cases?|q|_+|i)$/i

/** Turns what a recorded C++ or C# program wrote into the same form the Python recorder gives. Null when it wrote nothing. */
export function readCppTrace(text: string, from: Pick<Instrumented, 'pointers' | 'reads'> & { quiet?: Hints['quiet'] }, input: string): Trace | null {
  let raw: RawStep[] = [], end: End | null = null
  for (const l of text.split('\n')) {
    if (!l) continue
    let x: RawStep | End
    try { x = JSON.parse(l) } catch { continue } // the last line, if it was stopped halfway
    if (!x || typeof x !== 'object') continue // something printed past the recorder
    if ('end' in x) end = x; else raw.push(x)
  }
  if (!raw.length && !end) return null
  // When main only reads the number of tests and calls another function, the recording is about that function.
  // Globals can be seen from main too, so what counts is whether main itself ever changes anything big.
  const called = raw.filter(s => !s.main), large = (s: RawStep) => Object.entries(s.vars).filter(([, v]) => v.t !== 'scalar')
  // Plain numbers count too, except a count of tests and what is read from the input: main that computes with numbers,
  // or structs of them, is doing the work itself. A step's variables are as they were before its line ran.
  const same = (a: Raw | undefined, b: Raw | undefined) => JSON.stringify(a) === JSON.stringify(b)
  /** A variable just declared, whose next change is a read: only a place to read into. */
  const readInto = (i: number, k: string) => {
    for (let j = i + 1; j + 1 < raw.length && raw[j]!.main && raw[j + 1]!.main; j++) if (!same(raw[j + 1]!.vars[k], raw[i + 1]!.vars[k])) return from.reads.includes(raw[j]!.line)
    return false
  }
  const own = (i: number) => {
    const s = raw[i]!, next = raw[i + 1]!
    if (from.reads.includes(s.line)) return false
    return Object.entries(next.vars).some(([k, v]) => v.t === 'scalar' && !TEST_COUNT.test(k) && !same(v, s.vars[k]) && (k in s.vars || !readInto(i, k)))
  }
  const idle = raw.every((s, i) => {
    const next = raw[i + 1]
    if (!next || (!s.main && !next.main)) return true
    // Lines a comment skips are getting ready for the work, not the work.
    if (s.main && quietAt(from.quiet, s.line)) return true
    if (s.main && next.main && own(i)) return false
    const was = large(s), now = large(next)
    // Going into a call or out of it, only what both can see says anything.
    return (s.main && next.main ? was.length === now.length : true) && now.every(([k, v]) => (k in s.vars ? JSON.stringify(v) === JSON.stringify(s.vars[k]) : !(s.main && next.main)))
  })
  if (called.length && idle) {
    const outer = called[0]!.stack[0], plain = outer?.endsWith('()') && called.every(s => s.stack[0] === outer)
    raw = [...called.map(s => (plain ? { ...s, stack: s.stack.slice(1) } : s)), { ...called.at(-1)!, line: 0, stack: [], out: raw.at(-1)!.out }]
  }
  const size = lengths(raw)
  const steps = raw.map((s): TraceStep => ({
    line: s.line, stack: s.stack, out: s.out, ...(s.fold ? { fold: true } : {}), ...(s.ran !== undefined ? { ran: s.ran } : {}), ...(s.last ? { last: true } : {}),
    vars: Object.fromEntries(Object.entries(s.vars).flatMap(([k, v]): [string, Val][] => { const x = settleValue(v, size.get(k)); return x ? [[k, x]] : [] })) as Vars,
  }))
  const empty = !!end?.dry && from.reads.length > 0 && !input.trim()
  const error = end?.error ? { line: end.line || null, text: end.error } : empty ? { line: from.reads[0]!, text: 'The program reads input, but the input is empty.' } : null
  return { pointers: from.pointers, steps, out: end?.out ?? '', error, cut: end?.cut ?? true, reads: from.reads }
}
