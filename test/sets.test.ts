import test from 'node:test'
import assert from 'node:assert/strict'
import { bounds, bucketOf, bucketsFor, erase, hashTable, insert, setFacts, sortedOf } from '../web/board/sets.ts'
import type { SetObj } from '../web/board/sets.ts'
import { cleanObjs } from '../shared/preview.ts'

const make = (items: (string | number)[], more: Partial<SetObj> = {}): SetObj => ({ id: 's', x: 0, y: 0, type: 'set', name: 's', items: items.map(String), ...more })

test('a sorted set leaves repeats out, a multiset keeps them', () => {
  assert.deepEqual(sortedOf(make([82, 76, 82, 82, 71, 70])), ['70', '71', '76', '82'])
  assert.deepEqual(sortedOf(make([82, 76, 82, 82, 71, 70], { multi: true })), ['70', '71', '76', '82', '82', '82'])
  // Numbers compare as numbers, words as text.
  assert.deepEqual(sortedOf(make([10, 9, -3, 100])), ['-3', '9', '10', '100'])
  assert.deepEqual(sortedOf(make(['b', 'ab', 'B', 'a'])), ['B', 'a', 'ab', 'b'])
  assert.deepEqual(setFacts(make([82, 76, 82, 82, 71, 70])).slice(0, 4), ['size 4', '2 repeats left out', 'smallest 70', 'largest 82'])
})

test('lower_bound and upper_bound, and the closest value', () => {
  const b = sortedOf(make([17, 39, 67, 2, 45, 35, 22, 24]))
  assert.deepEqual(b, ['2', '17', '22', '24', '35', '39', '45', '67'])
  assert.deepEqual(bounds(b, '30'), { lo: 4, hi: 4 })
  assert.deepEqual(bounds(b, '35'), { lo: 4, hi: 5 })
  assert.deepEqual(bounds(b, '99'), { lo: 8, hi: 8 })
  assert.deepEqual(bounds(b, '-1'), { lo: 0, hi: 0 })
  assert.equal(bounds(b, 'x'), null)
  const f = setFacts(make([17, 39, 67, 2, 45, 35, 22, 24], { q: '70' }))
  assert.ok(f.includes('lower_bound(70) = end()') && f.includes('closest 67, 3 away'), f.join(' | '))
  assert.ok(setFacts(make([5, 5, 5, 7], { multi: true, q: '5' })).includes('count 3'))
})

test('the hash set matches what GCC 14 builds', () => {
  // Each expectation was printed by a program built with GCC 14.2.
  assert.equal(bucketsFor(1), 13)
  assert.equal(bucketsFor(13), 13)
  assert.equal(bucketsFor(14), 29)
  assert.equal(bucketsFor(60), 127)
  assert.equal(bucketOf('-5', 13), 11)
  assert.deepEqual(hashTable(make([17, 39, 67, 2, 45, 35, 22, 24], { hash: true })).list.join(' '), '24 22 35 45 2 67 39 17')
  const grown = hashTable(make(Array.from({ length: 40 }, (_, i) => ((i + 1) * 37) % 101 - 50), { hash: true }))
  assert.equal(grown.buckets, 59)
  assert.equal(grown.list.join(' '), '16 -21 43 6 -31 33 -4 -41 23 -14 50 -10 -7 -20 44 7 17 -47 -30 34 -3 13 -40 24 -13 27 -37 0 40 -24 37 -27 10 -17 47 20 -44 30 -34 3')
  const clash = hashTable(make([13, 26, 39, 52, 0, -13], { hash: true }))
  assert.equal(clash.list.join(' '), '-13 0 52 39 26 13')
  assert.deepEqual(clash.chains.get(0), ['0', '52', '39', '26', '13'])
  const t = hashTable(make([1, 14, 27, 40, 2], { hash: true }))
  assert.deepEqual([...t.chains].sort((a, b) => a[0] - b[0]), [[1, ['40', '27', '14', '1']], [2, ['2']]])
  assert.ok(setFacts(make([1, 14, 27, 40, 2], { hash: true, q: '1' })).includes('found after 4 compares'))
})

test('erasing and inserting', () => {
  assert.deepEqual(erase(make([5, 5, 7], { multi: true }), '5').items, ['5', '7'])
  assert.deepEqual(erase(make([5, 5, 7]), '5').items, ['7'])
  // A hash table keeps its buckets when values leave.
  const big = make(Array.from({ length: 20 }, (_, i) => i), { hash: true })
  let o = big
  for (let i = 0; i < 15; i++) o = erase(o, String(i))
  assert.equal(hashTable(o).buckets, 29)
  assert.deepEqual(insert(make([1]), '4, 2 x').items, ['1', '4', '2', 'x'])
  assert.equal(insert(make([1], { hash: true }), 'x').items.length, 1)
})

test('a saved set has to make sense to be drawn', () => {
  const ok = { id: 'a', x: 0, y: 0, type: 'set', name: 's', items: ['1', '2'], hash: true }
  assert.equal(cleanObjs({ objs: [ok] }).length, 1)
  assert.equal(cleanObjs({ objs: [{ ...ok, items: [1, 2] }] }).length, 0)
  assert.equal(cleanObjs({ objs: [{ ...ok, items: ['a'] }] }).length, 0)
  assert.equal(cleanObjs({ objs: [{ ...ok, items: Array(200).fill('1') }] }).length, 0)
})

test('a set made from an array goes below it, past what is already there', async () => {
  const { setFrom } = await import('../web/board/sets.ts')
  const { box, placeBelow } = await import('../web/board/model.ts')
  const a = { id: 'a', x: 0, y: 0, type: 'array' as const, name: 'A', str: false, cells: ['3', '1', '3'], pointers: [], marks: [] }
  const b = { ...a, id: 'b', name: 'B', y: 120 }
  const s = placeBelow(setFrom(a, false), [a, b])
  const under = box(b)
  assert.ok(s.y >= under.y + under.h, `${s.y} should be below ${under.y + under.h}`)
  assert.equal(s.x, a.x)
})

test('iterators point at values or at end()', () => {
  const o = make([17, 39, 67, 2], { its: [{ name: 'it', i: 1 }, { name: 'jt', i: 9 }] })
  const f = setFacts(o)
  assert.ok(f.includes('*it = 17') && f.includes('jt = end()'), f.join(' | '))
  // Hash sets have no order to walk, so no iterators are drawn.
  assert.ok(!setFacts({ ...o, hash: true }).some(x => x.startsWith('*it')))
  assert.equal(cleanObjs({ objs: [{ ...o, its: [{ name: 'it', i: -1 }] }] }).length, 0)
})
