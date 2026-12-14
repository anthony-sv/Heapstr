import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanObjs } from '../shared/preview.ts'
import { box, caseToObjs } from '../web/board/model.ts'
import type { ArrayObj, Obj } from '../web/board/model.ts'
import { area2, compress, dropPoint, dsuFacts, forest, hullOf, join, lineAcross, newDsu, newPoints, newTree, OPS, pathOf, pointsFrom, replace, rootOf, syncTrees, toggleEdge, treeFrom, treeOf } from '../web/board/structures.ts'
import type { DsuObj, SegObj, XY } from '../web/board/structures.ts'

const at = { x: 0, y: 0 }
let seed = 7
const rnd = (a: number, b: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return a + ((seed >> 8) % (b - a + 1)) }
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a))
const FOLD = { sum: (v: number[]) => v.reduce((a, b) => a + b, 0), min: (v: number[]) => Math.min(...v), max: (v: number[]) => Math.max(...v), gcd: (v: number[]) => v.reduce(gcd, 0) }

test('a segment tree answers like a loop, and takes as few nodes as it should', () => {
  for (let round = 0; round < 300; round++) {
    const n = rnd(1, 20), v = Array.from({ length: n }, () => rnd(-30, 30)), op = OPS[round % 4]!
    const l = rnd(0, n - 1), r = rnd(l, n - 1), t = treeOf({ ...newTree(at), cells: v.map(String), op, q: [l, r] })
    assert.equal(t.bars.length, 2 * n - 1)
    for (const b of t.bars) assert.equal(b.value, String(FOLD[op](v.slice(b.l, b.r + 1))))
    assert.equal(t.result, String(FOLD[op](v.slice(l, r + 1))))
    // The nodes taken cover the range once, and no taken node's parent would have fitted.
    const taken = t.bars.filter(b => b.use === 'take'), by = new Map(t.bars.map(b => [b.id, b]))
    assert.deepEqual(taken.flatMap(b => Array.from({ length: b.r - b.l + 1 }, (_, i) => b.l + i)).sort((a, b) => a - b), Array.from({ length: r - l + 1 }, (_, i) => l + i))
    for (const b of taken) { const up = by.get(b.id >> 1); assert.ok(!up || up.use === 'pass') }
    assert.equal(t.used, taken.length)
  }
})

test('a Fenwick tree answers with the nodes its loops visit', () => {
  for (let round = 0; round < 200; round++) {
    const n = rnd(1, 20), v = Array.from({ length: n }, () => rnd(-30, 30)), l = rnd(0, n - 1), r = rnd(l, n - 1)
    const t = treeOf({ ...newTree(at), cells: v.map(String), fenwick: true, q: [l, r] })
    const total = (use: string) => t.bars.filter(b => b.use === use).reduce((s, b) => s + Number(b.value), 0)
    assert.equal(total('take') - total('minus'), FOLD.sum(v.slice(l, r + 1)))
    assert.equal(t.result!.split(' = ').at(-1), String(FOLD.sum(v.slice(l, r + 1))))
    // Nothing overlaps within a row.
    for (const a of t.bars) for (const b of t.bars) assert.ok(a === b || a.row !== b.row || a.r < b.l || b.r < a.l)
  }
})

test('a tree and its array stay in step both ways', () => {
  const a = caseToObjs({ a: { k: 'array', v: [1n, 2n, 3n, 4n] } }, at, true)[0] as ArrayObj
  const tree: SegObj = { ...treeFrom(a, 200), q: [1, 3] }
  let objs: Obj[] = [a, tree]
  const seg = () => objs.find((o): o is SegObj => o.type === 'seg')!
  objs = syncTrees(replace(objs, { ...a, cells: ['1', '2', '9'] }))
  assert.deepEqual([seg().cells, seg().q], [['1', '2', '9'], [1, 2]])
  objs = syncTrees(replace(objs, { ...seg(), cells: ['5', '2', '9'] }))
  assert.deepEqual((objs[0] as ArrayObj).cells, ['5', '2', '9'])
  // The next test replaces the array, and the tree moves over to the new one.
  const next = caseToObjs({ a: { k: 'array', v: [7n, 8n] } }, at, true)[0] as ArrayObj
  objs = syncTrees([next, seg()])
  assert.deepEqual([seg().cells, seg().source!.id], [['7', '8'], next.id])
  // Deleting the array leaves the tree with cells of its own.
  objs = syncTrees([seg()])
  assert.deepEqual([seg().cells, seg().source], [['7', '8'], undefined])
  assert.equal(syncTrees(objs), objs)
})

test('union-find keeps the same sets as plain relabelling', () => {
  for (const plain of [undefined, true] as const) for (let round = 0; round < 60; round++) {
    const n = rnd(2, 12), label = Array.from({ length: n }, (_, i) => i)
    let o: DsuObj = { ...newDsu(at), plain, parent: label.map(i => i + 1), size: label.map(() => 1) }
    for (let k = 0; k < 15; k++) {
      const a = rnd(1, n), b = rnd(1, n)
      if (rnd(0, 2)) {
        const [p, q] = [label[a - 1]!, label[b - 1]!], was = o
        o = join(o, a, b)
        assert.equal(o === was, p === q)
        for (let i = 0; i < n; i++) if (label[i] === p) label[i] = q
      } else { const walked = pathOf(o.parent, a); o = compress(o, a); for (const x of walked) assert.ok(pathOf(o.parent, x).length <= 2) }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) assert.equal(rootOf(o.parent, i + 1) === rootOf(o.parent, j + 1), label[i] === label[j])
      for (let i = 0; i < n; i++) if (o.parent[i] === i + 1) assert.equal(o.size[i], label.filter(x => x === label[i]).length)
      if (!plain) for (let i = 1; i <= n; i++) assert.ok(pathOf(o.parent, i).length - 1 <= Math.log2(n))
    }
    const p = forest(o).at
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i]!.x - p[j]!.x, p[i]!.y - p[j]!.y) >= 40, 'nodes overlap')
  }
  assert.deepEqual(dsuFacts({ ...newDsu(at), pick: 4 }), ['3 sets', 'largest 4', '4 → 3 → 1, 2 steps'])
})

const cross = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
test('the hull matches the definition', () => {
  for (let round = 0; round < 300; round++) {
    const pts = Array.from({ length: rnd(1, 9) }, (): XY => [rnd(0, 5), rnd(0, 5)]), h = hullOf(pts)
    // A point is a corner exactly when it lies on no segment or triangle made by other points.
    const all = [...new Map(pts.map(p => [String(p), p])).values()]
    const covered = (p: XY) => all.some(a => all.some(b => all.some(c => {
      if ([a, b, c].includes(p)) return false
      const s = [cross(a, b, p), cross(b, c, p), cross(c, a, p)]
      if (cross(a, b, c)) return s.every(x => x >= 0) || s.every(x => x <= 0)
      return !cross(a, b, p) && (a[0] !== b[0] || a[1] !== b[1]) && (p[0] - a[0]) * (p[0] - b[0]) + (p[1] - a[1]) * (p[1] - b[1]) < 0
    })))
    assert.deepEqual(h.map(String).sort(), all.filter(p => !covered(p)).map(String).sort())
    for (let i = 0; h.length > 2 && i < h.length; i++) assert.ok(cross(h[i]!, h[(i + 1) % h.length]!, h[(i + 2) % h.length]!) > 0)
  }
  assert.equal(area2(hullOf([[0, 0], [4, 0], [4, 3], [0, 3], [2, 2]])), 24)
})

test('lines, points and their numbering', () => {
  const w = { x0: 0, y0: 0, x1: 10, y1: 8 }
  assert.deepEqual(lineAcross(w, [1, 1], [2, 2]), [[0, 0], [8, 8]])
  assert.deepEqual(lineAcross(w, [3, 1], [3, 5]), [[3, 0], [3, 8]])
  assert.equal(lineAcross(w, [3, 3], [3, 3]), null)
  let o = toggleEdge(toggleEdge(newPoints(at), 0, 2), 1, 3)
  assert.deepEqual(o.edges, [[0, 2], [1, 3]])
  assert.deepEqual(toggleEdge(o, 2, 0).edges, [[1, 3]])
  o = dropPoint(o, 0)
  assert.deepEqual([o.pts.length, o.edges], [5, [[0, 2]]])
  assert.deepEqual(pointsFrom([['-3', '2'], ['4', '1']], at)?.x0, -6)
  assert.equal(pointsFrom([['1000', '2']], at), null)
  assert.equal(pointsFrom([['1', '2', '3']], at), null)
})

test('files with broken structures are dropped instead of hanging the page', () => {
  const good = [newTree(at), newDsu(at), newPoints(at)]
  assert.equal(cleanObjs({ objs: good }).length, 3)
  const d = newDsu(at), p = newPoints(at), s = newTree(at)
  const bad = [{ ...d, parent: [2, 1, 1, 1, 1, 1, 1] }, { ...d, parent: [9, 1, 1, 1, 1, 1, 1] }, { ...d, size: [1] }, { ...p, x1: 1e9 }, { ...p, pts: [[1]] }, { ...p, edges: [['a', 1]] }, { ...s, op: 'xor' }, { ...s, cells: [] }, { ...s, q: [1] }]
  for (const o of bad) assert.deepEqual(cleanObjs({ objs: [o] }), [])
  for (const o of good) { const b = box(o); assert.ok([b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 100 && b.h > 100) }
})
