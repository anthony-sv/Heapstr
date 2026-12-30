import test from 'node:test'
import assert from 'node:assert/strict'
import { badKey, cleanKeys, COMMANDS, expansion, keyOf, rebind, tidyKey } from '../shared/keys.ts'
import { skipEdits, spaceEdits } from '../shared/edits.ts'
import type { Edit } from '../shared/edits.ts'

const apply = (s: string, edits: Edit[]) => [...edits].sort((a, b) => b.from - a.from).reduce((t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to), s)

test('every hotkey is usable, and no two are the same', () => {
  for (const c of COMMANDS) assert.equal(badKey(c.key), null, c.label)
  assert.equal(new Set(COMMANDS.map(c => tidyKey(c.key))).size, COMMANDS.length)
  assert.equal(tidyKey('Shift-Mod-K'), 'Mod-Shift-k')
  assert.equal(tidyKey('Mod--'), 'Mod--')
  assert.match(badKey('k')!, /Ctrl or Alt/)
  assert.match(badKey('Shift-k')!, /Ctrl or Alt/)
  assert.match(badKey('Mod-Enter')!, /runs the tests/)
  assert.equal(badKey('F9'), null)
})
test('a key moves from one command to another, and back to its own', () => {
  const a = rebind({ keys: {} }, 'format', 'Mod-d')
  assert.deepEqual([keyOf(a.keys, 'format'), keyOf(a.keys, 'next'), a.from], ['Mod-d', '', 'Select the word, then its next copy too'])
  const b = rebind(a.keys, 'next', null)
  assert.deepEqual([keyOf(b.keys, 'format'), keyOf(b.keys, 'next')], ['', 'Mod-d'])
  assert.deepEqual(rebind(b.keys, 'format', null).keys, { keys: {} })
})
test('saved keys and words are checked', () => {
  assert.deepEqual(cleanKeys({ keys: { format: 'Shift-Mod-q', back: 'x', next: '', nope: 'Mod-q' }, words: [{ word: 'a b', lang: 'cpp', text: 'x' }, { word: 'all', lang: 'cpp', text: 'x', more: 1 }] }),
    { keys: { format: 'Mod-Shift-q', next: '' }, words: [{ word: 'all', lang: 'cpp', text: 'x' }] })
  assert.deepEqual([cleanKeys(null), cleanKeys('x'), cleanKeys({ keys: 3 })], [{ keys: {} }, { keys: {} }, { keys: {} }])
  assert.match(expansion({ keys: {} }, 'cpp', 'fori')!, /^for \(int/)
  assert.equal(expansion({ keys: {}, words: [{ word: 'x', lang: 'all', text: 'a' }, { word: 'x', lang: 'java', text: 'b' }] }, 'java', 'x'), 'b')
  assert.equal(expansion({ keys: {}, words: [] }, 'cpp', 'fori'), undefined)
})
test('formatting only touches the spaces that change', () => {
  const a = 'int  main(){\nreturn 0;}', b = 'int main() {\n    return 0;\n}\n'
  assert.equal(apply(a, spaceEdits(a, b)), b)
  assert.deepEqual(spaceEdits('a b', 'a b'), [])
  assert.deepEqual(spaceEdits('f(x)  +1', 'f(x) + 1'), [{ from: 4, to: 6, insert: ' ' }, { from: 7, to: 7, insert: ' ' }])
  assert.equal(apply('  a', spaceEdits('  a', 'a\n')), 'a\n')
})
test('skipping lines puts the comments around them, and takes them away again', () => {
  const code = 'int main() {\n    a();\n    b();\n    c();\n}\n'
  const on = apply(code, skipEdits(code, 2, 3, '//'))
  assert.equal(on, 'int main() {\n    // heapstr: skip\n    a();\n    b();\n    // heapstr: end\n    c();\n}\n')
  for (const line of [2, 3, 4]) assert.equal(apply(on, skipEdits(on, line, line, '//')), code, `from line ${line}`)
  assert.equal(apply(on, skipEdits(on, 6, 6, '//')).match(/skip/g)!.length, 2, 'the line after is not in it')
  assert.equal(apply('x = 1', skipEdits('x = 1', 1, 1, '#')), '# heapstr: skip\nx = 1\n# heapstr: end')
  const one = '// heapstr: skip\na();\nb();'
  assert.equal(apply(one, skipEdits(one, 2, 2, '//')), 'a();\nb();')
})
