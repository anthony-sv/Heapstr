import { calc } from '../../shared/calc.ts'

// The contest side of the board's calculator: the same commands as in Ctrl+K, as forms to fill in.

export type Line = { /** the question, as it reads in the history and on the board */ q: string; value: string; detail: string; /** the number by itself, when the answer is one */ raw?: string }
type Field = { label: string; hint: string; /** several numbers */ list?: boolean; mod?: boolean; optional?: boolean }
export type Tool = { /** the command */ id: string; name: string; title: string; fields: Field[]; say: (v: string[]) => string }

const ANY: Field = { label: 'Modulus', hint: 'optional', mod: true, optional: true }
const mod = (hint: string): Field => ({ label: 'Modulus', hint, mod: true })
const one = (label: string, hint: string): Field => ({ label, hint })
const list = (label: string, hint: string): Field => ({ label, hint, list: true })
const under = (m: string | undefined) => (m ? ` mod ${m}` : '')
const commas = (s: string | undefined) => (s ?? '').split(' ').join(', ')

export const MODULI = ['998244353', '10^9+7']
export const GROUPS: [string, Tool[]][] = [
  ['Modular', [
    { id: 'pow', name: 'Power', title: 'a to the power b, modulo m', fields: [one('a', '2'), one('b', '10^18'), mod('998244353')], say: ([a, b, m]) => `${a}^${b}${under(m)}` },
    { id: 'inv', name: 'Inverse', title: 'Modular inverse of a', fields: [one('a', '3'), mod('998244353')], say: ([a, m]) => `inverse of ${a}${under(m)}` },
    { id: 'crt', name: 'CRT', title: 'Chinese remainder theorem', fields: [list('Remainders', '2 3'), list('Moduli', '3 5')], say: ([r, m]) => `x ≡ ${commas(r)} mod ${commas(m)}: x` },
    { id: 'log', name: 'Discrete log', title: 'Smallest x where a^x ≡ b', fields: [one('a', '3'), one('b', '13'), mod('17')], say: ([a, b, m]) => `${a}^x ≡ ${b}${under(m)}: x` },
    { id: 'root', name: 'Primitive root', title: 'Smallest primitive root of a prime', fields: [{ ...mod('998244353'), label: 'Prime' }], say: ([p]) => `primitive root of ${p}` },
  ]],
  ['Counting', [
    { id: 'c', name: 'C(n, k)', title: 'Ways to choose k out of n', fields: [one('n', '50'), one('k', '25'), ANY], say: ([n, k, m]) => `C(${n}, ${k})${under(m)}` },
    { id: 'p', name: 'P(n, k)', title: 'Ways to choose k out of n, in order', fields: [one('n', '10'), one('k', '3'), ANY], say: ([n, k, m]) => `P(${n}, ${k})${under(m)}` },
    { id: 'fact', name: 'n!', title: 'Factorial', fields: [one('n', '20'), ANY], say: ([n, m]) => `${n}!${under(m)}` },
    { id: 'catalan', name: 'Catalan', title: 'Catalan number', fields: [one('n', '10'), ANY], say: ([n, m]) => `Catalan(${n})${under(m)}` },
    { id: 'stirling', name: 'Stirling', title: 'Ways to split n items into k groups', fields: [one('n', '5'), one('k', '2'), ANY], say: ([n, k, m]) => `S(${n}, ${k})${under(m)}` },
  ]],
  ['Numbers', [
    { id: 'factor', name: 'Factors', title: 'Prime factors', fields: [one('n', '360360')], say: ([n]) => `${n}` },
    { id: 'divisors', name: 'Divisors', title: 'All divisors', fields: [one('n', '360')], say: ([n]) => `divisors of ${n}` },
    { id: 'phi', name: 'φ(n)', title: "Euler's totient", fields: [one('n', '36')], say: ([n]) => `φ(${n})` },
    { id: 'gcd', name: 'GCD', title: 'Greatest common divisor', fields: [list('Numbers', '12 18 30')], say: ([a]) => `gcd(${commas(a)})` },
    { id: 'lcm', name: 'LCM', title: 'Least common multiple', fields: [list('Numbers', '4 6 10')], say: ([a]) => `lcm(${commas(a)})` },
    { id: 'egcd', name: 'ax + by', title: 'x and y where ax + by is the gcd', fields: [one('a', '240'), one('b', '46')], say: ([a, b]) => `${a}x + ${b}y = gcd:` },
    { id: 'isqrt', name: '⌊√n⌋', title: 'Square root, rounded down', fields: [one('n', '10^19')], say: ([n]) => `⌊√${n}⌋` },
    { id: 'mex', name: 'MEX', title: 'Smallest number that is missing', fields: [list('Numbers', '0 1 3')], say: ([a]) => `mex(${commas(a)})` },
  ]],
  ['Bits', [
    { id: 'bits', name: 'Binary', title: 'Binary, with its set bits', fields: [one('n', '40')], say: ([n]) => `${n} in binary` },
    ...(['and', 'or', 'xor'] as const).map((id): Tool => ({ id, name: id.toUpperCase(), title: `${id.toUpperCase()} of all the numbers`, fields: [list('Numbers', '12 10')], say: ([a]) => (a ?? '').split(' ').join(` ${id} `) })),
  ]],
]
export const TOOLS = GROUPS.flatMap(g => g[1])

const nothing = (detail: string): Line => ({ q: '', value: '', detail })
/** The answer to a filled-in form, an empty one that says what's wrong, or null while something is missing. */
export function solve(t: Tool, typed: string[]): Line | null {
  const v = t.fields.map((f, i) => { const s = (typed[i] ?? '').trim(); return f.list ? s.split(/[\s,]+/).filter(Boolean).join(' ') : s.replace(/\s+/g, '') })
  if (t.fields.some((f, i) => !f.optional && !v[i])) return null
  let args = v.filter(Boolean).join(' ')
  if (t.id === 'crt') {
    const r = v[0]!.split(' '), m = v[1]!.split(' ')
    if (r.length !== m.length) return nothing('Give one modulus for each remainder')
    args = r.map((x, i) => `${x} ${m[i]}`).join(' ')
  } else if (t.fields.some(f => f.list) && !args.includes(' ') && t.id !== 'mex') return null
  const a = calc(`${t.id} ${args}`)
  return a ? { q: t.say(v), ...a, ...(/^-?\d+$/.test(a.value) ? { raw: a.value } : {}) } : nothing("There's no answer for these numbers")
}
