import { CELL, uid } from './model.ts'
import type { ArrayObj, GridObj, Obj } from './model.ts'
import { regexMatches } from './regex.ts'

// What can be done to a string on the board, or to part of an array, and what can be worked out from it.
// Everything here takes the letters as a list, and counts places from 0.

export const newString = (at: { x: number; y: number }): ArrayObj => ({ id: uid(), ...at, type: 'array', name: 's', str: true, cells: [...'abacaba'], pointers: [], marks: [] })

/** The first of s, t, u and so on that no array on the board is called yet, so two strings can be told apart. */
export function freeName(taken: string[]): string {
  for (let k = 0; ; k++) for (const c of 'stuvwxyz') { const name = k ? `${c}${k}` : c; if (!taken.includes(name)) return name }
}
/** What an array can be joined with: the other strings for a string, the other arrays for an array. Test by test and from the top down, each with the "Test 2" heading it stands under. */
export function othersLike(objs: Obj[], id: string): { o: ArrayObj; test?: string }[] {
  const heads = objs.flatMap(o => { const m = o.type === 'text' && /^\*\*(Test \d+)\*\*$/.exec(o.text); return m ? [{ x: o.x, y: o.y, test: m[1]! }] : [] })
  const nth = (t?: string) => (t ? Number(t.slice(5)) : 1e9)
  const str = objs.some(o => o.id === id && o.type === 'array' && o.str)
  return objs.filter((o): o is ArrayObj => o.type === 'array' && !!o.str === str && o.id !== id).sort((a, b) => a.y - b.y || a.x - b.x).map(o => {
    const over = heads.filter(h => h.y <= o.y && Math.abs(h.x - o.x) < CELL).sort((a, b) => b.y - a.y)[0]
    return over ? { o, test: over.test } : { o }
  }).sort((a, b) => nth(a.test) - nth(b.test))
}
export const MOST_LETTERS = 200
/** Typed values, apart by spaces or commas, at the end of an array; or why they can't be. */
export function extended(o: ArrayObj, typed: string): ArrayObj | string {
  const more = typed.split(/[\s,;]+/).filter(Boolean)
  if (!more.length) return 'type some values, such as 3 1 4'
  if (o.cells.length + more.length > MOST_LETTERS) return `at most ${Math.max(0, MOST_LETTERS - o.cells.length)} more, to stay within ${MOST_LETTERS} cells`
  return { ...o, ...(o.tall === 'up' ? { y: o.y - more.length * CELL } : {}), cells: [...o.cells, ...more] }
}
/** The marked part, or all of it, written k times over; or why it can't be. */
export function power(o: ArrayObj, k: string): string[] | string {
  const p = partOf(o), s = p ? o.cells.slice(p[0], p[1] + 1) : o.cells, n = Number(k)
  if (!/^\d+$/.test(k) || n < 1) return 'a whole number from 1 up'
  if (n * s.length > MOST_LETTERS) return `at most ${Math.floor(MOST_LETTERS / s.length)}, to stay within ${MOST_LETTERS} ${o.str ? 'letters' : 'cells'}`
  return Array.from({ length: n }, () => s).flat()
}

/** From the first marked cell to the last, both included. One mark alone is no part. */
export function partOf(o: ArrayObj): [number, number] | null {
  const m = o.marks.filter(i => i < o.cells.length)
  return m.length > 1 ? [Math.min(...m), Math.max(...m)] : null
}
export function reversed(o: ArrayObj): ArrayObj {
  const [l, r] = partOf(o) ?? [0, o.cells.length - 1]
  return { ...o, cells: [...o.cells.slice(0, l), ...o.cells.slice(l, r + 1).reverse(), ...o.cells.slice(r + 1)] }
}
/** The first cell goes to the end, in the marked part or in all of it. */
export function rotated(o: ArrayObj): ArrayObj {
  const [l, r] = partOf(o) ?? [0, o.cells.length - 1]
  return { ...o, cells: [...o.cells.slice(0, l), ...o.cells.slice(l + 1, r + 1), ...o.cells.slice(l, l + 1), ...o.cells.slice(r + 1)] }
}
/** Takes the marked part out. Something always stays. */
export function without(o: ArrayObj): ArrayObj {
  const p = partOf(o)
  if (!p || p[1] - p[0] + 1 >= o.cells.length) return o
  const [l, r] = p, size = r - l + 1, n = o.cells.length - size
  return { ...o, ...(o.tall === 'up' ? { y: o.y + size * CELL } : {}), cells: [...o.cells.slice(0, l), ...o.cells.slice(r + 1)], marks: [], pointers: o.pointers.map(q => ({ ...q, i: Math.min(n - 1, q.i > r ? q.i - size : Math.min(q.i, l)) })) }
}

/** Where a pattern starts, overlapping places included. */
export function matches(s: string[], find: string | undefined): number[] {
  const p = [...find ?? '']
  return p.length ? s.flatMap((_, i) => (i + p.length <= s.length && p.every((c, k) => s[i + k] === c) ? [i] : [])) : []
}
/** What is being looked for, as where each match starts and stops; or what is wrong with the regular expression. */
export function foundIn(o: ArrayObj): { found: [number, number][]; error?: string } {
  if (!o.str || !o.find) return { found: [] }
  const size = [...o.find].length
  return o.regex ? regexMatches(o.cells, o.find) : { found: matches(o.cells, o.find).map(i => [i, i + size]) }
}
/** pi[i]: the longest proper prefix of s[0..i] that also ends there. */
export function prefixFunction(s: string[]): number[] {
  const pi = s.map(() => 0)
  for (let i = 1, k = 0; i < s.length; i++) {
    while (k && s[i] !== s[k]) k = pi[k - 1]!
    if (s[i] === s[k]) k++
    pi[i] = k
  }
  return pi
}
/** z[i]: how many letters from i on match the start of the string. z[0] is 0. */
export function zFunction(s: string[]): number[] {
  const z = s.map(() => 0)
  for (let i = 1, l = 0, r = 0; i < s.length; i++) {
    if (i < r) z[i] = Math.min(r - i, z[i - l]!)
    while (i + z[i]! < s.length && s[z[i]!] === s[i + z[i]!]) z[i]!++
    if (i + z[i]! > r) { l = i; r = i + z[i]! }
  }
  return z
}
/** How many palindromes have their middle at each letter, of odd length, and just before it, of even length. */
export function palindromes(s: string[]): { odd: number[]; even: number[] } {
  const grow = (i: number, gap: number) => { let k = 0; while (i - k - gap >= 0 && i + k < s.length && s[i - k - gap] === s[i + k]) k++; return k }
  return { odd: s.map((_, i) => grow(i, 0)), even: s.map((_, i) => grow(i, 1)) }
}
/** The suffixes in order, by where each starts, and what each shares with the one before it. */
export function suffixArray(s: string[]): { sa: number[]; lcp: number[] } {
  const common = (a: number, b: number) => { let k = 0; while (a + k < s.length && b + k < s.length && s[a + k] === s[b + k]) k++; return k }
  const sa = s.map((_, i) => i).sort((a, b) => { const k = common(a, b), x = s[a + k], y = s[b + k]; return x === undefined ? -1 : y === undefined ? 1 : x < y ? -1 : 1 })
  return { sa, lcp: sa.map((p, i) => (i ? common(sa[i - 1]!, p) : 0)) }
}
/** Each letter with how often it comes up, as a table. */
export function letterCounts(o: ArrayObj, at: { x: number; y: number }): GridObj {
  const by = new Map<string, number>()
  for (const c of o.cells) by.set(c, (by.get(c) ?? 0) + 1)
  const all = [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  return { id: uid(), ...at, type: 'grid', name: `cnt_${o.name}`, nums: true, fields: all.map(x => x[0]), rows: [all.map(x => String(x[1]))], palette: '', marks: [] }
}

export function stringFacts(o: ArrayObj): string[] {
  const s = o.cells, base = o.base ?? 1, out: string[] = [], n = s.length
  if (o.find) {
    const { found: m, error } = foundIn(o)
    // Matches of a regular expression differ in length, so each says where it stops too.
    const place = ([a, b]: [number, number]) => (o.regex && b - a > 1 ? `${a + base}..${b - 1 + base}` : a + base)
    out.push(error ? `regex: ${error}` : m.length ? `${m.length} found, at ${m.slice(0, 8).map(place).join(', ')}${m.length > 8 ? ' …' : ''}` : 'not found')
  }
  const p = partOf(o), same = (a: string[]) => a.every((c, i) => c === a[a.length - 1 - i])
  if (p) { const part = s.slice(p[0], p[1] + 1); out.push(`${o.name}[${p[0] + base}..${p[1] + base}] = ${part.length > 24 ? `${part.slice(0, 23).join('')}…` : part.join('')}${same(part) ? ', a palindrome' : ''}`) }
  if (n > 1) {
    const { odd, even } = palindromes(s), sizes = [...odd.map((k, i) => ({ at: i - k + 1, size: 2 * k - 1 })), ...even.map((k, i) => ({ at: i - k, size: 2 * k }))]
    const best = sizes.reduce((a, b) => (b.size > a.size ? b : a))
    out.push(best.size === n ? 'palindrome' : `longest palindrome ${best.size > 24 ? `of ${best.size}` : s.slice(best.at, best.at + best.size).join('')}`)
    const period = n - prefixFunction(s).at(-1)!
    if (period < n) out.push(`period ${period}${n % period || period > 12 ? '' : `, so ${period > 1 ? `(${s.slice(0, period).join('')})` : s[0]}^${n / period}`}`)
  }
  return out
}
