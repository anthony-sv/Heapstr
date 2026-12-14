import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanObjs } from '../shared/preview.ts'
import { bendTo, curveOf, follow, snap } from '../web/board/arrows.ts'
import type { ArrowObj, ShapeObj } from '../web/board/model.ts'
import { renderLabel } from '../web/markdown.ts'
import { contains, cornersOf, edgeNear, fromCorners, KINDS, outline, spanning, strokeOf, textArea, touches } from '../web/board/shapes.ts'

const shape = (p: Partial<ShapeObj>): ShapeObj => ({ id: 's', type: 'shape', kind: 'rect', x: 100, y: 50, w: 80, h: 40, color: '#fff', ...p })

test('figures are drawn in any direction, evenly with shift', () => {
  assert.deepEqual(spanning([50, 50], [10, 80], false), { x: 10, y: 50, w: 40, h: 30 })
  assert.deepEqual(spanning([50, 50], [10, 80], true), { x: 10, y: 50, w: 40, h: 40 })
  assert.equal(cornersOf(shape({ kind: 'polygon', sides: 7 })).length, 7)
  const f = shape({ kind: 'free', ...fromCorners([[10, 10], [60, 20], [30, 90]]) })
  assert.deepEqual([f.x, f.y, f.w, f.h, f.points], [10, 10, 50, 80, [[0, 0], [50, 10], [20, 80]]])
  for (const kind of KINDS) assert.match(outline(shape({ kind, points: f.points })), /^M[^N]+Z$/)
})

test('clicking: the edge, or anywhere when filled', () => {
  const r = shape({}), c = shape({ kind: 'ellipse' })
  assert.deepEqual(edgeNear(r, 140, 45), { at: [140, 50], far: 5 })
  assert.ok(Math.abs(edgeNear(c, 140, 50).far) < 0.1 && edgeNear(c, 100, 50).far > 10, 'the corner of the box is not on the circle')
  assert.ok(contains(r, 140, 70) && !contains(c, 102, 52))
  assert.deepEqual([touches(r, 140, 70, 8), touches({ ...r, fill: true }, 140, 70, 8)], [false, true])
})

test('arrows hold on to the edge, also when the figure is resized', () => {
  const r = shape({}), p = snap([184, 70], [r])
  assert.deepEqual([p.at, p.hold?.share], [[180, 70], [1, 0.5]])
  assert.deepEqual(snap([150, 72], [r]).hold?.id, 's', 'dropped inside it, with nothing else there')
  const inside: ShapeObj = r, cell = { id: 'a', type: 'array' as const, x: 110, y: 60, name: 'a', str: false, cells: ['1'], pointers: [], marks: [] }
  assert.equal(snap([131, 68], [{ ...inside, w: 300, h: 300 }, cell]).hold?.id, 'a', 'what is inside comes first')
  const w: ArrowObj = { id: 'w', type: 'arrow', x: 0, y: 0, a: [400, 70], b: p.at, bend: 0, color: '#fff', head: 'end', to: p.hold }
  assert.deepEqual((follow([{ ...r, x: 120, w: 200, h: 60 }, w])[1] as ArrowObj).b, [320, 80])
})

test('only well-formed figures are read from a file', () => {
  const ok = shape({ kind: 'free', points: [[0, 0], [1, 0], [0, 1]] })
  assert.equal(cleanObjs({ objs: [shape({}), ok, { ...ok, points: [[0, 0]] }, shape({ kind: 'blob' as never }), shape({ kind: 'polygon', sides: 1e9 }), shape({ w: NaN })] }).length, 2)
})

test('text sits inside every figure', () => {
  const l = fromCorners([[0, 0], [200, 0], [200, 60], [60, 60], [60, 70], [0, 70]])
  for (const kind of KINDS) {
    const o = shape({ kind, w: 200, h: 120, ...(kind === 'free' ? l : {}) }), t = textArea(o)
    assert.ok(t.w > 0 && t.h > 0 && contains(o, o.x + t.x + t.w / 2, o.y + t.y + t.h / 2), kind)
  }
  assert.equal(renderLabel('+ 3'), '+ 3', 'not a list')
  assert.ok(!renderLabel('<img src=x onerror=alert(1)>').includes('<img'))
})

test('line styles and arrow heads', () => {
  const w: ArrowObj = { id: 'w', type: 'arrow', x: 0, y: 0, a: [0, 0], b: [200, 0], bend: 0, color: '#fff', head: 'both' }
  assert.equal(strokeOf({}).strokeDasharray, undefined)
  assert.notEqual(strokeOf({ line: 'dashed' }).strokeDasharray, strokeOf({ line: 'dotted' }).strokeDasharray)
  assert.ok(strokeOf({ thick: true }).strokeWidth > strokeOf({}).strokeWidth)
  for (const tip of [undefined, 'open', 'dot'] as const) assert.equal(new Set([...curveOf({ ...w, tip }).heads, 'x']).size, 3)
  // With text in the middle the bend handle moves aside, and still follows the mouse.
  assert.equal(bendTo(w, [100, 60]), 60)
  const t = { ...w, text: 'hi' }, at = curveOf({ ...t, bend: bendTo(t, [50, 45]) }).at(0.25)
  assert.ok(Math.hypot(at[0] - 50, at[1] - 45) < 1)
  assert.equal(cleanObjs({ objs: [{ ...t, line: 'dashed', tip: 'dot' }, { ...t, text: 5 }, { ...t, line: 'x' }, { ...t, tip: 1 }] }).length, 1)
})
