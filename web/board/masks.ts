import { CELL, uid } from './model.ts'
import type { Base } from './model.ts'

export const BIT_OPS = ['and', 'or', 'xor'] as const
export type BitOp = (typeof BIT_OPS)[number]
/** A set of up to six elements as bits. `names[i]` and `weights[i]` belong to bit i. `at` is the step in the walk over subsets or supersets. */
export type MaskObj = Base & { type: 'mask'; names: string[]; m: number; weights?: string[]; k?: number; op?: BitOp; up?: boolean; at?: number }
type At = { x: number; y: number }

export const MOST = 6
export const LETTERS = 'ABCDEF'
export const newMask = (at: At): MaskObj => ({ id: uid(), ...at, type: 'mask', names: ['A', 'B', 'C', 'D'], m: 11 })

export const binary = (m: number, n: number) => m.toString(2).padStart(n, '0')
export const popcount = (m: number) => { let c = 0; for (; m; m &= m - 1) c++; return c }
/** Every subset of m, largest first, by the loop s = (s - 1) & m. The empty set comes last. */
export function subsets(m: number): number[] {
  const out = [m]
  for (let s = m; s;) out.push(s = (s - 1) & m)
  return out
}
/** Every superset of m within n bits, smallest first, by the loop s = (s + 1) | m. */
export function supersets(m: number, n: number): number[] {
  const out: number[] = []
  for (let s = m; s < 1 << n; s = (s + 1) | m) out.push(s)
  return out
}
export const combine = (a: number, b: number, op: BitOp) => (op === 'and' ? a & b : op === 'or' ? a | b : a ^ b)
export const walkOf = (o: MaskObj) => (o.up ? supersets(o.m, o.names.length) : subsets(o.m))
export const weightOf = (o: MaskObj, m: number) => (o.weights ?? []).reduce((s, w, i) => (m >> i & 1 ? s + Number(w) : s), 0)
/** The elements in m, by name. */
export const setOf = (o: MaskObj, m: number) => (m ? `{${o.names.filter((_, i) => m >> i & 1).join(', ')}}` : '∅')

/** The walk's current step, and the sum that led to it. */
export function stepOf(o: MaskObj): { s: number; says: string } | null {
  if (o.at === undefined) return null
  const all = walkOf(o), i = Math.max(0, Math.min(o.at, all.length - 1)), s = all[i]!, n = o.names.length
  const from = all[i - 1]
  return { s, says: from === undefined ? `s = m = ${binary(s, n)}` : o.up ? `s = (${binary(from, n)} + 1) | m = ${binary(s, n)}` : `s = (${binary(from, n)} − 1) & m = ${binary(s, n)}` }
}

/** Up to five elements the subsets are drawn by size, joined when they differ by one element. Beyond that they form a square. */
export function maskLayout(o: MaskObj) {
  const n = o.names.length, wide = n * 10 + 16, lattice = n <= 5
  const rows = o.k === undefined ? 1 : 3
  const bits = 22, idx = bits + rows * CELL, weights = idx + 20, info = weights + (o.weights ? CELL - 8 : 0) + 6, top = info + 42
  const level = Math.max(48, 34 + n * 6), cells: { m: number; x: number; y: number }[] = []
  let w = 0, h = 0
  if (lattice) {
    const by: number[][] = Array.from({ length: n + 1 }, () => [])
    for (let m = 0; m < 1 << n; m++) by[popcount(m)]!.push(m)
    const most = Math.max(...by.map(l => l.length))
    w = most * (wide + 12) - 12
    // The full set on top. In each row, high bits to the left like in the number itself.
    by.forEach((l, size) => [...l].reverse().forEach((m, i) => cells.push({ m, x: (w - l.length * (wide + 12) + 12) / 2 + i * (wide + 12), y: top + (n - size) * level })))
    h = top + n * level + BOX
  } else {
    const side = 1 << Math.ceil(n / 2)
    w = side * (wide + 6) - 6
    for (let m = 0; m < 1 << n; m++) cells.push({ m, x: (m % side) * (wide + 6), y: top + Math.floor(m / side) * (BOX + 6) })
    h = top + ((1 << n) / side) * (BOX + 6)
  }
  return { bits, idx, weights, info, cells, wide, lattice, foot: h + 10, w: Math.max(w, n * CELL + 190), h: h + (o.at === undefined ? 0 : 38) }
}
export const BOX = 28
export function resize(o: MaskObj, n: number): MaskObj {
  const all = (1 << n) - 1, spare = [...LETTERS].find(c => !o.names.includes(c)) ?? LETTERS[n - 1]!
  return {
    ...o, at: undefined, m: o.m & all, ...(o.k === undefined ? {} : { k: o.k & all }),
    names: n > o.names.length ? [...o.names, spare] : o.names.slice(0, n), ...(o.weights ? { weights: n > o.weights.length ? [...o.weights, '1'] : o.weights.slice(0, n) } : {}),
  }
}
