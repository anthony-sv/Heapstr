import assert from 'node:assert/strict'
import { test } from 'node:test'
import katex from 'katex'
import { readFormula, tokens } from '../shared/plot.ts'
import { markTex, toTex } from '../shared/plottex.ts'

/** Without the spaces and \nolimits that only matter to the drawing. */
const tex = (s: string) => toTex(s).replace(/\\nolimits |\\mathopen\{\}/g, '').replace(/\\math(op|bin|ord)\{((?:[^{}]|\{[^{}]*\})*)\}/g, '$2').replace(/\s+/g, ' ')
const draws = (t: string) => katex.renderToString(t, { strict: false, trust: true, throwOnError: true, maxExpand: 2000 })

test('formulas are drawn as they are read', () => {
  const want: [string, string][] = [
    ['sin(x)/x', '\\frac{\\sin\\left(x\\right)}{x}'],
    ['(x+1)/(x-1)', '\\frac{x+1}{x-1}'],
    ['1/2x', '\\frac{1}{2}x'], // (1/2)x, which is how it is plotted
    ['x^2/6', '\\frac{x^{2}}{6}'],
    ['x^(n+1)', 'x^{n+1}'],
    ['(x+1)^2', '\\left(x+1\\right)^{2}'],
    ['2^-1', '2^{-1}'],
    ['-x^2', '-x^{2}'], ['-pi/2', '-\\frac{\\pi}{2}'], ['-(x+1)/2', '-\\frac{x+1}{2}'], ['(-x)/2', '\\frac{-x}{2}'],
    ['sin(x)^2', '\\sin^{2}\\left(x\\right)'],
    ['sqrt(x)', '\\sqrt{x}'],
    ['exp(x)^2', '\\left(e^{x}\\right)^{2}'],
    ['2*x', '2x'], ['2*3', '2\\cdot 3'.replace(' ', '')], ['2 3', '2\\cdot 3'], ['2pi', '2\\pi'], ['2π', '2\\pi'], ['x²', 'x^{2}'],
    ['2*-x', '2\\left(-x\\right)'],
    ['|x-5|', '\\left|x-5\\right|'],
    ['sum(k,1,n,1/k^2)', '\\sum\\limits_{k=1}^{n}\\frac{1}{k^{2}}'],
    ['sum(k,1,n,k)*x', '\\left(\\sum\\limits_{k=1}^{n}k\\right)x'], // x is not part of the sum
    ['prod(k,1,n,1-x)', '\\prod\\limits_{k=1}^{n}\\left(1-x\\right)'],
    ['2e5', '2\\cdot 10^{5}'],
  ]
  for (const [s, t] of want) { assert.equal(tex(s), t, s); draws(toTex(s)) }
  assert.equal(toTex(''), '')
})
test('every half-typed formula can be drawn, with each piece in its place', () => {
  const all = ['sin(x)/x', '1 - x^2/(k^2 pi^2)', 'prod(k, 1, n, 1 - x²/(k^2 π^2))', 'sqrt(|x - 1|)^3 * log2(x)', 'exp(-x^2/2)/sqrt(2pi)', 'floor(x) + fact(n)', 'sum(k, 1, 2, k, 4)', '2 $ 3)) \\{}%#&_^~ " ,(', '))(', '/^*', 'sum()', 'x1_a + 1.5e-3', '.5x', 'toString(x)']
  for (const s of all) for (let n = 0; n <= s.length; n++) for (const part of [s.slice(0, n), s.slice(n)]) for (const o of [{}, { at: true }, { at: true, edit: true }]) {
    const t = toTex(part, o)
    assert.doesNotThrow(() => draws(t), `${part} as ${t}`)
    if (!('at' in o)) continue
    // Whatever is a name or a number in the text is drawn once, unless it became a symbol of its own.
    const leaves = [...t.matchAll(/a=(\d+),b=(\d+),leaf=1/g)].map(m => `${m[1]}-${m[2]}`)
    assert.equal(new Set(leaves).size, leaves.length, part)
    for (const k of tokens(part)) if (k.t === 'num' || k.t === 'bad') assert.ok(leaves.includes(`${k.a}-${k.b}`), `${part}: ${k.v} is missing`)
  }
})
test('places in the text survive the marks pasted from math', () => {
  assert.deepEqual(tokens('x² − π').map(t => [t.v, t.a, t.b]), [['x', 0, 1], ['^', 1, 1], [2, 1, 2], ['-', 3, 4], ['pi', 5, 6]])
  const r = readFormula('x² − π', ['x'])
  assert.ok(!('error' in r) && Math.abs(r.f({ x: 3 }) - (9 - Math.PI)) < 1e-9)
})
test('the numbers of an axis are drawn as math too', () => {
  assert.deepEqual(['−2π', 'π/2', '−3π/2', '50k', '1.00e+5', '-2.50e-7', '0.5'].map(s => markTex(s).replace(/\\pi /g, 'P')), ['-2P', '\\frac{P}{2}', '-\\frac{3P}{2}', '50\\mathrm{k}', '10^{5}', '2.5'.replace('2.5', '-2.5\\cdot 10^{-7}'), '0.5'])
})
