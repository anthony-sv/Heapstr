import { evalExpr } from './constraints.ts'

export const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a
  b = b < 0n ? -b : b
  while (b) [a, b] = [b, a % b]
  return a
}
export const modpow = (b: bigint, e: bigint, m: bigint): bigint => {
  let r = 1n % m
  b = ((b % m) + m) % m
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n }
  return r
}
export const modinv = (a: bigint, m: bigint): bigint | null => {
  let [r0, r1, s0, s1] = [((a % m) + m) % m, m, 1n, 0n]
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1] }
  return r0 === 1n ? ((s0 % m) + m) % m : null
}
export function isPrime(n: bigint): boolean {
  if (n < 2n) return false
  const ps = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]
  for (const p of ps) if (n % p === 0n) return n === p
  let d = n - 1n, s = 0
  while (!(d & 1n)) { d >>= 1n; s++ }
  next: for (const a of ps) {
    let x = modpow(a, d, n)
    if (x === 1n || x === n - 1n) continue
    for (let i = 1; i < s; i++) { x = (x * x) % n; if (x === n - 1n) continue next }
    return false
  }
  return true
}
export function factor(n: bigint): bigint[] {
  if (n < 2n) return []
  if (isPrime(n)) return [n]
  for (let p = 2n; p < 1000n; p++) if (n % p === 0n) return [p, ...factor(n / p)]
  for (let c = 1n; ; c++) { // Pollard rho
    let x = 2n, y = 2n, d = 1n
    while (d === 1n) {
      x = (x * x + c) % n
      y = (y * y + c) % n
      y = (y * y + c) % n
      d = gcd(x - y, n)
    }
    if (d !== n) return [...factor(d), ...factor(n / d)].sort((a, b) => (a < b ? -1 : 1))
  }
}

export type CalcResult = { value: string; detail: string }
export const CALC_HELP: [string, string][] = [
  ['2^31 - 1', 'exact arithmetic'],
  ['pow 2 100 998244353', 'modular power'],
  ['inv 3 998244353', 'modular inverse'],
  ['C 50 25', 'binomial, optional modulus'],
  ['factor 360360', 'prime factors and divisor count'],
  ['gcd 84 126', 'gcd and lcm'],
  ['bits 37', 'binary and popcount'],
]

export function calc(q: string): CalcResult | null {
  q = q.trim()
  const m = /^([A-Za-z]+)\s+(.+)$/.exec(q)
  try {
    if (m) {
      const a = m[2]!.split(/[\s,]+/).map(x => evalExpr(x))
      const [x, y, z] = a
      if (x === undefined) return null
      switch (m[1]!.toLowerCase()) {
        case 'pow':
          return y !== undefined && z !== undefined && z > 0n && y >= 0n ? { value: `${modpow(x, y, z)}`, detail: `${x}^${y} mod ${z}` } : null
        case 'inv': {
          if (y === undefined || y < 2n) return null
          const v = modinv(x, y)
          return v === null ? { value: 'No inverse', detail: `${x} and ${y} share a factor` } : { value: `${v}`, detail: `inverse of ${x} mod ${y}` }
        }
        case 'c': case 'ncr': {
          if (y === undefined || y < 0n || x < y) return null
          const k = x - y < y ? x - y : y
          if (k > 5000n) return null
          let r = 1n
          for (let i = 1n; i <= k; i++) r = (r * (x - i + 1n)) / i
          const mod = z !== undefined && z > 0n ? z : null
          return { value: `${mod ? r % mod : r}`, detail: `C(${x}, ${y})${mod ? ` mod ${mod}` : ''}` }
        }
        case 'factor': case 'prime': {
          if (x < 2n || x > 10n ** 20n) return null
          const count = new Map<bigint, number>()
          for (const p of factor(x)) count.set(p, (count.get(p) ?? 0) + 1)
          const d = [...count.values()].reduce((s, e) => s * (e + 1), 1)
          return { value: [...count].map(([p, e]) => (e > 1 ? `${p}^${e}` : `${p}`)).join(' · '), detail: d === 2 ? `${x} is prime` : `${d} divisors` }
        }
        case 'gcd': case 'lcm':
          if (a.length < 2 || a.some(v => v === 0n)) return null
          return { value: `gcd ${a.reduce(gcd)}`, detail: `lcm ${a.reduce((p, v) => (p / gcd(p, v)) * v)}` }
        case 'bits': case 'bin': {
          if (x < 0n || x > 10n ** 30n) return null
          const b = x.toString(2)
          return { value: b, detail: `${b.replace(/0/g, '').length} set, highest bit ${b.length - 1}, hex ${x.toString(16)}` }
        }
      }
      return null
    }
    if (!/[-+*/^]|\d[eE]\d/.test(q) || !/\d/.test(q)) return null
    const v = evalExpr(q)
    const in64 = v < 2n ** 63n && v >= -(2n ** 63n), in32 = v < 2n ** 31n && v >= -(2n ** 31n)
    return { value: `${v}`, detail: in32 ? 'fits 32-bit' : in64 ? 'fits 64-bit, overflows 32-bit' : 'overflows 64-bit' }
  } catch { return null }
}
