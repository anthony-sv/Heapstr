import test from 'node:test'
import assert from 'node:assert/strict'
import { diff, settle, startOf } from '../shared/lesson.ts'
import type { Trace, Vars } from '../shared/lesson.ts'
import { cleanObjs } from '../shared/preview.ts'
import { bounds, box } from '../web/board/model.ts'
import type { ArrayObj, GraphObj, GridObj, Obj } from '../web/board/model.ts'
import { placeGraphs } from '../web/learn/draw.ts'
import { clear, problemOf, toInput, toObjs } from '../web/board/fromTrace.ts'
import { cleanup, tracePython } from '../server/toolchains.ts'

test.after(cleanup)
const at = { id: 'x', x: 0, y: 0 }
const array = (cells: string[], str = false): ArrayObj => ({ ...at, type: 'array', name: 'a', str, cells, pointers: [], marks: [] })
const graph = (edges: GraphObj['edges'], n = 3): GraphObj => ({ ...at, type: 'graph', name: 'g', directed: false, edges, nodes: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: i * 60, y: 0 })) })
const trace = (p: Partial<Trace>): Trace => ({ pointers: [], steps: [], out: '', error: null, cut: false, reads: [], ...p })

test('drawings become contest input', () => {
  assert.equal(toInput(array(['3', '1', '-4'])), '3\n3 1 -4\n')
  assert.equal(toInput(array(['a', 'b'], true)), '2\nab\n')
  assert.equal(toInput(graph([{ a: 1, b: 2 }, { a: 2, b: 3 }])), '3 2\n1 2\n2 3\n')
  assert.equal(toInput(graph([{ a: 1, b: 2, w: '7' }, { a: 2, b: 3 }])), '3 2\n1 2 7\n2 3 1\n')
  const grid = (nums: boolean, rows: string[][]): GridObj => ({ ...at, type: 'grid', name: 'g', nums, rows, palette: '', marks: [] })
  assert.equal(toInput(grid(false, [['.', '#'], ['#', '.']])), '2 2\n.#\n#.\n')
  assert.equal(toInput(grid(true, [['1', '2', '3']])), '1 3\n1 2 3\n')
})

test('a moment of a recording becomes objects of every kind', () => {
  const list = (v: string[]) => ({ t: 'list' as const, v })
  const vars: Vars = {
    n: { t: 'scalar', v: '3' }, i: { t: 'scalar', v: '1' }, s: { t: 'scalar', v: 'abc', chars: ['a', 'b', 'c'] }, word: { t: 'scalar', v: 'hi', chars: ['h', 'i'] },
    a: list(['5', '6', '7']), maze: list(['.#.', '...']), names: list(['ann', 'bob']), adj: { t: 'rows', v: [['1'], ['0', '2'], ['1']] }, dp: { t: 'rows', v: [['0', '1'], ['2', '3']] }, uneven: { t: 'rows', v: [['9', '9'], ['9']] },
    count: { t: 'dict', v: [['x', '2']] }, seen: { t: 'set', v: ['1'] }, huge: { t: 'big', n: 500 },
  }
  const t = trace({ pointers: [['a', 'i', 0], ['s', 'i', 0]], steps: [{ line: 1, vars, stack: [], out: 0 }] })
  const { objs, skipped } = toObjs(t, vars, diff({ ...vars, a: list(['5', '0', '7']) }, vars), placeGraphs(t), { x: 10, y: 20 })
  const by = (name: string) => objs.find(o => 'name' in o && o.name === name) as Obj
  assert.deepEqual(skipped, ['huge'])
  assert.deepEqual(objs[0]!.type === 'vars' && objs[0]!.vars, [['n', '3'], ['i', '1'], ['word', 'hi']])
  const a = by('a')
  assert.ok(a.type === 'array' && a.base === 0)
  assert.deepEqual([a.marks, a.pointers], [[1], [{ name: 'i', i: 1 }]])
  const maze = by('maze'), names = by('names'), adj = by('adj'), dp = by('dp'), uneven = by('uneven'), s = by('s')
  assert.ok(maze.type === 'grid' && !maze.nums && maze.rows[0]!.join('') === '.#.')
  assert.ok(names.type === 'array' && !names.str)
  assert.ok(s.type === 'array' && s.str)
  assert.ok(adj.type === 'graph' && adj.nodes.length === 3 && adj.edges.length === 2)
  assert.ok(dp.type === 'grid' && dp.nums)
  assert.ok(uneven.type === 'grid' && uneven.rows.every(r => r.length === 2))
  assert.equal(cleanObjs({ objs }).length, objs.length, 'the board accepts all of them')
  for (const [i, p] of objs.entries()) for (const q of objs.slice(i + 1)) assert.ok(box(q).y >= box(p).y + box(p).h, 'stacked without overlap')
})

test('a graph you drew keeps its places in the recording', () => {
  const vars: Vars = { adj: { t: 'rows', v: [[], ['2', '3'], ['1'], ['1']] } }
  const half: Vars = { adj: { t: 'rows', v: [[], ['2', '3'], ['1'], []] } }
  const t = trace({ steps: [half, vars].map(v => ({ line: 1, vars: v, stack: [], out: 0 })) })
  const mine = graph([{ a: 2, b: 1 }, { a: 1, b: 3 }])
  mine.nodes = [{ id: 1, x: 200, y: 50 }, { id: 2, x: 100, y: 300 }, { id: 3, x: 400, y: 90 }]
  const of = (g: GraphObj) => { const p = placeGraphs(t, [g]).adj!; return [p.get(2)!.x - p.get(1)!.x, p.get(2)!.y - p.get(1)!.y] }
  assert.deepEqual(of(mine), [-100, 250])
  assert.notDeepEqual(of({ ...mine, edges: [{ a: 2, b: 1 }, { a: 2, b: 3 }] }), [-100, 250], 'a different graph is laid out afresh')
})

test('new drawings land beside what is there', () => {
  const made = clear([array(['1', '2']), { ...array(['1']), y: 100 }], [{ ...array(['1', '2', '3']), x: 20 }])
  assert.ok(bounds(made)!.x >= 20 + 3 * 42)
  assert.equal(made[0]!.x, made[1]!.x)
})

test('what went wrong is said plainly', async t => {
  const run = async (code: string, input: string) => { try { return problemOf(settle(await tracePython(code, input)), input) } catch (e) { if (/needs Python/.test((e as Error).message)) return t.skip(); throw e } }
  assert.equal(await run('n = int(input())\nprint(n)', '3'), null)
  assert.match((await run('n = int(input())\nprint(n)', ''))!, /^Line 1: the program wanted more input than it got, because the input is empty/)
  assert.match((await run('import sys\ninput = sys.stdin.readline\nn = int(input())\nm = int(input())', '3\n'))!, /^Line 4: the program wanted more input than it got\. /)
  assert.match((await run('a = [1]\nprint(a[3])', ''))!, /^Line 2: IndexError/)
  assert.match((await run('while True:\n    x = 1', ''))!, /^The recording was full after 3,000 steps/)
  assert.match((await run('def (', ''))!, /^Line 1: SyntaxError/)
})

test('reading the input is skipped, but not a main loop that also reads', () => {
  const at = (lines: number[], reads: number[]) => startOf(trace({ reads, steps: lines.map(line => ({ line, vars: {}, stack: [], out: 0 })) }))
  // n, then a loop that only reads: the drawing starts after it.
  assert.equal(at([1, 2, 3, 2, 3, 2, 3, 5, 6, 7], [1, 3]), 7)
  // Each query is read and then answered: the drawing starts with the first answer.
  assert.equal(at([1, 2, 3, 4, 5, 6, 7, 2, 3, 4, 5, 6, 7, 2, 3], [1, 3]), 3)
  // Or prints its answer at once.
  const printed = trace({ reads: [1, 3], steps: [1, 2, 3, 4, 2, 3, 4].map((line, i) => ({ line, vars: {}, stack: [], out: i > 3 ? 2 : 0 })) })
  assert.equal(startOf(printed), 3)
})
