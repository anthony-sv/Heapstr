import test from 'node:test'
import assert from 'node:assert/strict'
import type { Trace, Vars } from '../shared/lesson.ts'
import { cleanObjs } from '../shared/preview.ts'
import { asForest, forestPlaces, heapPlaces, maskWidth, pointersInto, windowOf } from '../web/learn/draw.ts'
import { historyOf, toObjs } from '../web/board/fromTrace.ts'
import { readHints, withHints } from '../shared/hints.ts'
import { erase, insert, setFacts, sortedOf, treeOf } from '../web/board/sets.ts'
import type { SetObj } from '../web/board/sets.ts'
import { build } from '../shared/rbtree.ts'

const trace = (steps: Vars[], pointers: Trace['pointers'] = []): Trace => ({ pointers, steps: steps.map((vars, i) => ({ line: i + 1, vars, stack: [], out: 0 })), out: '', error: null, cut: false, reads: [] })
const num = (v: string | number) => ({ t: 'scalar' as const, v: String(v) })
const list = (...v: (string | number)[]) => ({ t: 'list' as const, v: v.map(String) })

test('two pointers make a window with its size and sum, and a pointer may sit at the end', () => {
  const a = list(2, 1, 3, 2), t = trace([{ a, l: num(1), r: num(3) }], [['a', 'l', 0], ['a', 'r', 0]])
  const p = pointersInto(t, t.steps[0]!.vars, 'a', 0, 4)
  assert.deepEqual(windowOf(p, a.v), { from: 1, to: 3, size: 3, sum: '6' })
  // r == n: a half-open window, drawn up to the last value.
  const half = { a, l: num(2), r: num(4) }
  assert.deepEqual(pointersInto(t, half, 'a', 0, 4), [{ name: 'l', i: 2 }])
  const both = pointersInto(t, half, 'a', 0, 4, true)
  assert.deepEqual(both, [{ name: 'l', i: 2 }, { name: 'r', i: 4 }])
  assert.deepEqual(windowOf(both, a.v), { from: 2, to: 3, size: 2, sum: '5' })
  // Crossed pointers are no window, and words have no sum.
  assert.equal(windowOf([{ name: 'l', i: 3 }, { name: 'r', i: 1 }], a.v), null)
  assert.equal(windowOf([{ name: 'lo', i: 0 }, { name: 'hi', i: 1 }], ['x', 'y'])!.sum, null)
})

test('union-find is recognised only once it was p[i] = i', () => {
  const start = list(0, 1, 2, 3), later = list(0, 0, 0, 2)
  const t = trace([{ p: start }, { p: later }])
  assert.deepEqual(asForest(t, 'p', later), { first: 0, parent: [0, 0, 0, 2] })
  // Prefix sums can look like parents, but never started as p[i] = i.
  assert.equal(asForest(trace([{ p: list(0, 0, 1, 1) }]), 'p', list(0, 0, 1, 1)), null)
  // Counting from 1 leaves place 0 out.
  const one = trace([{ par: list(0, 1, 2, 3), n: num(3) }, { par: list(0, 1, 1, 1), n: num(3) }])
  assert.equal(asForest(one, 'par', list(0, 1, 1, 1))!.first, 1)
  // But not when n says there are four, when there is no n, or when anything ever joined 0.
  assert.equal(asForest(trace([{ par: list(0, 1, 2, 3) }, { par: list(0, 1, 1, 1) }]), 'par', list(0, 1, 1, 1))!.first, 0)
  const four = trace([{ par: list(0, 1, 2, 3), n: num(4) }, { par: list(0, 1, 1, 1), n: num(4) }])
  assert.equal(asForest(four, 'par', list(0, 1, 1, 1))!.first, 0)
  const joined = trace([{ par: list(0, 1, 2, 3), n: num(3) }, { par: list(0, 0, 2, 3), n: num(3) }, { par: list(0, 1, 1, 1), n: num(3) }])
  assert.equal(asForest(joined, 'par', list(0, 1, 1, 1))!.first, 0)
  // A cycle is not a forest.
  assert.equal(asForest(trace([{ p: start }]), 'p', list(1, 0, 2, 3)), null)
  const f = forestPlaces({ first: 0, parent: [0, 0, 0, 2] })
  assert.equal(f.at.get(3)!.y > f.at.get(2)!.y && f.at.get(2)!.y > f.at.get(0)!.y, true)
})

test('masks show as many bits as they ever need', () => {
  const t = trace([{ mask: num(1) }, { mask: num(13) }, { cnt: num(13) }])
  assert.equal(maskWidth(t, 'mask', num(1)), 4)
  assert.equal(maskWidth(t, 'cnt', num(13)), 0)
  assert.equal(maskWidth(trace([{ mask: num(3), n: num(6) }]), 'mask', num(3)), 6)
})

test('a heap is laid out level by level', () => {
  const h = heapPlaces(5)
  assert.equal(h.at[0]!.y < h.at[1]!.y, true)
  assert.equal(h.at[1]!.y, h.at[2]!.y)
  assert.equal(h.at[3]!.x < h.at[1]!.x && h.at[1]!.x < h.at[4]!.x, true)
})

test('Put on board makes a set with its iterators, and union-find', () => {
  const s = { t: 'set' as const, v: ['1', '5', '9'], sorted: true }
  const vars: Vars = { s, it: { t: 'scalar', v: '1', iter: true }, p: list(0, 0, 0, 2) }
  const t = trace([{ p: list(0, 1, 2, 3) }, vars], [['s', 'it', 0]])
  const { objs } = toObjs(t, vars, {}, {}, { x: 0, y: 0 })
  const set = objs.find(o => o.type === 'set') as { items: string[]; its?: unknown }
  assert.deepEqual([set.items, set.its], [['1', '5', '9'], [{ name: 'it', i: 1 }]])
  const dsu = objs.find(o => o.type === 'dsu') as { parent: number[]; size: number[] }
  assert.deepEqual([dsu.parent, dsu.size], [[1, 1, 1, 3], [4, 1, 2, 1]])
  // The iterator is not also a plain number.
  assert.ok(!objs.some(o => o.type === 'vars' && o.vars.some(([k]) => k === 'it')))
  assert.equal(cleanObjs({ objs }).length, objs.length)
})

test('a[l++] and a[++r] still make l and r pointers into a', async () => {
  const { instrument } = await import('../shared/instrument.ts')
  const p = instrument('int main() { int a[5]; int l = 0, r = 0; while (r < 4) { a[++r] = 1; l += a[l++]; } }').pointers
  assert.deepEqual(p.map(x => x.join()).sort(), ['a,l,0', 'a,r,0'])
})

test('heapstr: comments name what a variable is, and say which ones made no sense', () => {
  const h = readHints(`int p[9]; // heapstr: p is a union-find
# heapstr: l r window over a; i into b
/* heapstr: mask has 12 bits */
// heapstr: a heap
// heapstr: g plain
// heapstr: just words`)
  assert.deepEqual(h.as, { p: 'forest', mask: 'bits', a: 'heap', g: 'plain' })
  assert.deepEqual(h.bits, { mask: 12 })
  assert.deepEqual(h.windows, [['l', 'r', 'a']])
  assert.deepEqual(h.into, [['l', 'a'], ['r', 'a'], ['i', 'b']])
  assert.deepEqual(h.bad, ['just words'])
})

test('a hint overrides the guesses: any name for union-find, bits and windows, and plain turns them off', () => {
  const code = '// heapstr: boss2 union-find; flags bits 6; x y window over a; p plain'
  const t = withHints(trace([{ boss2: list(1, 1, 2), flags: num(5), a: list(4, 5, 6), x: num(0), y: num(1), p: list(0, 1, 2) }, { p: list(0, 0, 0) }]), code)
  assert.deepEqual(asForest(t, 'boss2', list(1, 1, 2))?.parent, [1, 1, 2])
  assert.equal(maskWidth(t, 'flags', num(5)), 6)
  assert.equal(asForest(t, 'p', list(0, 0, 0)), null)
  const p = pointersInto(t, t.steps[0]!.vars, 'a', 0, 3)
  assert.deepEqual(p, [{ name: 'x', i: 0 }, { name: 'y', i: 1 }])
  assert.deepEqual(windowOf(p, ['4', '5', '6'], [['x', 'y']]), { from: 0, to: 1, size: 2, sum: '9' })
})

test("a board set's tree follows its inserts and erases, as GCC's would", () => {
  const less = (a: string, b: string) => +a < +b
  let o: SetObj = { id: 's', x: 0, y: 0, type: 'set', name: 's', items: [], tree: true }
  o = insert(o, '5 1 9 3 7 2 8')
  o = erase(o, '5')
  o = insert(o, '6')
  assert.deepEqual(o.log, ['+5', '+1', '+9', '+3', '+7', '+2', '+8', '*5', '+6'])
  assert.deepEqual(treeOf(o).shape, build(o.log!, less, false).shape)
  assert.deepEqual(treeOf(o).values, sortedOf(o))
  // Erasing reshapes the tree: it is not the tree of inserting what is left.
  assert.notDeepEqual(treeOf(o).shape, build(o.items.map(v => `+${v}`), less, false).shape)
  // A set from before the log, or one whose log doesn't add up, is built from its values.
  const old = treeOf({ ...o, log: undefined })
  assert.deepEqual(old.values, sortedOf(o))
  assert.deepEqual(treeOf({ ...o, log: ['+1'] }).values, sortedOf(o))
  assert.ok(setFacts({ ...o, q: '4' }).some(f => /^lower_bound looks at \d nodes$/.test(f)))
  assert.deepEqual(cleanObjs({ objs: [o] }).length, 1)
})

test('Put on board gives a set the history it was built with', () => {
  const set = (...v: number[]) => ({ t: 'set' as const, v: v.map(String), sorted: true })
  const t = trace([{}, { s: set(5) }, { s: set(1, 5) }, { s: set(1, 5, 9) }, { s: set(1, 9) }, { s: set(1, 2, 9) }])
  assert.deepEqual(historyOf(t, 's', ['1', '9']), ['+5', '+1', '+9', '-5'])
  const objs = toObjs(withHints(t, '// heapstr: s tree'), t.steps[5]!.vars, {}, {}, { x: 0, y: 0 }).objs
  const s = objs.find(o => o.type === 'set') as SetObj
  assert.equal(s.tree, true)
  assert.deepEqual(s.log, ['+5', '+1', '+9', '-5', '+2'])
})
