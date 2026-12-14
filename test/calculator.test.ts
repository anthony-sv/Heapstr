import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, quick } from '../shared/calculator.ts'
import type { Options } from '../shared/calculator.ts'
import { COMMANDS } from '../shared/calc.ts'
import { solve, TOOLS } from '../web/board/contest.ts'

const get = (q: string, o?: Options) => { const r = evaluate(q, o); return 'error' in r ? `! ${r.error}` : r.value }
const detail = (q: string) => { const r = evaluate(q); return 'error' in r ? `! ${r.error}` : r.detail }
const all = (cases: Record<string, string>, o?: Options) => { for (const [q, want] of Object.entries(cases)) assert.equal(get(q, o), want, q) }

test('everyday arithmetic', () => all({
  '1 + 2 * 3': '7', '(1 + 2) * 3': '9', '7 / 2': '3.5', '6 / 2': '3', '7 // 2': '3', '-7 // 2': '-4', '7 % 3': '1', '-7 % 3': '2', '7 mod 3': '1',
  '0.1 + 0.2': '0.3', '.5 * 4': '2', '1.5e3': '1500', '2e-3': '0.002', '1 / 3': '0.3333333333333', '1e-9': '1e-9', '1,000,000 + 1': '1000001',
  '2 × 3 ÷ 4 − 1': '0.5', '3²': '9', '10 - 2 - 3': '5', '100 / 10 / 5': '2', '(2 + 3': '5', '105 + 1': '106', '1018 * 1': '1018', '-5 + 2': '-3',
}))
test('powers and factorials stay exact', () => {
  all({
    '2^10': '1024', '2^3^2': '512', '-2^2': '-4', '(-2)^2': '4', '2^-1': '0.5', '2 ** 5': '32', '5!': '120', '3!!': '720', '2^3!': '64', '-3!': '-6', '0^0': '1', '(-1)^(10^30)': '1', '(-1)^(10^30 + 1)': '-1',
    '2^100': '1267650600228229401496703205376', '25!': '15511210043330985984000000', '2 * 10^18': '2000000000000000000', '9^0.5': '3', '(-8)^(1/3)': '! That has no real answer',
  })
  assert.equal(evaluate('2^2000').hasOwnProperty('error'), false)
})
test('functions, with or without brackets', () => all({
  'sqrt(16)': '4', 'sqrt 2': '1.414213562373', '√9 + 1': '4', 'sqrt 10^18': '1000000000', 'cbrt 27': '3', 'ln e': '1', 'log 1000': '3', 'log 2^10': '3.01029995664', 'log2 2^200': '200', 'log(8, 2)': '3', 'log(3, 13, 17)': '4',
  'sin pi': '0', 'cos pi': '-1', 'sin(pi / 2) + 1': '2', '2pi': '6.28318530718', '2(3 + 4)': '14', '(1 + 2)(3 + 4)': '21', 'sin 0 cos 0': '0', '2 sin(pi/2)': '2', 'cos 2pi': '1', 'ln2': '0.6931471805599',
  'min(3, 1, 2)': '1', 'max(3, 10^20)': '100000000000000000000', 'gcd(84, 126)': '42', 'lcm(4, 6)': '12', 'abs(-5)': '5', 'floor(7/2)': '3', 'ceil(7/2)': '4', 'floor(-7/2)': '-4', 'round 2.6': '3', 'hypot(3, 4)': '5', 'root(27, 3)': '3', 'pow(2, 10)': '1024', 'pow(2, 10, 1000)': '24',
  'sin -pi/2': '0', 'floor(10^30 / 7)': `${10n ** 30n / 7n}`, 'sqrt(abs(-16))': '4', 'sqrt(1 + sqrt(9)) * 2': '4',
}))
test('degrees', () => all({ 'sin 30': '0.5', 'cos 60': '0.5', 'tan 45': '1', 'asin 0.5': '30', 'sin 360': '0', 'cos 90': '0', 'tan 90': "! tan isn't defined there", 'atan2(1, 1)': '45' }, { deg: true }))
test('bits', () => all({ '5 xor 3': '6', '12 and 10': '8', '12 | 3': '15', '1 << 40': '1099511627776', '-5 >> 1': '-3', '1 + 1 << 3': '16', '0xff + 0b11': '258', '6 & 3 | 8': '10' }))
test('the previous answer', () => {
  assert.equal(get('ans + 1', { ans: '41' }), '42')
  assert.equal(get('ans^2', { ans: '-3' }), '9')
  assert.equal(get('ans * 2', { ans: '1.5e-7' }), '3e-7')
  assert.equal(get('inv ans 7', { ans: '3' }), '5')
  assert.equal(get('ans'), '! There is no answer to use yet')
})
test('contest commands work both ways', () => {
  all({ 'inv 3 998244353': '332748118', 'C(50, 25)': '126410606437752', 'C(10^5, 3, 10^9+7)': `${(100000n * 99999n * 99998n / 6n) % 1000000007n}`, 'C(5, 2) * 2': '20', '1 + phi(36) / inv(3, 7)': '3.4', 'phi(36)': '12', 'mex(0, 1, 3)': '2' })
  assert.match(get('inv 3'), /For example: inv 3 998244353/)
})
test('what is said about the answer', () => {
  assert.equal(detail('2^31 - 1'), 'fits 32-bit')
  assert.equal(detail('2^31'), 'fits 64-bit, overflows 32-bit')
  assert.equal(detail('2^63'), 'overflows 64-bit, 19 digits')
  assert.equal(detail('-2^63'), 'fits 64-bit, overflows 32-bit')
  assert.equal(detail('-7 % 3'), 'fits 32-bit. C++ gives -1')
  assert.equal(detail('10^18 / 7'), `rounds down to ${10n ** 18n / 7n}`)
  assert.equal(detail('-7 / 2'), 'rounds down to -4')
  assert.equal(detail('sqrt 10^19'), 'rounds down to 3162277660')
})
test('mistakes get a reason', () => {
  for (const q of ['', '1 +', '(', 'sin', '1 / 0', '5 % 0', '2 3', 'foo', '* 3', '1 + 2)', 'sqrt -4', 'ln 0', '(-3)!', '2.5!', '10^10^10', '9^9^9', '99999!', '1 $ 2', '1..2', '(1, 2)', '1e99999', '0^-1', '1 << 99999999', '('.repeat(5000), 'atan2(1)', 'sqrt(1, 2)', 'mod(5)', '1.5 xor 2'])
    assert.match(get(q), /^! .{6,}/, q)
})
test('agrees with exact arithmetic on random expressions', () => {
  let seed = 7
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  type E = { s: string; v: bigint }
  const make = (d: number): E => {
    if (!d || !rnd(4)) { const v = rnd(50); return { s: `${v}`, v: BigInt(v) } }
    const a = make(d - 1), b = make(d - 1), k = rnd(5), fl = (x: bigint, y: bigint) => (x - (((x % y) + y) % y)) / y
    if (k === 0) return { s: `(${a.s} + ${b.s})`, v: a.v + b.v }
    if (k === 1) return { s: `(${a.s}-${b.s})`, v: a.v - b.v }
    if (k === 2 || b.v <= 0n) return { s: `${a.s}*${b.s}`, v: a.v * b.v }
    return k === 3 ? { s: `(${a.s} // (${b.s}))`, v: fl(a.v, b.v) } : { s: `(${a.s} % (${b.s}))`, v: ((a.v % b.v) + b.v) % b.v }
  }
  for (let i = 0; i < 3000; i++) { const e = make(5); assert.equal(get(e.s), `${e.v}`, e.s) }
})
test('the command box only answers calculations', () => {
  for (const q of ['run', 'two sum', '2sat', 'open: 2-sat', 'stress', 'e', 'pi', 'insert fenwick 2', 'theme', '42', '1 + ']) assert.equal(quick(q), null, q)
  for (const q of ['2+2', 'sqrt 2', 'sin(1)', 'gcd 4 6', '5!', '5 xor 3', '2pi', '1e5']) assert.ok(quick(q), q)
})
test('every form works with its own example', () => {
  for (const t of TOOLS) {
    const r = solve(t, t.fields.map(f => (f.optional ? '' : f.hint)))
    assert.ok(r?.value && r.q && !/undefined/.test(r.q), t.name)
    assert.ok(COMMANDS.has(t.id), t.id)
    assert.equal(solve(t, []), null, `${t.name} waits for numbers`)
  }
  const crt = TOOLS.find(t => t.id === 'crt')!
  assert.equal(solve(crt, ['2, 3 2', '3 5 7'])?.value, '23')
  assert.equal(solve(crt, ['2 3', '3'])?.value, '')
  assert.deepEqual(solve(TOOLS.find(t => t.id === 'c')!, ['10 ^ 5', '3', '10^9+7'])?.q, 'C(10^5, 3) mod 10^9+7')
})
