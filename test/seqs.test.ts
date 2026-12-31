import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanObjs } from '../shared/preview.ts'
import { follow, naturalBend, snap } from '../web/board/arrows.ts'
import { box, CELL } from '../web/board/model.ts'
import type { ArrayObj, ArrowObj } from '../web/board/model.ts'
import { asKind, edit, heapify, heapPop, heapPush, newHeap, newQueue, newStack, pop, push, seqBox, seqFacts, seqFrom, setMin, setMono, toArray } from '../web/board/seqs.ts'
import type { SeqObj } from '../web/board/seqs.ts'

const at = { x: 0, y: 0 }
const make = (kind: SeqObj['kind'], items: string, more: Partial<SeqObj> = {}): SeqObj => ({ id: 's', ...at, type: 'seq', kind, name: 's', items: items ? items.split(' ') : [], ...more })
const is = (o: SeqObj, items: string, out?: string) => assert.deepEqual([o.items.join(' '), o.out?.join(' ')], [items, out])
let seed = 5
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n }

test('a stack, a queue and a deque give back the right end', () => {
  is(push(make('stack', '1 2'), '3 4'), '1 2 3 4')
  is(pop(make('stack', '1 2 3')), '1 2', '3')
  is(pop(make('queue', '1 2 3')), '2 3', '1')
  is(push(make('deque', '1 2'), '8 9', true), '9 8 1 2')
  is(push(make('queue', '1'), '8', true), '1 8')
  is(pop(make('deque', '1 2 3'), true), '1 2', '3')
  assert.equal(pop(make('stack', '')).items.length, 0)
  assert.equal(push(make('stack', ''), Array(99).fill('1').join(' ')).items.length, 40)
})
test('the bottom of a stack stays where it is', () => {
  const foot = (o: SeqObj) => { const b = seqBox(o); return b.y + b.h }
  let o = make('stack', '')
  const y = foot(o)
  for (const x of ['1', '2', '3 4 5']) { o = push(o, x); assert.equal(foot(o), y) }
  while (o.items.length) { o = pop(o); assert.equal(foot(o), y) }
  assert.equal(foot(setMono(push(o, '5 1 2'), 'up')), y)
  assert.equal(foot(asKind(push(o, '1 2'), 'queue')), y)
})
test('a monotonic stack takes out what stands in the way', () => {
  is(push(make('stack', '1 4 6', { mono: 'up' }), '3'), '1 3', '6 4')
  is(push(make('deque', '9 4 4', { mono: 'down' }), '4'), '9 4', '4 4')
  is(push(make('stack', '9 10', { mono: 'up' }), '100'), '9 10 100')
  is(setMono(make('stack', '3 1 4 1 5'), 'up'), '1 5', '3 4 1')
  is(edit(make('stack', '1 4 6', { mono: 'up' }), 2, '2'), '1 2', '4')
})
test('a heap is always a heap, and pops in order', () => {
  for (let round = 0; round < 300; round++) {
    const min = !!rnd(2), all: number[] = [], fine = (a: string[]) => a.every((x, i) => !i || (min ? +a[(i - 1) >> 1]! <= +x : +a[(i - 1) >> 1]! >= +x))
    let a: string[] = []
    if (rnd(2)) { for (let i = rnd(12); i > 0; i--) all.push(rnd(9) - 3); a = heapify(all.map(String), min) }
    for (let i = rnd(14); i > 0; i--) { const x = rnd(9) - 3; all.push(x); a = heapPush(a, String(x), min).items; assert.ok(fine(a), a.join(' ')) }
    const got: number[] = []
    while (a.length) { got.push(+a[0]!); a = heapPop(a, min).items; assert.ok(fine(a), a.join(' ')) }
    assert.deepEqual(got, all.sort((p, q) => (min ? p - q : q - p)))
  }
  assert.equal(setMin(newHeap(at), true).items[0], '1')
})
test('heaps have the places GCC gives them', () => {
  // Printed by GCC 14 with make_heap, push_heap and pop_heap.
  assert.deepEqual(heapify('3 1 4 1 5 9 2 6 5 3 5'.split(' '), false).join(' '), GCC.make)
  assert.deepEqual(heapPop(GCC.make.split(' '), false).items.join(' '), GCC.pop)
  assert.deepEqual(heapPush(GCC.pop.split(' '), '5', false).items.join(' '), GCC.push)
  assert.deepEqual(heapify('3 1 4 1 5 9 2 6 5 3 5'.split(' '), true).join(' '), GCC.min)
})
const GCC = { make: '9 6 4 5 5 3 2 1 1 3 5', pop: '6 5 4 5 5 3 2 1 1 3', push: '6 5 4 5 5 3 2 1 1 3 5', min: '1 1 2 3 3 9 4 6 5 5 5' }

const tall: ArrayObj = { id: 'a', x: 100, y: 50, type: 'array', name: 'a', str: false, cells: ['7', '8', '9'], pointers: [], marks: [], tall: 'down' }
test('an array can stand up, and arrows stay with their cells', () => {
  assert.deepEqual([box(tall).w < 80, box(tall).h], [true, 3 * CELL])
  const s = snap([110, 50 + CELL * 2.5], [tall])
  assert.deepEqual([s.at, s.hold?.node], [[98, 50 + CELL * 2.5], 2])
  const arrow: ArrowObj = { id: 'w', type: 'arrow', x: 0, y: 0, a: [0, 0], b: s.at, bend: 0, color: 'ink', head: 'end', to: s.hold }
  const end = (o: ArrayObj, w = arrow) => (follow([o, w])[1] as ArrowObj)
  assert.deepEqual(end({ ...tall, tall: 'up' }).b, [98, 50 + CELL / 2], 'the last cell is on top now')
  const flat = end({ ...tall, tall: undefined })
  assert.deepEqual(flat.b, [100 + CELL * 2.5, 48])
  // One made while the array lay flat follows too.
  const over = snap([100 + CELL * 1.5, 52], [{ ...tall, tall: undefined }])
  assert.deepEqual(end(tall, { ...arrow, b: over.at, to: over.hold }).b, [98, 50 + CELL * 1.5])
  const top = snap([104, 60], [tall])
  assert.ok(naturalBend(top.at, s.at, top.hold, s.hold, [tall]) !== 0, 'and arrows between its cells go round them')
})
test('arrays become stacks and queues, and back', () => {
  is(seqFrom(tall, 'stack'), '7 8 9')
  assert.equal(seqFrom(tall, 'heap').items[0], '9')
  const back = toArray(seqFrom(tall, 'stack'))
  assert.deepEqual([back.cells, back.tall], [['7', '8', '9'], 'up'])
  assert.deepEqual(seqFacts(pop(make('queue', '1 2 3'))), ['size 2', 'front 2', 'back 3', 'took out 1'])
})
test('they are kept in files, and broken ones are left out', () => {
  const good = [newStack(at), newQueue(at), newHeap(at), pop(newHeap(at)), setMono(newStack(at), 'down'), tall]
  assert.equal(cleanObjs({ objs: JSON.parse(JSON.stringify(good)) }).length, good.length)
  assert.equal(cleanObjs({ objs: [{ ...newStack(at), kind: 'pile' }, { ...newStack(at), items: ['a b'] }, { ...newHeap(at), items: Array(32).fill('1') }, { ...tall, tall: 'sideways' }] }).length, 0)
})
