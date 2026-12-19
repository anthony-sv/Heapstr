import test from 'node:test'
import assert from 'node:assert/strict'
import { arrayFacts, caseToObjs, graphFacts, box, covers, dropErased, isErased, objsToCase, place, rub, syncSizes, textToObjs } from '../web/board/model.ts'
import type { ArrayObj, GraphObj, Obj, StrokeObj } from '../web/board/model.ts'
import { renderNote } from '../web/markdown.ts'
import { parseShape, readInput, writeInput } from '../shared/shape.ts'

const at = { x: 0, y: 0 }
const kinds = (t: string) => textToObjs(t, at).map(o => o.type)

test('pasted text becomes the right object', () => {
  assert.deepEqual(kinds('5 3 1'), ['array'])
  assert.deepEqual(kinds('[5, 3, 1]'.replace(/[[\]]/g, '')), ['array'])
  assert.deepEqual(kinds('1 2\n2 3\n3 1'), ['graph'])
  assert.deepEqual(kinds('3 3\n1 2\n2 3\n3 1'), ['vars', 'graph'])
  assert.deepEqual(kinds('..#\n#..'), ['grid'])
  assert.deepEqual(kinds('1 2 3\n4 5 6'), ['grid'])
  assert.deepEqual(kinds('hello there'), ['text'])
})

test('a test survives the trip to the board and back', () => {
  for (const [s, input] of [
    ['n k\na[n]\ngraph n m w'.replace('n k', 'n m k'), '3 2 7\n4 5 6\n1 2 9\n2 3 8\n'],
    ['n m\ngrid g[n][m] .#', '2 3\n..#\n#..\n'],
    ['str s\nn\ntree n', 'abc\n3\n1 2\n1 3\n'],
    ['n q\na[n]\nrows q: l r', '2 1\n5 6\n1 2\n'],
  ] as const) {
    const shape = parseShape(s)
    assert.equal(writeInput(shape, [objsToCase(caseToObjs(readInput(shape, input)[0]!, at, true))]), input)
  }
})

test('facts', () => {
  const g = textToObjs('1 2\n2 3\n2 4', at)[0] as GraphObj
  assert.deepEqual(graphFacts(g), ['4 nodes', '3 edges', 'tree', 'diameter 2'])
  const a = textToObjs('3 0 1', at)[0] as ArrayObj
  assert.deepEqual(arrayFacts(a), ['n 3', 'sum 4', 'min 0', 'max 3', 'mex 2', 'xor 2', 'inversions 2'])
})

test('sizes follow the objects they measure', () => {
  const shape = parseShape('n k\na[n]\nb[n]')
  const objs = caseToObjs(readInput(shape, '2 9\n1 2\n3 4\n')[0]!, at, true, shape)
  const vars = (o: typeof objs) => { const v = o.find(x => x.type === 'vars'); return v?.type === 'vars' ? v.vars : null }
  const [a, b] = objs.filter((o): o is ArrayObj => o.type === 'array')
  assert.deepEqual(vars(syncSizes(objs.map(o => (o === a ? { ...a!, cells: ['1', '2', '3'] } : o)))), [['n', '3'], ['k', '9']])
  assert.deepEqual(vars(syncSizes(objs.filter(o => o !== a))), [['n', '2'], ['k', '9']], 'b still needs n')
  assert.deepEqual(vars(syncSizes(objs.filter(o => o !== a && o !== b))), [['k', '9']], 'k is independent')
  const only = parseShape('n\na[n]')
  const one = caseToObjs(readInput(only, '2\n1 2\n')[0]!, at, true, only)
  assert.deepEqual(syncSizes(one.filter(o => o.type !== 'array')), [])
})

test('notes render markdown and math safely', () => {
  assert.match(renderNote('**dp** is $O(n \\log n)$'), /<strong>dp<\/strong>.*class="katex"/)
  assert.match(renderNote('$$\na\n+ b\n$$'), /katex-display/)
  assert.doesNotMatch(renderNote('costs $5 and $10'), /katex/)
  assert.match(renderNote('$\\frac{1$'), /katex-error/)
  const evil = renderNote('<img src=x onerror=alert(1)> [x](javascript:alert(1)) ![y](http://evil.test/a.png) $\\href{javascript:alert(1)}{z}$')
  assert.doesNotMatch(evil, /<img|href="javascript/)
})

test('new objects land in free space', () => {
  const [a] = textToObjs('1 2 3 4', at), [b] = textToObjs('5 6', at), [c] = textToObjs('7 8', at)
  const p = place(b!, [a!]), q = place(c!, [a!, p])
  assert.ok(p.x >= box(a!).x + box(a!).w, 'clear of the first')
  assert.ok(q.x >= box(p).x + box(p).w, 'clear of both')
  assert.equal(place(b!, []).x, 0)
})

test('the partial eraser removes only what it passes over', () => {
  const line: StrokeObj = { id: 's', type: 'stroke', x: 10, y: 0, color: '#fff', points: [[0, 50], [200, 50]] }
  const arr = textToObjs('1 2', { x: 100, y: 30 })[0]!
  const all: Obj[] = [line, arr]
  // Crosses the long line between its only two points.
  const cut = rub(all, [[110, 0], [110, 100]], 10)
  const s = cut[0] as StrokeObj
  assert.equal(cut[1], arr, 'arrays are not ink')
  assert.deepEqual([50, 110, 119, 125].map(x => isErased(s, x, 50)), [false, true, true, false])
  const moved = { ...s, x: s.x + 300, y: 40 }
  assert.deepEqual([isErased(moved, 410, 90), isErased(moved, 110, 50)], [true, false], 'the gap moves with the drawing')
  assert.equal(rub(all, [[110, 200]], 10)[0], line, 'a miss changes nothing')
  assert.equal(dropErased(cut).length, 2)
  assert.deepEqual(dropErased(rub(cut, [[0, 50], [230, 50]], 10)), [arr], 'nothing left to see')
})

test('a sorted copy, smallest or largest first', async () => {
  const { sortCells } = await import('../web/board/model.ts')
  assert.deepEqual(sortCells(['3', '-1', '10', '2']), ['-1', '2', '3', '10'])
  assert.deepEqual(sortCells(['3', '-1', '10', '2'], true), ['10', '3', '2', '-1'])
  assert.deepEqual(sortCells(['b', 'c', 'a'], true), ['c', 'b', 'a'])
})

test('a test drawn where the last one was never lands on ink beside it', () => {
  const ink: StrokeObj = { id: 's', type: 'stroke', x: 300, y: 100, color: '#fff', points: [[0, 0], [40, 40]] }
  const shape = parseShape('n\na[n]'), draw = (input: string) => caseToObjs(readInput(shape, input)[0]!, { x: 0, y: 0 }, true, shape)
  assert.equal(covers(draw('2\n1 2\n'), [ink]), false)
  const wide = draw('9\n1 2 3 4 5 6 7 8 9\n')
  assert.equal(covers(wide, [ink]), true)
})
