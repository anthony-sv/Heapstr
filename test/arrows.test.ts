import test from 'node:test'
import assert from 'node:assert/strict'
import { bendTo, curveOf, follow, naturalBend, nearArrow, snap } from '../web/board/arrows.ts'
import { CELL, drawOrder, dropErased, rub } from '../web/board/model.ts'
import type { ArrayObj, ArrowObj, GraphObj, Obj, StrokeObj } from '../web/board/model.ts'
import { cleanObjs } from '../shared/preview.ts'

const graph: GraphObj = { id: 'g', type: 'graph', x: 100, y: 100, name: 'g', directed: false, nodes: [1, 2, 3].map(i => ({ id: i, x: i * 80, y: 20 })), edges: [] }
const array: ArrayObj = { id: 'a', type: 'array', x: 0, y: 300, name: 'a', str: false, cells: ['1', '2', '3', '4'], pointers: [], marks: [] }
const arrow = (p: Partial<ArrowObj>): ArrowObj => ({ id: 'w', type: 'arrow', x: 0, y: 0, a: [0, 0], b: [200, 0], bend: 0, color: '#5eb0ff', head: 'end', ...p })
const ends = (o: Obj | undefined) => o?.type === 'arrow' && [o.a, o.b]

test('ends take hold of nodes and cells', () => {
  const n = snap([262, 126], [graph, array])
  assert.deepEqual([n.at, n.hold?.id, n.hold?.node], [[260, 120], 'g', 2])
  const top = snap([60, 298], [graph, array]), under = snap([60, 345], [graph, array])
  assert.equal(top.at[0], CELL * 1.5)
  assert.ok(top.at[1] < 300 && under.at[1] > 300 + CELL)
  assert.deepEqual(snap([900, 900], [graph, array]), { at: [900, 900] })
  // Along the top of one array the arrow arcs upwards, in either direction.
  const last = snap([150, 298], [array])
  for (const [p, q] of [[top, last], [last, top]] as const) {
    const o = arrow({ a: p.at, b: q.at, bend: naturalBend(p.at, q.at, p.hold, q.hold, [array]) })
    assert.ok(curveOf(o).mid[1] < top.at[1] - 10)
  }
})

test('arrows follow what they hold, and let go when it is deleted', () => {
  const p = snap([260, 120], [graph]), q = snap([60, 298], [array])
  const w = arrow({ a: p.at, b: q.at, from: p.hold, to: q.hold })
  const same = [graph, array, w] as Obj[]
  assert.equal(follow(same)[2], w, 'nothing moved, so nothing is rebuilt')
  const moved = follow([{ ...graph, x: 150 }, { ...array, y: 400 }, w])
  assert.deepEqual(ends(moved[2]), [[310, 120], [q.at[0], q.at[1] + 100]])
  const dragged = follow([{ ...graph, nodes: graph.nodes.map(n => (n.id === 2 ? { ...n, x: 200, y: 90 } : n)) }, array, w])
  assert.deepEqual(ends(dragged[2])![0 as never], [300, 190])
  // Node 1 goes away, so the node we hold is now called 1.
  const renumbered = follow([{ ...graph, nodes: graph.nodes.slice(1).map(n => ({ ...n, id: n.id - 1 })) }, array, w])[2] as ArrowObj
  assert.deepEqual([renumbered.a, renumbered.from?.node], [[260, 120], 1])
  const gone = follow([array, w])[1] as ArrowObj
  assert.deepEqual([gone.a, gone.from, !!gone.to], [w.a, undefined, true])
})

test('bending, hitting and gaps', () => {
  const w = arrow({})
  assert.equal(bendTo(w, [100, 4]), 0, 'nearly straight snaps to straight')
  const bent = arrow({ bend: bendTo(w, [100, 60]) })
  assert.deepEqual(curveOf(bent).mid.map(Math.round), [100, 60])
  assert.ok(nearArrow(bent, 100, 60, 5) && !nearArrow(bent, 100, 0, 5))
  assert.equal(curveOf(arrow({ head: 'both' })).heads.length, 2)
  // The tip stops short of a node instead of covering it.
  const tip = /^M([\d.-]+)/.exec(curveOf(arrow({ to: { id: 'g', dx: 0, dy: 0, gap: 23 } })).heads[0]!)!
  assert.ok(Math.abs(Number(tip[1]) - 177) < 2, tip[1])
})

test('highlights go over things but under ink, and lifting overrides both', () => {
  const ink = (id: string, x: Partial<StrokeObj>): StrokeObj => ({ id, type: 'stroke', x: 0, y: 0, color: '#fff', points: [[0, 0], [100, 0]], ...x })
  const ids = (o: Obj[]) => drawOrder(o).map(q => q.id).join()
  const all = [ink('pen', {}), ink('mark', { hl: true }), array]
  assert.equal(ids(all), 'a,mark,pen')
  assert.equal(ids([{ ...all[0]!, lift: -1 }, all[1]!, { ...array, lift: 1 }]), 'pen,mark,a')
  // A thin eraser down the middle of a highlight leaves its edges.
  assert.equal(dropErased(rub([all[1]!], [[-5, 0], [105, 0]], 6)).length, 1)
  assert.equal(dropErased(rub([all[1]!], [[-5, 0], [105, 0]], 14)).length, 0)
  assert.equal((rub([{ ...all[0]!, locked: true }], [[-5, 0], [105, 0]], 14)[0] as StrokeObj).cuts, undefined)
})

test('only well-formed arrows are read from a file', () => {
  const w = arrow({})
  assert.equal(cleanObjs({ objs: [w, { ...w, b: [1] }, { ...w, from: { id: 3 } }, { ...w, bend: 'x' }] }).length, 1)
})
