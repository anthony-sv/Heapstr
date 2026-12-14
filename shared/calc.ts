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
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1)
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y }
}
/** Pollard's rho with Brent's cycle finding. Multiplying differences together first saves most of the gcds. */
function split(n: bigint): bigint {
  const r = isqrt(n)
  if (r * r === n) return r
  for (let c = 1n; ; c++) {
    let y = 2n, x = y, from = y, d = 1n, prod = 1n
    for (let len = 1; d === 1n; len *= 2) {
      x = y
      for (let i = 0; i < len; i++) y = (y * y + c) % n
      for (let k = 0; k < len && d === 1n; k += 128) {
        from = y
        for (let i = Math.min(128, len - k); i > 0; i--) { y = (y * y + c) % n; prod = (prod * (x > y ? x - y : y - x)) % n }
        d = gcd(prod, n)
      }
    }
    // Two factors turned up in the same batch, so go through it one by one.
    if (d === n) do { from = (from * from + c) % n; d = gcd(x - from, n) } while (d === 1n)
    if (d !== n) return d
  }
}
export function factor(n: bigint): bigint[] {
  const out: bigint[] = []
  for (let p = 2n; p < 1000n && p * p <= n; p++) while (n % p === 0n) { out.push(p); n /= p }
  const rest = (m: bigint): bigint[] => { if (m < 2n) return []; if (isPrime(m)) return [m]; const d = split(m); return [...rest(d), ...rest(m / d)] }
  return [...out, ...rest(n).sort((a, b) => (a < b ? -1 : 1))]
}
const powers = (n: bigint): [p: bigint, e: number][] => {
  const count = new Map<bigint, number>()
  for (const p of factor(n)) count.set(p, (count.get(p) ?? 0) + 1)
  return [...count]
}
const asProduct = (f: [bigint, number][]) => f.map(([p, e]) => (e > 1 ? `${p}^${e}` : `${p}`)).join(' · ') || '1'
const countDivisors = (f: [bigint, number][]) => f.reduce((s, [, e]) => s * (e + 1), 1)

/** The `most` smallest divisors. Any divisor left out of one round can't be among the smallest in a later one. */
export function divisors(n: bigint, most: number): bigint[] {
  let out = [1n]
  for (const [p, e] of powers(n)) {
    const next = [...out]
    for (let q = p, i = 0; i < e; i++, q *= p) for (const d of out) next.push(d * q)
    out = next.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, most)
  }
  return out
}
/** x and y with a·x + b·y = g */
export function egcd(a: bigint, b: bigint): [g: bigint, x: bigint, y: bigint] {
  let [r0, r1, s0, s1, t0, t1] = [a, b, 1n, 0n, 0n, 1n]
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; [t0, t1] = [t1, t0 - q * t1] }
  return r0 < 0n ? [-r0, -s0, -t0] : [r0, s0, t0]
}
/** Merges x ≡ r (mod m) conditions, which needn't be coprime. Null when they contradict each other. */
export function crt(pairs: [r: bigint, m: bigint][]): [x: bigint, m: bigint] | null {
  let [x, l] = [0n, 1n]
  for (const [r, m] of pairs) {
    const [g, p] = egcd(l, m)
    if ((r - x) % g) return null
    const step = m / g
    x += l * ((((r - x) / g) * p) % step)
    l *= step
    x = ((x % l) + l) % l
  }
  return [x, l]
}
export function primitiveRoot(p: bigint): bigint {
  const qs = powers(p - 1n)
  for (let g = 1n; ; g++) if (g % p && qs.every(([q]) => modpow(g, (p - 1n) / q, p) !== 1n)) return g
}
/** Smallest x ≥ 0 with a^x ≡ b (mod m), in about √m steps. */
export function discreteLog(a: bigint, b: bigint, m: bigint): bigint | null {
  const norm = (v: bigint) => ((v % m) + m) % m
  a = norm(a); b = norm(b)
  let k = 1n % m, done = 0n
  for (;;) { // strip what a and m share, so a can be inverted
    if (k === b) return done
    const g = gcd(a, m)
    if (g === 1n) break
    if (b % g) return null
    b /= g; m /= g; done++
    k = (k * (a / g)) % m
    a %= m; b %= m
  }
  const n = isqrt(m) + 1n, seen = new Map<bigint, bigint>()
  for (let j = 0n, v = b; j < n; j++, v = (v * a) % m) seen.set(v, j)
  const giant = modpow(a, n, m)
  for (let i = 1n; i <= n; i++) {
    k = (k * giant) % m
    const j = seen.get(k)
    if (j !== undefined) return done + n * i - j
  }
  return null
}

const EXACT = 5000n
const fits = (n: bigint, k: bigint) => k <= EXACT && BigInt(n.toString(16).length) * k <= 50_000n
/** lo · (lo+1) · … · hi mod m, or null when that would take too long to do while typing. */
function product(lo: bigint, hi: bigint, m: bigint): bigint | null {
  const count = hi - lo + 1n
  if (count <= 0n) return 1n % m
  if (count >= m) return 0n
  if (m >= 2n ** 30n) {
    if (count > 200_000n) return null
    let r = 1n
    for (let v = lo; v <= hi; v++) r = (r * v) % m
    return r
  }
  if (count > 5_000_000n) return null
  // Doubles give the quotient to within one and 32-bit arithmetic gives the remainder, which is far quicker than bigints.
  const q = Number(m)
  let r = 1, v = Number(lo % m)
  for (let i = Number(count); i > 0; i--) {
    r = (Math.imul(r, v) - Math.imul(Math.floor((r * v) / q), q)) | 0
    if (r < 0) r += q; else if (r >= q) r -= q
    if (++v === q) v = 0
  }
  return BigInt(r)
}
const exactProduct = (lo: bigint, hi: bigint): bigint => {
  if (hi - lo < 8n) { let r = 1n; for (let v = lo; v <= hi; v++) r *= v; return r }
  const mid = (lo + hi) / 2n
  return exactProduct(lo, mid) * exactProduct(mid + 1n, hi)
}
/** These three give the plain value without a modulus, and null when the numbers are too large to work with. */
function falling(n: bigint, k: bigint, mod: bigint | null): bigint | null {
  if (mod) return product(n - k + 1n, n, mod)
  return fits(n, k) ? exactProduct(n - k + 1n, n) : null
}
function binomial(n: bigint, k: bigint, mod: bigint | null): bigint | null {
  if (n - k < k) k = n - k
  if (fits(n, k)) { const r = exactProduct(n - k + 1n, n) / exactProduct(1n, k); return mod ? r % mod : r }
  const top = mod && product(n - k + 1n, n, mod), bottom = mod && product(1n, k, mod)
  const inverse = bottom === null ? null : modinv(bottom, mod!)
  return top === null || inverse === null ? null : (top * inverse) % mod!
}
/** Ways to split n items into k groups: Σ (-1)^(k-j) · C(k, j) · j^n / k! */
function stirling(n: bigint, k: bigint, mod: bigint | null): bigint | null {
  if (k > n) return 0n
  if (n <= 1000n) {
    let sum = 0n, c = 1n, fact = 1n
    for (let j = 0n; j <= k; j++) {
      if (j) { c = (c * (k - j + 1n)) / j; fact *= j }
      sum += ((k - j) & 1n ? -c : c) * j ** n
    }
    return mod ? (sum / fact) % mod : sum / fact
  }
  const bottom = mod && k <= EXACT ? product(1n, k, mod) : null
  const inverse = bottom === null ? null : modinv(bottom, mod!)
  if (inverse === null || !mod) return null
  // 1/j! for every j, counting down from 1/k!
  const inv: bigint[] = [inverse]
  for (let j = k; j > 0n; j--) inv.push((inv.at(-1)! * j) % mod)
  let sum = 0n
  for (let j = 0n; j <= k; j++) {
    const t = (((inv[Number(k - j)]! * inv[Number(j)]!) % mod) * modpow(j, n, mod)) % mod
    sum += (k - j) & 1n ? mod - t : t
  }
  return sum % mod
}

export type CalcResult = { value: string; detail: string }
export const CALC_HELP: [string, string][] = [
  ['2^31 - 1', 'exact arithmetic; also sqrt, sin, ln, !'],
  ['pow 2 100 998244353', 'modular power; inv 3 m for the inverse'],
  ['C 50 25', 'binomial; also P, fact, catalan, stirling. A modulus can go last'],
  ['factor 360360', 'prime factors; also divisors, phi'],
  ['gcd 84 126', 'gcd and lcm; egcd for a·x + b·y = g'],
  ['crt 2 3 3 5', 'x ≡ 2 mod 3 and x ≡ 3 mod 5'],
  ['log 3 13 17', 'smallest x with 3^x ≡ 13 mod 17'],
  ['root 998244353', 'primitive root of a prime'],
  ['bits 40', 'binary, popcount, lowest bit; also and, or, xor'],
  ['mex 0 1 3', 'smallest number that is missing'],
  ['isqrt 10^19', 'square root rounded down'],
]

/** Every command with an example of how to write it. */
export const COMMANDS = new Map<string, string>(Object.entries({
  pow: 'pow 2 100 998244353', inv: 'inv 3 998244353', c: 'C 50 25', ncr: 'ncr 50 25', p: 'P 10 3', npr: 'npr 10 3', fact: 'fact 20', catalan: 'catalan 10', stirling: 'stirling 5 2',
  factor: 'factor 360360', prime: 'prime 998244353', divisors: 'divisors 360', divs: 'divs 360', phi: 'phi 36', root: 'root 998244353', log: 'log 3 13 17', gcd: 'gcd 84 126', lcm: 'lcm 4 6',
  egcd: 'egcd 240 46', crt: 'crt 2 3 3 5', isqrt: 'isqrt 10^19', mex: 'mex 0 1 3', bits: 'bits 40', bin: 'bin 40', and: 'and 12 10', or: 'or 12 10', xor: 'xor 12 10',
}))

const MOST = 10n ** 20n
const LISTED = 100
const HUGE = 2n ** 1024n
/** A leading zero keeps 105 as it is. Pasted constraints read it as 10^5, with the raised digit lost. */
const read = (s: string) => evalExpr(s.replace(/(?<![\w.])\d/g, '0$&'))
const spread = (b: string) => (b.length <= 64 ? b : `${b.slice(0, 64)}…`)

function bitsOf(x: bigint): string {
  if (x === 0n) return 'no bits set'
  const b = x.toString(2), low = b.length - 1 - b.lastIndexOf('1')
  return `popcount ${b.replace(/0/g, '').length}, highest bit ${b.length - 1}, lowest set bit ${1n << BigInt(low)} (${low} trailing ${low === 1 ? 'zero' : 'zeros'}), hex ${x.toString(16)}`
}

export function calc(q: string): CalcResult | null {
  q = q.trim()
  const m = /^([A-Za-z]+)\s+(.+)$/.exec(q)
  try {
    if (m) {
      const a = m[2]!.split(/[\s,]+/).filter(Boolean).map(read)
      const [x, y, z] = a
      if (x === undefined || a.some(v => v > HUGE || v < -HUGE)) return null
      /** Counts get long, so past a few lines the remainder is what's wanted. */
      const counted = (v: bigint | null, what: string, mod: bigint | null): CalcResult =>
        v === null || v >= 10n ** 400n ? { value: 'Too big to show', detail: mod ? `${what} mod ${mod} takes too long here` : `${what} needs a modulus` }
          : { value: `${v}`, detail: `${what}${mod ? ` mod ${mod}` : ''}` }
      const modulus = (v: bigint | undefined) => (v !== undefined && v > 0n ? v : null)
      const name = m[1]!.toLowerCase()
      switch (name) {
        case 'pow':
          return y !== undefined && z !== undefined && z > 0n && y >= 0n ? { value: `${modpow(x, y, z)}`, detail: `${x}^${y} mod ${z}` } : null
        case 'inv': {
          if (y === undefined || y < 2n) return null
          const v = modinv(x, y)
          return v === null ? { value: 'No inverse', detail: `${x} and ${y} share a factor` } : { value: `${v}`, detail: `inverse of ${x} mod ${y}` }
        }
        case 'c': case 'ncr': case 'p': case 'npr': {
          if (y === undefined || y < 0n || x < y) return null
          const mod = modulus(z), choose = name === 'c' || name === 'ncr'
          return counted((choose ? binomial : falling)(x, y, mod), `${choose ? 'C' : 'P'}(${x}, ${y})`, mod)
        }
        case 'fact': {
          const mod = modulus(y)
          return x < 0n ? null : counted(falling(x, x, mod), `${x}!`, mod)
        }
        case 'catalan': {
          if (x < 0n) return null
          const mod = modulus(y), all = binomial(2n * x, x, mod), bad = x ? binomial(2n * x, x - 1n, mod) : 0n
          const v = all === null || bad === null ? null : all - bad
          return counted(v !== null && v < 0n ? v + mod! : v, `Catalan number ${x}`, mod)
        }
        case 'stirling': {
          if (y === undefined || x < 0n || y < 0n) return null
          const mod = modulus(z)
          return counted(stirling(x, y, mod), `second kind: ways to split ${x} items into ${y} ${y === 1n ? 'group' : 'groups'}`, mod)
        }
        case 'factor': case 'prime': {
          if (x < 2n || x > MOST) return null
          const f = powers(x), d = countDivisors(f)
          return { value: asProduct(f), detail: d === 2 ? `${x} is prime` : `${d} divisors` }
        }
        case 'divisors': case 'divs': {
          if (x < 1n || x > MOST) return null
          const d = countDivisors(powers(x))
          return { value: divisors(x, LISTED).join(' ') + (d > LISTED ? ' …' : ''), detail: `${d} ${d === 1 ? 'divisor' : 'divisors'}${d > LISTED ? `, smallest ${LISTED} shown` : ''}` }
        }
        case 'phi': {
          if (x < 1n || x > MOST) return null
          const f = powers(x)
          return { value: `${f.reduce((v, [p]) => (v / p) * (p - 1n), x)}`, detail: `numbers from 1 to ${x} coprime to it. ${x} = ${asProduct(f)}` }
        }
        case 'root': {
          if (x < 2n || x > MOST) return null
          if (!isPrime(x)) return { value: 'Not a prime', detail: `${x} = ${asProduct(powers(x))}` }
          return { value: `${primitiveRoot(x)}`, detail: `smallest primitive root. ${x} - 1 = ${asProduct(powers(x - 1n))}` }
        }
        case 'log': {
          if (y === undefined || z === undefined || z < 1n) return null
          if (z > 10n ** 10n) return { value: 'Modulus too big', detail: 'works up to 10^10' }
          const v = discreteLog(x, y, z)
          return v === null ? { value: 'No solution', detail: `no power of ${x} is ${y} mod ${z}` } : { value: `${v}`, detail: `smallest x with ${x}^x ≡ ${y} mod ${z}` }
        }
        case 'gcd': case 'lcm': {
          if (a.length < 2 || a.some(v => v === 0n)) return null
          const g = `${a.reduce(gcd)}`, l = `${a.reduce((p, v) => { const r = (p / gcd(p, v)) * v; return r < 0n ? -r : r })}`
          return name === 'gcd' ? { value: g, detail: `greatest common divisor. Their lcm is ${l}` } : { value: l, detail: `least common multiple. Their gcd is ${g}` }
        }
        case 'egcd': {
          if (y === undefined) return null
          const [g, s, t] = egcd(x, y), par = (v: bigint) => (v < 0n ? `(${v})` : `${v}`)
          return { value: `x = ${s}, y = ${t}`, detail: `${par(x)}·x + ${par(y)}·y = ${g}, their gcd` }
        }
        case 'crt': {
          if (a.length < 2 || a.length % 2 || a.some((v, i) => i % 2 === 1 && v < 1n)) return null
          const v = crt(Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i]!, a[2 * i + 1]!]))
          return v ? { value: `${v[0]}`, detail: `and every ${v[1]} after that` } : { value: 'No solution', detail: 'the remainders contradict each other' }
        }
        case 'isqrt': {
          if (x < 0n) return null
          const r = isqrt(x)
          return { value: `${r}`, detail: r * r === x ? `${x} is a perfect square` : `rounded down. ${r}^2 = ${r * r}` }
        }
        case 'mex': {
          const has = new Set(a)
          let v = 0n
          while (has.has(v)) v++
          return { value: `${v}`, detail: `smallest missing from ${a.length} ${a.length === 1 ? 'value' : 'values'}` }
        }
        case 'bits': case 'bin':
          return x < 0n || x > 10n ** 30n ? null : { value: x.toString(2), detail: bitsOf(x) }
        case 'and': case 'or': case 'xor': {
          if (a.length < 2 || a.some(v => v < 0n)) return null
          const v = a.reduce((p, w) => (name === 'and' ? p & w : name === 'or' ? p | w : p ^ w))
          return { value: `${v}`, detail: `${spread(v.toString(2))} in binary` }
        }
      }
    }
  } catch { /* not numbers */ }
  return null
}
