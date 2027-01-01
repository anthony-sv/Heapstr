import { baseName, evalExpr, isSubscripted, parseConstraints } from './constraints.ts'
import type { Constraints, Env } from './constraints.ts'

// The input shape is a small description of the input format. One description powers
// the test generator, the live whiteboard objects and the board -> test export.

export type Item =
  | { k: 'scalars'; names: string[] }
  | { k: 'array'; name: string; len: string; perm: boolean }
  | { k: 'matrix'; name: string; rows: string; cols: string }
  | { k: 'grid'; name: string; rows: string; cols: string; chars: string }
  | { k: 'str'; name: string; len: string | null; chars: string }
  | { k: 'graph'; name: string; n: string; m: string; tree: boolean; directed: boolean; connected: boolean; weight: string | null }
  | { k: 'parents'; name: string; n: string }
  | { k: 'rows'; name: string; count: string; fields: string[] }
export type Shape = { tests: string | null; items: Item[] }

export type Edge = [number, number, bigint?]
export type Val =
  | { k: 'num'; v: bigint }
  | { k: 'array'; v: bigint[] }
  | { k: 'matrix'; v: bigint[][]; fields?: string[] }
  | { k: 'grid'; v: string[] }
  | { k: 'str'; v: string }
  | { k: 'graph'; n: number; edges: Edge[]; directed: boolean }
export type Case = Record<string, Val>

export const SHAPE_HELP: [string, string][] = [
  ['tests t:', 'first line is the number of test cases'],
  ['n m', 'numbers on one line'],
  ['a[n]', 'array of n numbers'],
  ['perm p[n]', 'permutation of 1..n'],
  ['a[n][m]', 'matrix of numbers'],
  ['grid g[n][m] .#', 'character grid using . and #'],
  ['str s[n] a-z', 'word of n characters: a-z, ab, 01, a-zA-Z0-9...'],
  ['tree n', 'n−1 edges (add w for weights)'],
  ['graph n m', 'm edges; add connected, or w for weights'],
  ['digraph n m', 'm directed edges'],
  ['parents p[n]', 'parents of nodes 2..n'],
  ['rows q: l r', 'q lines, each with l and r'],
]

const LOWER = 'abcdefghijklmnopqrstuvwxyz'

/**
 * The letters a string or grid may use, as written in the format: listed one by one ("ab", ".#"),
 * as ranges ("a-z", "a-zA-Z0-9"), or as a regex-style class ("[a-c]"). A "-" at either end is itself.
 */
export function charSet(spec: string): string {
  const s = /^\[.+\]$/.test(spec) ? spec.slice(1, -1) : spec
  const kind = (ch: string) => (/[a-z]/.test(ch) ? 1 : /[A-Z]/.test(ch) ? 2 : /[0-9]/.test(ch) ? 3 : 0)
  const out: string[] = []
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!, b = s[i + 2]
    if (s[i + 1] === '-' && b && kind(a) && kind(a) === kind(b) && a < b) {
      for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) out.push(String.fromCharCode(c))
      i += 2
    } else out.push(a)
  }
  return [...new Set(out)].join('')
}

export function parseShape(text: string): Shape {
  const shape: Shape = { tests: null, items: [] }
  let edges = 0, rows = 0
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\/\/.*/, '').trim()
    if (!line) return
    const bad = (why: string) => new Error(`Line ${i + 1}: ${why}`)
    let m: RegExpExecArray | null
    if ((m = /^tests\s+([A-Za-z]\w*)\s*:?$/.exec(line))) {
      if (shape.items.length) throw bad('"tests" has to come first')
      shape.tests = m[1]!
    } else if ((m = /^(tree|graph|digraph)\s+(.+)$/.exec(line))) {
      const args = m[2]!.split(/\s+/)
      const connected = args.includes('connected')
      const rest = args.filter(a => a !== 'connected')
      const tree = m[1] === 'tree'
      if (rest.length < (tree ? 1 : 2)) throw bad(tree ? 'tree needs n' : `${m[1]} needs n and m`)
      const name = edges++ ? `edges${edges}` : 'edges'
      shape.items.push({
        k: 'graph', name, n: rest[0]!, m: tree ? `${rest[0]}-1` : rest[1]!, tree,
        directed: m[1] === 'digraph', connected: tree || connected, weight: rest[tree ? 1 : 2] ?? null,
      })
    } else if ((m = /^grid\s+([A-Za-z]\w*)\[([^\]]+)\]\[([^\]]+)\]\s*(\S+)?$/.exec(line)))
      shape.items.push({ k: 'grid', name: m[1]!, rows: m[2]!, cols: m[3]!, chars: charSet(m[4] ?? '.#') })
    else if ((m = /^str\s+([A-Za-z]\w*)(?:\[([^\]]+)\])?\s*(\S+)?$/.exec(line)))
      shape.items.push({ k: 'str', name: m[1]!, len: m[2] ?? null, chars: charSet(m[3] ?? LOWER) })
    else if ((m = /^parents\s+([A-Za-z]\w*)\[([^\]]+)\]$/.exec(line)))
      shape.items.push({ k: 'parents', name: m[1]!, n: m[2]! })
    else if ((m = /^rows\s+([^:]+):\s*(.+)$/.exec(line)))
      shape.items.push({ k: 'rows', name: rows++ ? `rows${rows}` : 'rows', count: m[1]!.trim(), fields: m[2]!.trim().split(/\s+/) })
    else if ((m = /^([A-Za-z]\w*)\[([^\]]+)\]\[([^\]]+)\]$/.exec(line)))
      shape.items.push({ k: 'matrix', name: m[1]!, rows: m[2]!, cols: m[3]! })
    else if ((m = /^(perm\s+)?([A-Za-z]\w*)\[([^\]]+)\]$/.exec(line)))
      shape.items.push({ k: 'array', name: m[2]!, len: m[3]!, perm: !!m[1] })
    else if (/^[A-Za-z]\w*(\s+[A-Za-z]\w*)*$/.test(line)) shape.items.push({ k: 'scalars', names: line.split(/\s+/) })
    else throw bad(`can't read "${line}"`)
  })
  return shape
}

/** The letters a string or grid may use, in words. */
function charsInWords(chars: string): string {
  if (chars === LOWER) return 'lowercase letters'
  if (chars === LOWER.toUpperCase()) return 'uppercase letters'
  // Runs such as a…z read as "a to z".
  const list: string[] = []
  for (let i = 0; i < chars.length;) {
    let j = i
    while (j + 1 < chars.length && chars.charCodeAt(j + 1) === chars.charCodeAt(j) + 1) j++
    if (j - i >= 2) { list.push(`${chars[i]} to ${chars[j]}`); i = j + 1 }
    else list.push(chars[i++] === ' ' ? 'space' : chars[i - 1]!)
  }
  return list.length === 1 ? (list[0]!.includes(' to ') ? list[0]! : `only ${list[0]}`) : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
}
const listed = (names: string[]) => (names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** The format read back in plain words, one entry per line of it, so it can be checked at a glance. */
export function describeShape(s: Shape): string[] {
  const out = s.tests ? [`${s.tests}: how many test cases there are. Each one is then:`] : []
  for (const it of s.items) {
    switch (it.k) {
      case 'scalars': out.push(it.names.length === 1 ? `${it.names[0]}: a number on its own line` : `${listed(it.names)}: numbers on one line`); break
      case 'array': out.push(it.perm ? `${it.name}: an order of the numbers 1 to ${it.len}, on one line` : `${it.name}: ${it.len} numbers on one line`); break
      case 'matrix': out.push(`${it.name}: ${it.rows} lines of ${it.cols} numbers`); break
      case 'grid': out.push(`${it.name}: ${it.rows} lines of ${it.cols} characters, using ${charsInWords(it.chars)}`); break
      case 'str': out.push(`${it.name}: a word${it.len ? ` of ${it.len} characters` : ''}, using ${charsInWords(it.chars)}`); break
      case 'graph': out.push(it.tree ? `A tree on ${it.n} nodes: ${it.n}−1 lines with two connected nodes${it.weight ? ' and a weight' : ''}`
        : `${it.m} ${it.directed ? 'one-way ' : ''}edges between ${it.n} nodes, one per line${it.weight ? ' with a weight' : ''}${it.connected ? '; all connected' : ''}`); break
      case 'parents': out.push(`${it.name}: the parent of each node from 2 to ${it.n}, on one line`); break
      case 'rows': out.push(`${it.count} lines, each with ${listed(it.fields)}`); break
    }
  }
  return out
}

const MAX_TOKENS = 5_000_000

/** Reads an input into cases. Throws unless every token is consumed. */
export function readInput(shape: Shape, input: string): Case[] {
  const toks = input.split(/\s+/).filter(Boolean)
  let p = 0
  const word = () => { const t = toks[p++]; if (t === undefined) throw new Error('input ended early'); return t }
  const num = () => { const t = word(); if (!/^[+-]?\d+$/.test(t)) throw new Error(`"${t}" is not an integer`); return BigInt(t) }
  const size = (e: string, env: Env) => {
    const v = evalExpr(e, env)
    if (v < 0n || v > BigInt(MAX_TOKENS)) throw new Error(`size ${e} = ${v} is out of range`)
    return Number(v)
  }
  const times = <T>(n: number, f: (i: number) => T): T[] => { const a: T[] = []; for (let i = 0; i < n; i++) a.push(f(i)); return a }
  const count = shape.tests ? Number(num()) : 1
  const cases: Case[] = []
  for (let c = 0; c < count; c++) {
    const env: Env = {}
    const out: Case = {}
    for (const it of shape.items) switch (it.k) {
      case 'scalars': for (const n of it.names) { const v = num(); env[n] = v; out[n] = { k: 'num', v } } break
      case 'array': out[it.name] = { k: 'array', v: times(size(it.len, env), num) }; break
      case 'matrix': { const w = size(it.cols, env); out[it.name] = { k: 'matrix', v: times(size(it.rows, env), () => times(w, num)) }; break }
      case 'rows': out[it.name] = { k: 'matrix', fields: it.fields, v: times(size(it.count, env), () => times(it.fields.length, num)) }; break
      case 'grid': {
        const w = size(it.cols, env)
        out[it.name] = { k: 'grid', v: times(size(it.rows, env), () => { const s = word(); if (s.length !== w) throw new Error('grid row has the wrong width'); return s }) }
        break
      }
      case 'str': {
        const s = word()
        if (it.len !== null && s.length !== size(it.len, env)) throw new Error('string has the wrong length')
        out[it.name] = { k: 'str', v: s }
        break
      }
      case 'graph': {
        const n = size(it.n, env)
        out[it.name] = {
          k: 'graph', n, directed: it.directed,
          edges: times(size(it.m, env), (): Edge => {
            const u = Number(num()), v = Number(num())
            if (u < 1 || v < 1 || u > n || v > n) throw new Error('edge endpoint is outside 1..n')
            return it.weight ? [u, v, num()] : [u, v]
          }),
        }
        break
      }
      case 'parents': {
        const n = size(it.n, env)
        out[it.name] = { k: 'graph', n, directed: false, edges: times(Math.max(0, n - 1), (i): Edge => [Number(num()), i + 2]) }
      }
    }
    cases.push(out)
  }
  if (p !== toks.length) throw new Error(`${toks.length - p} values left over`)
  return cases
}

/** Writes cases back to text, updating size variables (n, m...) to match edited contents. */
export function writeInput(shape: Shape, cases: Case[]): string {
  const lines: string[] = []
  if (shape.tests) lines.push(String(cases.length))
  for (const c of cases) {
    const fix: Env = {}
    const set = (e: string, v: number) => { if (/^[A-Za-z]\w*$/.test(e) && !(e in fix)) fix[e] = BigInt(v) }
    for (const it of shape.items) {
      if (it.k === 'scalars') continue
      const v = c[it.name]
      if (!v) throw new Error(`"${it.name}" is missing from the board`)
      if (it.k === 'array' && v.k === 'array') set(it.len, v.v.length)
      else if (it.k === 'matrix' && v.k === 'matrix') { set(it.rows, v.v.length); set(it.cols, v.v[0]?.length ?? 0) }
      else if (it.k === 'rows' && v.k === 'matrix') set(it.count, v.v.length)
      else if (it.k === 'grid' && v.k === 'grid') { set(it.rows, v.v.length); set(it.cols, v.v[0]?.length ?? 0) }
      else if (it.k === 'str' && v.k === 'str') { if (it.len) set(it.len, v.v.length) }
      else if (it.k === 'graph' && v.k === 'graph') {
        set(it.n, v.n)
        if (it.tree && v.edges.length !== v.n - 1) throw new Error(`a tree on ${v.n} nodes needs ${v.n - 1} edges, found ${v.edges.length}`)
        if (!it.tree) set(it.m, v.edges.length)
      } else if (it.k === 'parents' && v.k === 'graph') set(it.n, v.n)
      else throw new Error(`"${it.name}" has the wrong kind of value`)
    }
    for (const it of shape.items) {
      if (it.k === 'scalars') {
        lines.push(it.names.map(n => {
          const v = fix[n] ?? (c[n]?.k === 'num' ? c[n].v : undefined)
          if (v === undefined) throw new Error(`"${n}" has no value`)
          return v
        }).join(' '))
        continue
      }
      const v = c[it.name]!
      if (v.k === 'array') lines.push(v.v.join(' '))
      else if (v.k === 'matrix') for (const r of v.v) lines.push(r.join(' '))
      else if (v.k === 'grid') lines.push(...v.v)
      else if (v.k === 'str') lines.push(v.v)
      else if (v.k === 'graph') {
        if (it.k === 'parents') {
          const parent = new Map(v.edges.map(e => [e[1], e[0]]))
          const ps: number[] = []
          for (let i = 2; i <= v.n; i++) { const q = parent.get(i); if (!q) throw new Error(`node ${i} has no parent`); ps.push(q) }
          lines.push(ps.join(' '))
        } else for (const e of v.edges) lines.push(it.k === 'graph' && it.weight ? `${e[0]} ${e[1]} ${e[2] ?? 1n}` : `${e[0]} ${e[1]}`)
      }
    }
  }
  return lines.join('\n') + '\n'
}

/** Guesses the input shape from the samples and whatever constraints are known. */
export function inferShape(samples: string[], constraints: string | Constraints): string | null {
  const c = typeof constraints === 'string' ? parseConstraints(constraints) : constraints
  const inputs = samples.filter(s => s.trim())
  if (!inputs.length) return null
  const lines = inputs[0]!.split('\n').map(l => l.trim().split(/\s+/).filter(Boolean)).filter(l => l.length)
  const names = [...new Map(c.ranges.map(r => [r.name, r])).values()]
  const plain = names.filter(r => !isSubscripted(r.raw) && !r.raw.includes('|')).map(r => r.name)
  const elems = names.filter(r => isSubscripted(r.raw)).map(r => baseName(r.raw))
  const isInt = (s: string) => /^-?\d+$/.test(s)
  // The numbers alone can fit a wrong format: with n = 2, two arrays of n hold as many as n rows of two.
  // So a format whose lines break where the sample's do comes first, and only then one where just the numbers fit.
  const broken = (s: string) => s.split('\n').map(l => l.trim().split(/\s+/).join(' ')).filter(Boolean).join('\n')
  const asGiven = inputs.map(broken)
  const ok = (src: string[], exact: boolean) => {
    try { const s = parseShape(src.join('\n')); return inputs.every((t, i) => { const cases = readInput(s, t); return !exact || broken(writeInput(s, cases)) === asGiven[i] }) } catch { return false }
  }
  // Names the statement spells out as a list, a_1, a_2, ..., are whole arrays and not columns.
  const listed = new Set(typeof constraints === 'string' ? [...constraints.matchAll(/([A-Za-z])_\{?1\}?\s*,\s*\1_\{?2\}?/g)].map(m => m[1]!) : [])
  let budget = 4000

  const search = (tests: string | null, exact: boolean): string[] | null => {
    // Each way of reading the input gets its own budget, so a failed one can't starve the next.
    budget = 4000
    // With test cases, the lines of the first case are tried one more at a time, so a wrong guess
    // can't wander through later cases and use up the budget before the right one is tried.
    let limit = lines.length
    const go = (pos: number, src: string[], vars: [string, number][], used: Set<string>): string[] | null => {
      if (budget-- < 0) return null
      if (src.length > (tests ? 1 : 0) && ok(src, exact)) return src
      if (pos >= limit || src.length > 7) return null
      const line = lines[pos]!
      const pick = (pool: string[], fallback: string[]) => [...pool, ...fallback].find(n => !used.has(n)) ?? `x${used.size}`
      const step = (n: number, text: string, add: string[] = [], newVars: [string, number][] = []) =>
        go(pos + n, [...src, text], [...vars, ...newVars], new Set([...used, ...add]))
      let r: string[] | null = null

      if (line.length === 1 && !isInt(line[0]!) || line.length === 1 && vars.some(v => v[1] === line[0]!.length && v[1] > 2)) {
        const w = line[0]!.length
        for (const [rv, rn] of vars) for (const [cv, cn] of vars) {
          if (cn !== w || rn < 1 || (rv === cv && vars.length > 1 && vars[1]![1] === rn)) continue
          const block = lines.slice(pos, pos + rn)
          if (block.length === rn && rn > 1 && block.every(l => l.length === 1 && l[0]!.length === w)) {
            const chars = [...new Set(block.map(l => l[0]).join(''))].sort().join('')
            if ((r = step(rn, `grid g[${rv}][${cv}] ${chars}`, ['g']))) return r
          }
        }
        const chars = [...new Set(line[0]!)].sort().join('')
        const set = /^[01]+$/.test(chars) ? '01' : /^[a-z]+$/.test(chars) ? (chars.length <= 2 ? chars : 'a-z') : chars
        const s = pick([], ['s', 't', 'p'])
        for (const [v, n] of vars) if (n === w && (r = step(1, `str ${s}[${v}] ${set}`, [s]))) return r
        if ((r = step(1, `str ${s} ${set}`, [s]))) return r
      }
      if (line.every(isInt)) {
        // Blocks of equal-width lines: edges, queries, matrices.
        const w = line.length
        const n = vars[0]
        // Try the longest block first, so a shorter one can't leave stray lines behind.
        const blocks = vars.flatMap(([v, cnt]) => [{ v, label: v, k: cnt }, { v, label: `${v}-1`, k: cnt - 1 }]).sort((x, y) => y.k - x.k ||
          // When a sample has n = m, lists of edges or queries almost always belong to m.
          vars.findIndex(q => q[0] === y.v) - vars.findIndex(q => q[0] === x.v))
        for (const { v, label, k } of blocks) {
          if (k < 1 || w < 2) continue
          // If the input states m, it's a graph even when a sample happens to have n-1 edges.
          if (label !== v && vars.some(x => x[0] !== v && x[1] === k)) continue
          const block = lines.slice(pos, pos + k)
          if (block.length !== k || !block.every(l => l.length === w && l.every(isInt))) continue
          const inN = n && block.every(l => [l[0], l[1]].every(x => +x! >= 1 && +x! <= n[1]) && l[0] !== l[1])
          // Pairs of node numbers are edges unless the constraints name them as something else, like l ≤ r.
          const free = elems.filter(x => !used.has(x) && x !== 'w' && x !== 'c')
          const isQuery = v === 'q' || c.orders.some(o => [o.a, o.b].every(x => !vars.some(y => y[0] === x)))
          const looksLikeEdges = !isQuery && (!free.length || free.includes('u') || (free.includes('a') && free.includes('b')))
          if (n && inN && w <= 3 && looksLikeEdges) {
            if (label === `${n[0]}-1`) { if ((r = step(k, `tree ${n[0]}${w === 3 ? ' w' : ''}`, w === 3 ? ['w'] : []))) return r }
            else if (v !== n[0] && label === v && (r = step(k, `graph ${n[0]} ${v}${w === 3 ? ' w' : ''}`, w === 3 ? ['w'] : []))) return r
          }
          if (label !== v) continue
          const colVar = vars.find(x => x[1] === w && x[0] !== v)
          if (colVar && k > 1) { const a = pick(elems, ['a', 'b']); const swap = colVar[1] === k && vars.indexOf(colVar) < vars.findIndex(q => q[0] === v); if ((r = step(k, swap ? `${a}[${colVar[0]}][${v}]` : `${a}[${v}][${colVar[0]}]`, [a]))) return r }
          if (k > 1 || !vars.some(x => x[1] === w)) {
            const pool = [...c.orders.flatMap(o => [o.a, o.b]).filter(x => !vars.some(y => y[0] === x)), ...elems, 'x', 'y', 'z', 'l', 'r', 'k'].filter((x, i, a) => !used.has(x) && a.indexOf(x) === i)
            const f = pool.slice(0, w)
            if (f.length === w && !f.every(x => listed.has(x)) && (r = step(k, `rows ${v}: ${f.join(' ')}`, f))) return r
          }
        }
        const a = pick(elems, ['a', 'b', 'c'])
        for (const [v, k] of vars) if (k === w && (r = step(1, `${a}[${v}]`, [a]))) return r
        for (const [v, k] of vars) if (k - 1 === w && (r = step(1, `${a}[${v}-1]`, [a]))) return r
        if (w <= 5) {
          const pool = [...plain.filter(x => x !== tests), 'n', 'm', 'k', 'q', 'x', 'y'].filter((x, i, l) => !used.has(x) && l.indexOf(x) === i).slice(0, w)
          if ((r = step(1, pool.join(' '), pool, pool.map((x, i) => [x, Number(line[i])])))) return r
        }
      }
      return null
    }
    if (!tests) return go(0, [], [], new Set())
    for (limit = 2; limit <= Math.min(lines.length, 9); limit++) {
      const r = go(1, [`tests ${tests}:`], [], new Set([tests]))
      if (r || budget < 0) return r
    }
    return null
  }

  // The count of test cases is usually t, sometimes T.
  const count = plain.find(n => n === 't' || n === 'T') ?? 't'
  const multi = lines[0]!.length === 1 && isInt(lines[0]![0]!) && (c.sums.length > 0 || plain[0] === count)
  let found = multi ? search(count, true) ?? search(count, false) : null
  for (const exact of [true, false]) {
    if (found) break
    const one = search(null, exact)
    // Without constraints to go by, a lone first number may count test cases or be a size. Both readings
    // can fit, and the one with fewer lines is the real one: "tests t: n" rather than n, m and arrays of m-1.
    const many = !multi && lines[0]!.length === 1 ? search(count, exact) : null
    found = many && (!one || many.length < one.length) ? many : one
  }
  return found?.join('\n') ?? null
}
