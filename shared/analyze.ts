import { evalExpr, maxEnv, rangeOf } from './constraints.ts'
import type { Constraints } from './constraints.ts'
import { sizeVars } from './generate.ts'
import type { Shape } from './shape.ts'
import type { Lang } from './types.ts'

/** Rough simple operations per second on a typical judge. */
export const SPEED: Record<Lang, number> = { cpp: 5e8, java: 3e8, csharp: 3e8, python: 1.5e7 }

const log2 = (n: number) => Math.log2(Math.max(2, n))
export const CLASSES: { label: string; ops: (n: number) => number }[] = [
  { label: 'O(log n)', ops: log2 },
  { label: 'O(√n)', ops: Math.sqrt },
  { label: 'O(n)', ops: n => n },
  { label: 'O(n log n)', ops: n => n * log2(n) },
  { label: 'O(n log² n)', ops: n => n * log2(n) ** 2 },
  { label: 'O(n√n)', ops: n => n * Math.sqrt(n) },
  { label: 'O(n²)', ops: n => n * n },
  { label: 'O(n² log n)', ops: n => n * n * log2(n) },
  { label: 'O(n³)', ops: n => n ** 3 },
  { label: 'O(2ⁿ)', ops: n => 2 ** n },
  { label: 'O(2ⁿ·n)', ops: n => 2 ** n * n },
  { label: 'O(n!)', ops: n => { let r = 1; for (let i = 2; i <= n && r < 1e300; i++) r *= i; return r } },
]
export type Fit = { label: string; seconds: number; verdict: 'fits' | 'tight' | 'too slow' }

export const fits = (n: number, limitMs: number, lang: Lang): Fit[] => CLASSES.map(c => {
  const seconds = c.ops(n) / SPEED[lang]
  const share = (seconds * 1000) / limitMs
  return { label: c.label, seconds, verdict: share <= 0.5 ? 'fits' : share <= 1.2 ? 'tight' : 'too slow' }
})

export type Size = { name: string; max: number; summed: boolean }
export type Warning = { title: string; detail: string }
export type Analysis = { sizes: Size[]; main: Size | null; target: string | null; warnings: Warning[] }

export const pretty = (v: bigint | number): string => {
  const s = typeof v === 'bigint' ? v.toString() : BigInt(Math.round(v)).toString()
  const neg = s.startsWith('-'), d = neg ? s.slice(1) : s
  if (d.length < 6) return s
  const sup = [...String(d.length - 1)].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('')
  const m = d[1] === '0' ? d[0]! : `${d[0]}.${d[1]}`
  const exact = /^0*$/.test(d.slice(2))
  return `${neg ? '−' : ''}${exact ? '' : '≈'}${m === '1' ? '' : `${m}·`}10${sup}`
}

export const fmtBytes = (b: number) =>
  b >= 2 ** 40 ? `${(b / 2 ** 40).toFixed(0)} TB` : b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(1)} GB` :
    b >= 2 ** 20 ? `${Math.round(b / 2 ** 20)} MB` : `${Math.round(b / 1024)} KB`

export function analyze(c: Constraints, shape: Shape | null, limitMs: number, memMb: number, lang: Lang): Analysis {
  const env = maxEnv(c)
  const inShape = shape ? sizeVars(shape) : null
  const sizes: Size[] = []
  for (const r of c.ranges) {
    const name = r.name.replace(/\|/g, '')
    if (sizes.some(s => s.name === name) || r.raw.includes('_')) continue
    const isLength = r.raw.includes('|')
    if (inShape?.size ? !inShape.has(name) && !isLength : !/^[nmqN]$/.test(name) && !isLength) continue
    const sum = c.sums.find(s => s.name === name)
    const hi = sum ? evalExpr(sum.hi) : rangeOf(c, r.name, env)?.[1]
    if (hi !== undefined) sizes.push({ name, max: Number(hi), summed: !!sum })
  }
  const main = sizes.reduce<Size | null>((a, b) => (!a || b.max > a.max ? b : a), null)
  // Suggest the slowest class that still fits, since that leaves the most freedom.
  const target = main
    ? fits(main.max, limitMs, lang).filter(f => f.verdict === 'fits').sort((a, b) => a.seconds - b.seconds).at(-1)?.label ?? 'O(1)'
    : null

  const warnings: Warning[] = []
  const I32 = 2n ** 31n - 1n, I64 = 2n ** 63n - 1n
  const abs = (x: bigint) => (x < 0n ? -x : x)
  const wide = lang === 'java' || lang === 'csharp' ? 'long' : 'long long'
  if (lang !== 'python' && shape) {
    const seen = new Set<string>()
    for (const x of shape.items) {
      const a = x.k === 'array' && !x.perm ? { name: x.name, len: x.len }
        : x.k === 'graph' && x.weight ? { name: x.weight, len: x.tree ? x.n : x.m } : null
      if (!a || seen.has(a.name)) continue
      const r = rangeOf(c, a.name, env)
      if (!r) continue
      seen.add(a.name)
      const top = abs(r[0]) > abs(r[1]) ? abs(r[0]) : abs(r[1])
      const summed = c.sums.find(s => s.name === a.len)
      let len: bigint
      try { len = summed ? evalExpr(summed.hi) : evalExpr(a.len, env) } catch { continue }
      const total = top * len
      if (top > I32) warnings.push({ title: `${a.name} needs ${wide}`, detail: `One value can reach ${pretty(top)}, past the 32-bit limit.` })
      if (total > I64) warnings.push({ title: `Sum of ${a.name} overflows 64 bits`, detail: `It can reach ${pretty(total)}. Use ${lang === 'cpp' ? '__int128' : lang === 'java' ? 'BigInteger' : 'Int128'}, or rethink.` })
      else if (total > I32 && top <= I32) warnings.push({ title: `Sum of ${a.name} needs ${wide}`, detail: `It can reach ${pretty(total)}, past the 32-bit limit.` })
      else if (top * top > I32 && top <= I32) warnings.push({ title: `${a.name}·${a.name} needs ${wide}`, detail: `A product of two values can reach ${pretty(top * top)}.` })
    }
  }
  if (lang !== 'python' && shape) {
    const size = sizeVars(shape)
    const top = shape.items.flatMap(x => (x.k === 'scalars' ? x.names : [])).filter(n => !size.has(n)).flatMap(name => {
      const r = rangeOf(c, name, env)
      return r ? [{ name, max: abs(r[0]) > abs(r[1]) ? abs(r[0]) : abs(r[1]) }] : []
    }).sort((a, b) => (a.max < b.max ? 1 : a.max > b.max ? -1 : 0))
    const [p, q] = [top[0], top.find(t => t !== top[0])]
    if (p && p.max > I32) warnings.push({ title: `${p.name} needs ${wide}`, detail: `It can reach ${pretty(p.max)}, past the 32-bit limit.` })
    else if (p && q && p.max * q.max > I32) warnings.push({ title: `Products need ${wide}`, detail: `Multiplying two of these values, such as ${p.name}·${q.name}, can reach ${pretty(p.max * q.max)}.` })
  }
  if (main && main.max >= 1000) {
    const bytes = main.max ** 2 * (lang === 'python' ? 8 : 4)
    if (bytes > memMb * 2 ** 20) warnings.push({ title: `No ${main.name}×${main.name} table`, detail: `It would take ${fmtBytes(bytes)}. The limit is ${memMb} MB.` })
  }
  if (lang === 'python' && main && main.max > 900 && shape?.items.some(x => x.k === 'graph' || x.k === 'parents'))
    warnings.push({ title: 'Recursion limit', detail: `Depth can reach ${pretty(main.max)}, and Python stops at 1000. Use an explicit stack.` })
  return { sizes, main, target, warnings }
}
