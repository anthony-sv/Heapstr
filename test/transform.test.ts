import test from 'node:test'
import assert from 'node:assert/strict'
import { box, fromLocal, outer, toLocal, turnOf } from '../web/board/model.ts'
import type { ArrayObj, ArrowObj, Obj, ShapeObj } from '../web/board/model.ts'
import { follow } from '../web/board/arrows.ts'
import { rotateAbout, scaleAbout, stretchShape, tidyAngle } from '../web/board/transform.ts'

const close = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < 0.2, `${a} vs ${b}`))
const arr: ArrayObj = { id: 'a', type: 'array', x: 0, y: 0, name: 'a', str: false, cells: ['1', '2', '3', '4'], pointers: [], marks: [] }
const centre = (o: Obj) => { const b = box(o); return [b.x + b.w / 2, b.y + b.h / 2] }

test('turning is undone exactly', () => {
  const o = { ...arr, rot: 30, scale: 1.5 }, t = turnOf(o)!
  close(toLocal(t, fromLocal(t, [7, -3])), [7, -3])
  // A quarter turn swaps width and height.
  const b = box(arr), q = outer({ ...arr, rot: 90 })
  close([q.w, q.h], [b.h, b.w])
  assert.equal(tidyAngle(370), 10)
  assert.equal(tidyAngle(-190), 170)
})

test('turning around a point moves the thing round it and turns it', () => {
  const o = rotateAbout(arr, [0, 0], 90)
  assert.equal(o.rot, 90)
  const [cx, cy] = centre(arr)
  close(centre(o), [-cy!, cx!])
  // Turning back to straight leaves no angle behind.
  assert.equal(rotateAbout(o, [0, 0], -90).rot, undefined)
})

test('growing keeps the anchor where it is', () => {
  const b = box(arr), anchor: [number, number] = [b.x, b.y]
  const o = scaleAbout(arr, anchor, 2)
  assert.equal(o.scale, 2)
  const t = turnOf(o)!, nb = box(o)
  close(fromLocal(t, [nb.x, nb.y]), anchor)
  // Figures and pictures change size instead, so their lines stay thin and sharp.
  const s: ShapeObj = { id: 's', type: 'shape', kind: 'rect', x: 10, y: 10, w: 100, h: 50, color: '#fff' }
  const g = scaleAbout(s, [10, 10], 2) as ShapeObj
  assert.deepEqual([g.x, g.y, g.w, g.h, g.scale], [10, 10, 200, 100, undefined])
})

test('a turned figure stretches in its own directions', () => {
  const s: ShapeObj = { id: 's', type: 'shape', kind: 'rect', x: 0, y: 0, w: 100, h: 40, color: '#fff', rot: 90 }
  // Turned a quarter, its corner 2 (bottom right of the figure) is at the bottom left on the board.
  const before = fromLocal(turnOf(s)!, [0, 0])
  const g = stretchShape(s, 2, [10, 120], false)
  // Corner 0 stays put.
  close(fromLocal(turnOf(g)!, [g.x, g.y]), before)
  assert.ok(g.w > s.w)
})

test('arrows stay on what they hold when it turns', () => {
  const a: ArrowObj = { id: 'r', type: 'arrow', x: 0, y: 0, a: [-100, -100], b: [21, -2], bend: 0, color: '#fff', head: 'end', to: { id: 'a', dx: 21, dy: -2, gap: 3 } }
  const turned = { ...arr, rot: 90 }
  const [, moved] = follow([turned, a]) as [Obj, ArrowObj]
  close([moved.b[0] + moved.x, moved.b[1] + moved.y], fromLocal(turnOf(turned)!, [21, -2]))
})
