import test from 'node:test'
import assert from 'node:assert/strict'
import { arrayFacts, caseToObjs, graphFacts, objsToCase, syncSizes, textToObjs } from '../web/board/model.ts'
import type { ArrayObj, GraphObj } from '../web/board/model.ts'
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
