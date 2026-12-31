import test from 'node:test'
import assert from 'node:assert/strict'
import { mapAt, runs } from '../shared/minimap.ts'
import { asSnippet } from '../shared/keys.ts'

test('code that fits does not move the map', () => {
  assert.deepEqual(mapAt({ lines: 50, row: 3, room: 400, first: 10, shown: 20, progress: .5 }), { offset: 0, top: 30, height: 60 })
})
test('long code moves the map, and what you see stays on it', () => {
  const at = (first: number) => mapAt({ lines: 1000, row: 3, room: 400, first, shown: 20, progress: first / 980 })
  assert.equal(at(0).top, 0)
  const end = at(980)
  assert.equal(end.offset, 2600); assert.equal(end.top + end.height, 400)
  for (const f of [1, 200, 555, 979]) { const m = at(f); assert.ok(m.top >= 0 && m.top + m.height <= 400.001, String(f)) }
})
test('runs of a line, with tabs as wide as they show', () => {
  assert.deepEqual(runs('\tif  x', 4), [{ from: 1, at: 4, len: 2 }, { from: 5, at: 8, len: 1 }])
  assert.deepEqual(runs('ab\tc', 4), [{ from: 0, at: 0, len: 2 }, { from: 3, at: 4, len: 1 }])
  assert.deepEqual(runs('   ', 4), [])
})
test('selected code becomes a snippet that indents like yours', () => {
  assert.equal(asSnippet('    for (;;) {\n        f();\n\n    }\n', 4), 'for (;;) {\n\tf();\n\n}')
  assert.equal(asSnippet('for (;;) {\n        f();\n    }', 4), 'for (;;) {\n\tf();\n}', 'selected from the middle of its first line')
  assert.equal(asSnippet('x', 4), 'x')
})
