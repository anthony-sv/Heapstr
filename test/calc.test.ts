import test from 'node:test'
import assert from 'node:assert/strict'
import { calc, CALC_HELP, COMMANDS, crt, discreteLog, divisors, egcd, factor, gcd, isPrime, isqrt, modpow, primitiveRoot } from '../shared/calc.ts'
import { quick } from '../shared/calculator.ts'

const value = (q: string) => calc(q)?.value
const B = BigInt
const P = 998244353n

test('numbers are read as typed', () => {
  // Pasted constraints turn 105 into 10^5; a calculator must not.
  assert.equal(value('bits 105'), '1101001')
  assert.equal(value('gcd 1018 0x'), undefined)
  assert.equal(value('mex 0 1 10^9+7'), '2')
})

test('factors, divisors, phi', () => {
  for (let n = 1; n <= 1500; n++) {
    const all = Array.from({ length: n }, (_, i) => i + 1)
    const d = all.filter(k => n % k === 0)
    assert.equal(factor(B(n)).reduce((a, b) => a * b, 1n), B(n))
    assert.ok(factor(B(n)).every(isPrime))
    assert.deepEqual(divisors(B(n), 1000), d.map(B))
    assert.equal(value(`phi ${n}`), `${all.filter(k => gcd(B(k), B(n)) === 1n).length}`)
  }
  assert.deepEqual(divisors(360360n, 7), divisors(360360n, 1000).slice(0, 7))
  assert.equal(value('factor 360360'), '2^3 · 3^2 · 5 · 7 · 11 · 13')
  assert.match(calc('divisors 360360')!.detail, /^192 divisors, smallest 100/)
  assert.equal(value('divisors 12'), '1 2 3 4 6 12')
})

test('egcd and crt', () => {
  for (let a = -30n; a <= 30n; a++) for (let b = -30n; b <= 30n; b++) {
    const [g, x, y] = egcd(a, b)
    assert.ok(g >= 0n && g === gcd(a, b) && a * x + b * y === g)
  }
  for (let m = 1n; m <= 12n; m++) for (let k = 1n; k <= 12n; k++) for (let r = 0n; r < m; r++) for (let s = 0n; s < k; s++) {
    let want: bigint | null = null
    for (let x = 0n; x < m * k && want === null; x++) if (x % m === r && x % k === s) want = x
    const got = crt([[r, m], [s - k, k]])
    assert.equal(got && got[0], want)
    if (got) assert.equal(got[1], (m * k) / gcd(m, k))
  }
  assert.equal(value('crt 2 3 3 5 2 7'), '23')
  assert.equal(value('crt 1 4 2 6'), 'No solution')
  assert.equal(calc('crt 2 3 3'), null)
  assert.equal(value('egcd 240 46'), 'x = -9, y = 47')
})

test('roots and logarithms', () => {
  for (let m = 1n; m <= 40n; m++) for (let a = 0n; a < m; a++) for (let b = 0n; b < m; b++) {
    let want: bigint | null = null
    for (let x = 0n, v = 1n % m; x <= m && want === null; x++, v = (v * a) % m) if (v === b) want = x
    assert.equal(discreteLog(a, b, m), want, `${a}^x = ${b} mod ${m}`)
  }
  for (let p = 2n; p < 300n; p++) if (isPrime(p)) {
    const order = (g: bigint) => { let k = 1n, v = g % p; while (v !== 1n) { v = (v * g) % p; k++ } return k }
    let g = 1n
    while (order(g) !== p - 1n) g++
    assert.equal(primitiveRoot(p), g)
  }
  assert.equal(value('root 998244353'), '3')
  assert.equal(value('root 12'), 'Not a prime')
  assert.equal(modpow(3n, B(value('log 3 12345 998244353')!), P), 12345n)
  for (let n = 0n; n < 3000n; n++) { const r = isqrt(n); assert.ok(r * r <= n && (r + 1n) * (r + 1n) > n) }
  assert.equal(value('isqrt 10^18'), '1000000000')
  assert.match(calc('isqrt 10^18-1')!.detail, /^rounded down/)
})

test('counting', () => {
  const N = 25
  const c: bigint[][] = [], s: bigint[][] = [], cat = [1n]
  for (let n = 0; n <= N; n++) {
    c.push([]); s.push([])
    for (let k = 0; k <= n; k++) {
      c[n]!.push(k === 0 || k === n ? 1n : c[n - 1]![k - 1]! + c[n - 1]![k]!)
      s[n]!.push(k === n ? 1n : k === 0 ? 0n : s[n - 1]![k - 1]! + B(k) * s[n - 1]![k]!)
    }
    if (n) cat.push(cat.reduce((t, v, i) => t + v * cat[n - 1 - i]!, 0n))
  }
  let f = 1n
  for (let n = 0; n <= N; n++) {
    if (n) f *= B(n)
    for (const mod of [null, 7n, 1000n, P, 10n ** 18n + 9n]) {
      const end = mod ? ` ${mod}` : '', cut = (v: bigint) => `${mod ? v % mod : v}`
      assert.equal(value(`fact ${n}${end}`), cut(f))
      assert.equal(value(`catalan ${n}${end}`), cut(cat[n]!), `catalan ${n}${end}`)
      for (let k = 0; k <= n; k++) {
        assert.equal(value(`C ${n} ${k}${end}`), cut(c[n]![k]!))
        assert.equal(value(`stirling ${n} ${k}${end}`), cut(s[n]![k]!))
        let p = 1n
        for (let i = 0; i < k; i++) p *= B(n - i)
        assert.equal(value(`P ${n} ${k}${end}`), cut(p))
      }
    }
  }
  // Large ones go through other code: compare it with bigints, and at a small prime with Lucas' theorem.
  let g = 1n
  for (let i = 1n; i <= 20000n; i++) g = (g * i) % P
  assert.equal(value('fact 20000 998244353'), `${g}`)
  let e = 1n
  for (let i = 1n; i <= 6000n; i++) e = (e * (6000n + i)) / i
  assert.equal(value('C 12000 6000 998244353'), `${e % P}`)
  assert.equal(value('C 12000 6000 1000000000039'), `${e % 1000000000039n}`)
  assert.equal(value('catalan 6000 998244353'), `${(e / 6001n) % P}`)
  let row = [1n]
  for (let n = 1; n <= 1100; n++) row = Array.from({ length: Math.min(n, 60) + 1 }, (_, k) => ((row[k - 1] ?? 0n) + B(k) * (row[k] ?? 0n)) % P)
  assert.equal(value('stirling 1100 60 998244353'), `${row[60]}`)
  assert.equal(value('fact 3000'), 'Too big to show')
  assert.equal(value('fact 1000000007 1000000007'), '0')
})

test('bits and mex', () => {
  assert.deepEqual(calc('bits 40'), { value: '101000', detail: 'popcount 2, highest bit 5, lowest set bit 8 (3 trailing zeros), hex 28' })
  assert.equal(calc('bits 0')?.detail, 'no bits set')
  assert.equal(value('and 12 10'), '8')
  assert.equal(value('or 12 10 1'), '15')
  assert.equal(value('xor 12 10'), '6')
  assert.equal(value('mex 0 1 3'), '2')
  assert.equal(value('mex 1 2'), '0')
  assert.equal(value('mex 2, 0, 1, 1'), '3')
})

test('every example works, and unfinished ones stay quiet', () => {
  assert.ok(CALC_HELP.length <= 12)
  for (const [q] of CALC_HELP) assert.ok(quick(q), q)
  for (const [name, q] of COMMANDS) assert.ok(calc(q) && q.toLowerCase().startsWith(`${name} `), q)
  for (const q of ['crt', 'crt 2', 'phi', 'phi 0', 'log 2 3', 'or later', 'root x', 'stirling 5', 'C 2 5', 'factor 10^21', 'egcd 5', 'xor 5']) assert.equal(calc(q), null, q)
})

test('quick enough to run on every key', t => {
  const worst = [
    'factor 9999999967*9999999943', 'factor 9999999967^2', 'phi 9999999967*9999999929', 'divisors 9999999967*9999999943', 'divisors 97821761637600', 'root 99999999999999999989',
    'log 5 123456789 9999999967', 'log 2 0 9999999967', 'fact 5000000 998244353', 'fact 200000 10^18+9', 'C 10000000 5000000 998244353', 'C 2^1000 5000', 'catalan 5000000 998244353', 'catalan 5000',
    'P 2^1000 5000', 'stirling 1000 1000 7', 'stirling 1000 500', 'stirling 10^18 5000 998244353', 'stirling 10^18 5000 10^18+9', 'fact 5000', 'isqrt 2^1024',
  ]
  for (const q of worst) {
    const start = performance.now()
    const v = value(q)
    const ms = performance.now() - start
    t.diagnostic(`${q}: ${Math.round(ms)} ms, ${v?.slice(0, 40)}`)
    assert.ok(v !== undefined, q)
    assert.ok(ms < 1500, `${q} took ${ms} ms`)
  }
})
