import test from 'node:test'
import assert from 'node:assert/strict'
import { goneFrom, keysOf, movedFrom, regrouped } from '../web/motion.ts'
import { diff } from '../shared/lesson.ts'

test('a swap slides both values, and a value that only looks the same stays put', () => {
  assert.deepEqual([...movedFrom(['5', '3', '8'], ['3', '5', '8'])], [[0, 1], [1, 0]])
  // a[2] = 5 copies a value that is still where it was: nothing moved.
  assert.deepEqual([...movedFrom(['5', '3', '8'], ['5', '3', '5'])], [])
  // A rotation moves three values.
  assert.deepEqual(new Map(movedFrom(['1', '2', '3'], ['2', '3', '1'])), new Map([[0, 1], [1, 2], [2, 0]]))
  // Nothing before, or a different length: nothing to slide from.
  assert.equal(movedFrom(undefined, ['1']).size, 0)
  assert.equal(movedFrom(['1', '2'], ['2', '1', '3']).size, 0)
})

test('a sorted set: values after a new one make room, and the new one is born', () => {
  const r = regrouped(['3', '5', '8'], ['1', '3', '5', '8'])
  assert.deepEqual([...r.born], [0])
  assert.deepEqual(new Map(r.from), new Map([[1, 0], [2, 1], [3, 2]]))
  // Copies in a multiset keep their order.
  assert.deepEqual(keysOf(['2', '2', '3']), ['2\u00000', '2\u00001', '3\u00000'])
  const m = regrouped(['2', '2'], ['1', '2', '2'])
  assert.deepEqual([...m.born], [0])
  assert.deepEqual(new Map(m.from), new Map([[1, 0], [2, 1]]))
})

test('a value that leaves fades where it was, and the rest close the gap', () => {
  // A pop from the front of a queue: the first place goes, the others slide left.
  assert.deepEqual(goneFrom(['1', '2', '3'], ['2', '3']), [0])
  assert.deepEqual(new Map(regrouped(['1', '2', '3'], ['2', '3']).from), new Map([[0, 1], [1, 2]]))
  assert.deepEqual(goneFrom(['4', '4'], ['4']), [1])
  assert.deepEqual(goneFrom(undefined, ['1']), [])
})

test('only what arrived is marked when a container grows', () => {
  const list = (v: string[]) => ({ t: 'list' as const, v }), set = (v: string[]) => ({ t: 'set' as const, v, sorted: true })
  assert.deepEqual(diff({ a: list(['1', '2']) }, { a: list(['1', '2', '9']) }), { a: [2] })
  // An insert into a sorted set marks the new value, not every value after it.
  assert.deepEqual(diff({ s: set(['3', '5', '8']) }, { s: set(['3', '4', '5', '8']) }), { s: [1] })
  // A pop changes the list but brings nothing new.
  assert.deepEqual(diff({ a: list(['1', '2']) }, { a: list(['1']) }), { a: [] })
  assert.deepEqual(diff({}, { a: list(['1']) }), { a: true })
})
