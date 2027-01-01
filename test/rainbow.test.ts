import test from 'node:test'
import assert from 'node:assert/strict'
import { blockAt, columns, filled, pairUp, unitOf } from '../shared/rainbow.ts'

const say = (s: string, ...rest: [any?, any?, any?]) => pairUp(s, rest[0] ?? [], rest[1], rest[2]).map(b => s[b.at] + (b.bad ? '!' : b.level)).join(' ')
test('a pair has one depth, and what is inside it the next', () => {
  assert.equal(say('f(a[i], (b)) { }'), '(0 [1 ]1 (1 )1 )0 {0 }0')
  assert.equal(say(''), '')
})
test('brackets without a partner are marked, and the rest still pair up', () => {
  assert.equal(say('{ f(a; }'), '{0 (! }0')
  assert.equal(say('f(a)) { }'), '(0 )0 )! {0 }0')
  assert.equal(say('{ ( '), '{0 (1', 'still being typed')
})
test('strings, comments and comparisons are left out', () => {
  assert.equal(say('(")")', [[1, 4]]), '(0 )0')
  assert.equal(say('a < b > (c)'), '(0 )0')
  const s = 'vector<pair<int,int>> a(n)'
  assert.equal(say(s, [], new Set([6, 11, 19, 20])), '<0 <1 >1 >0 (0 )0')
})
test('a #define pairs up on its own', () => {
  const s = '{\n#define LOOP for(;;) {\n f(); }'
  assert.equal(say(s, [], new Set(), [[2, 25]]), '{0 (0 )0 {0 (1 )1 }0')
})
test('the width of a level comes from the file', () => {
  const of = (s: string, tab = 4) => unitOf(s.split('\n').map(l => columns(l, tab)), tab)
  assert.equal(of('a\n  b\n    c\n  d\n    e'), 2)
  assert.equal(of('a\n    b\n        c', 2), 4)
  assert.equal(of('a\n\tb\n\t\tc', 4), 4)
  assert.equal(of('a\nb'), 4)
})
test('empty lines go on with the block around them', () => {
  const f = (s: string) => filled(s.split('\n').map(l => columns(l, 4)), 4)
  assert.deepEqual(f('a\n    b\n\n    c\n}'), [0, 4, 4, 4, 0])
  assert.deepEqual(f('a\n\n    b\n\nc\n'), [0, 4, 4, 0, 0, 0])
  assert.deepEqual(f('\n'), [0, 0])
})
test('the block around the cursor', () => {
  const c = [0, 4, 8, 8, 4, 0, 0]
  assert.deepEqual(blockAt(c, 4, 2), { level: 1, from: 2, to: 3 })
  assert.deepEqual(blockAt(c, 4, 1), { level: 1, from: 2, to: 3 }, 'the line that opens it')
  assert.deepEqual(blockAt(c, 4, 4), { level: 1, from: 2, to: 3 }, 'the line that closes it')
  assert.deepEqual(blockAt(c, 4, 0), { level: 0, from: 1, to: 4 })
  assert.equal(blockAt(c, 4, 6), null)
})
