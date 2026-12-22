import assert from 'node:assert/strict'
import { test } from 'node:test'
import { piTicks, readFormula, readNumber, sample, tick, ticks } from '../shared/plot.ts'
import { cleanObjs } from '../shared/preview.ts'
import { formulas, newPlot, plotFacts, sliderOf, windowOf } from '../web/board/plots.ts'
import type { PlotObj } from '../web/board/plots.ts'

const value = (text: string, vars: Record<string, number> = {}, known = ['x', 'n']) => {
  const r = readFormula(text, known)
  if ('error' in r) throw new Error(r.error)
  return r.f(vars)
}
const error = (text: string, known = ['x']) => { const r = readFormula(text, known); return 'error' in r ? r.error : null }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)

test('formulas read as in math: precedence, powers, signs and implicit products', () => {
  near(value('1 + 2*3^2'), 19)
  near(value('-x^2', { x: 3 }), -9)
  near(value('2^-1'), 0.5)
  near(value('2x', { x: 4 }), 8)
  near(value('x(1 - x)', { x: 2 }), -2)
  near(value('2pi'), 2 * Math.PI)
  near(value('|x - 5|', { x: 2 }), 3)
  near(value('sin(x)/x', { x: 2 }), Math.sin(2) / 2)
})

test('the symbols pasted from math are understood', () => {
  near(value('1 − x²/6', { x: 2 }), 1 - 4 / 6)
  near(value('2π'), 2 * Math.PI)
  near(value('3 × 4 · 2'), 24)
})

test('sums and products run over a counter, with the slider letter as a bound', () => {
  near(value('sum(k, 1, 4, k)'), 10)
  near(value('prod(k, 1, n, 1 - x^2/(k^2 pi^2))', { x: 2, n: 3 }), [1, 2, 3].reduce((p, k) => p * (1 - 4 / (k * k * Math.PI ** 2)), 1))
  // The counter is only known inside its own sum.
  assert.match(error('sum(k, 1, 3, k) + k')!, /Unknown name "k"/)
  // A sum never runs forever.
  assert.ok(Number.isFinite(value('sum(k, 1, 1e9, 1/k^2)')))
})

test('mistakes are named instead of drawn', () => {
  assert.match(error('sin(x')!, /Missing "\)"/)
  assert.match(error('3 +')!, /stops too early/)
  assert.match(error('xn', ['x', 'n'])!, /write x\*n/)
  assert.match(error('toString(x)')!, /Unknown name/)
  assert.match(error('2 $ 3')!, /can't be read/)
  assert.equal(error(''), 'Type a formula, like sin(x)/x')
})

test('a gap of one point, like sin(x)/x at 0, is filled; a real break splits the curve', () => {
  const sinc = readFormula('sin(x)/x', ['x'])
  assert.ok(!('error' in sinc))
  const runs = sample(sinc.f, {}, -1, 1, -2, 2, 4)
  assert.equal(runs.length, 1)
  near(runs[0]![2]![1], 1)
  const tan = readFormula('tan(x)', ['x'])
  assert.ok(!('error' in tan))
  assert.ok(sample(tan.f, {}, -3, 3, -2, 2).length >= 2)
})

test('axis marks are round numbers, or multiples of π', () => {
  assert.deepEqual(ticks(-1, 4.5), [-1, 0, 1, 2, 3, 4])
  assert.deepEqual(piTicks(-2 * Math.PI, 2 * Math.PI).map(t => t[1]), ['−2π', '−π', 'π', '2π'])
  assert.deepEqual(piTicks(0, Math.PI).map(t => t[1]), ['π/2', 'π'])
  near(readNumber('-3pi')!, -3 * Math.PI)
  assert.equal(readNumber('x'), null)
  assert.deepEqual([50000, 150000, 2e6, 5000, 0.5, 12345, -2.5e4].map(tick), ['50k', '150k', '2M', '5000', '0.5', '12350', '-25k'])
})

test('a plot keeps its window as typed, and its slider inside its bounds', () => {
  const p: PlotObj = { ...newPlot({ x: 0, y: 0 }), range: ['-3pi', '3pi', '-1', '1'], slider: { name: 'n', min: '1', max: '10', value: 40 } }
  near(windowOf(p)!.x0, -3 * Math.PI)
  assert.equal(sliderOf(p)!.value, 10)
  assert.equal(sliderOf(p)!.step, 1)
  assert.equal(windowOf({ ...p, range: ['3', '1', '0', '1'] }), null)
  assert.deepEqual(formulas({ ...p, fns: ['n*x'] }).map(r => 'error' in r), [false])
  assert.deepEqual(plotFacts({ ...p, fns: ['x', 'y'] }), ['y2: Unknown name "y"'])
})

test('plots survive saving and loading, and bad ones are dropped', () => {
  const p = newPlot({ x: 5, y: 6 })
  assert.equal(cleanObjs({ objs: [p] }).length, 1)
  assert.equal(cleanObjs({ objs: [{ ...p, fns: [] }] }).length, 0)
  assert.equal(cleanObjs({ objs: [{ ...p, range: ['0', '1'] }] }).length, 0)
  assert.equal(cleanObjs({ objs: [{ ...p, slider: { name: 'nn', min: '1', max: '2', value: 1 } }] }).length, 0)
})
