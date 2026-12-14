import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanObjs } from '../shared/preview.ts'
import { follow, snap } from '../web/board/arrows.ts'
import { arcsOf, dropEdge, dropNode, findPath, flowFrom, linkNodes, maximise, minCut, newFlow, pathNow, pushPath, setCap, setEnd, valueOf } from '../web/board/flow.ts'
import type { FlowObj } from '../web/board/flow.ts'
import { binary, combine, maskLayout, newMask, popcount, resize, stepOf, subsets, supersets, walkOf } from '../web/board/masks.ts'
import { box, textToObjs } from '../web/board/model.ts'
import type { ArrowObj, GraphObj, Obj } from '../web/board/model.ts'
import { dropPoint, join, newDsu, newPoints, newTree, partsOf } from '../web/board/structures.ts'
import type { PointsObj, Structure } from '../web/board/structures.ts'
import { buildTrie, newTrie, step, suffixes, trieFrom, trieLayout, walk } from '../web/board/tries.ts'

const at = { x: 0, y: 0 }
let seed = 11
const rnd = (a: number, b: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return a + ((seed >> 8) % (b - a + 1)) }
const word = (n: number) => Array.from({ length: rnd(1, n) }, () => 'ab'[rnd(0, 1)]).join('')

test('trie nodes are the prefixes, and suffix links match the definition', () => {
  for (let round = 0; round < 200; round++) {
    const words = Array.from({ length: rnd(1, 6) }, () => word(5)), t = buildTrie(words)
    const prefixes = new Set(words.flatMap(w => Array.from({ length: w.length + 1 }, (_, i) => w.slice(0, i))))
    assert.deepEqual(new Set(t.map(n => n.prefix)), prefixes)
    assert.equal(t.length, prefixes.size)
    for (const n of t) {
      assert.equal(n.ends, words.filter(w => w === n.prefix).length)
      const longest = Array.from({ length: n.prefix.length }, (_, i) => n.prefix.slice(i + 1)).find(s => prefixes.has(s)) ?? ''
      if (n.id) assert.equal(t[n.fail]!.prefix, longest)
    }
    const text = word(14)
    let u = 0
    for (let i = 0; i < text.length; i++) {
      u = step(t, u, text[i]!)
      assert.equal(t[u]!.prefix, Array.from({ length: i + 2 }, (_, k) => text.slice(k, i + 1)).find(s => prefixes.has(s)))
    }
    const o = { ...newTrie(at), words, find: text, links: true }, says = walk(o, t)!.says
    for (const w of new Set(words)) {
      const times = Array.from({ length: text.length }, (_, i) => i).filter(i => text.startsWith(w, i)).length
      const said = says.replace(/^found /, '').split(', ').find(s => s === w || s.startsWith(`${w} ×`))
      assert.equal(said ? Number(said.split('×')[1] ?? 1) : 0, times, `${w} in ${text}: ${says}`)
    }
    const l = trieLayout(o, t)
    l.at.forEach((p, i) => l.at.forEach((q, j) => assert.ok(i === j || Math.hypot(p.x - q.x, p.y - q.y) >= 40)))
  }
})

test('looking up a word says where it ends', () => {
  const o = newTrie(at), t = buildTrie(o.words), says = (find: string, read?: number) => { const w = walk({ ...o, find, read }, t)!; return [w.matched, w.says] }
  assert.deepEqual(says('hers'), [4, '“hers” is a word'])
  assert.deepEqual(says('he'), [2, '“he” is a word, and starts 1 more'])
  assert.deepEqual(says('her'), [3, 'not a word, but 1 word starts with it'])
  assert.deepEqual(says('hex'), [2, 'falls off after “he”'])
  assert.deepEqual(says('xyz'), [0, 'falls off at the root'])
  assert.deepEqual(says('hers', 1)[0], 1)
  assert.deepEqual(suffixes('aba'), ['aba', 'ba', 'a'])
  assert.equal(trieFrom(['two words'], at), null)
  assert.equal(trieFrom(Array.from({ length: 41 }, () => 'a'), at), null)
})

const random = (n: number): FlowObj => ({ ...newFlow(at), s: 1, t: n, nodes: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: i * 50, y: 0 })), edges: Array.from({ length: rnd(1, 14) }, () => ({ a: rnd(1, n), b: rnd(1, n), c: rnd(0, 9), f: 0 })).filter(e => e.a !== e.b) })
const sound = (o: FlowObj) => {
  for (const e of o.edges) assert.ok(e.f >= 0 && e.f <= e.c)
  for (const n of o.nodes) if (n.id !== o.s && n.id !== o.t) assert.equal(o.edges.reduce((s, e) => s + (e.b === n.id ? e.f : 0) - (e.a === n.id ? e.f : 0), 0), 0)
}

test('the largest flow equals the smallest cut, tried over every cut', () => {
  for (let round = 0; round < 300; round++) {
    const n = rnd(2, 6), o = random(n), all = maximise(o)
    let least = Infinity
    for (let m = 0; m < 1 << n; m++) if (m & 1 && !(m >> (n - 1) & 1)) least = Math.min(least, o.edges.reduce((s, e) => s + (m >> (e.a - 1) & 1 && !(m >> (e.b - 1) & 1) ? e.c : 0), 0))
    sound(all)
    assert.equal(valueOf(all), least)
    const cut = minCut(all)!
    assert.equal(cut.size, least)
    assert.ok(cut.side.has(all.s) && !cut.side.has(all.t))
    // Step by step gets to the same place.
    let now = o, steps = 0
    for (let path = findPath(now); path; path = findPath(now)) { now = { ...now, path }; const p = pathNow(now)!, was = valueOf(now); now = pushPath(now); sound(now); assert.equal(valueOf(now), was + p.least); assert.ok(p.least > 0 && ++steps < 200) }
    assert.deepEqual(now.edges, all.edges)
    for (const q of arcsOf({ ...all, residual: true })) assert.ok(Number(q.label) > 0)
    // Edits keep the flow possible.
    if (all.edges.length) { sound(setCap(all, 0, rnd(0, 9))); sound(dropEdge(all, 0)); sound(linkNodes(all, 1, n)) }
    const gone = dropNode(all, rnd(1, n))
    sound(gone)
    assert.ok(cleanObjs({ objs: [gone] }).length === 1 || gone.nodes.length < 2)
    sound(setEnd(all, 's', n))
    assert.notEqual(setEnd(all, 's', n).s, setEnd(all, 's', n).t)
  }
  assert.equal(valueOf(maximise(newFlow(at))), 23)
})

test('a weighted directed graph becomes a network', () => {
  const g: GraphObj = { id: 'g', x: 0, y: 0, type: 'graph', name: 'g', directed: true, nodes: [0, 1, 2, 3].map(id => ({ id, x: id * 60, y: 30 })), edges: [{ a: 3, b: 1, w: '4' }, { a: 1, b: 0, w: '2' }, { a: 1, b: 2, w: '3' }, { a: 2, b: 0, w: '9' }] }
  const f = flowFrom(g, 0, 0)!
  assert.deepEqual([f.s, f.t, valueOf(maximise(f))], [4, 1, 4])
  assert.equal(flowFrom({ ...g, directed: false }, 0, 0), null)
  assert.equal(flowFrom({ ...g, edges: [{ a: 1, b: 2, w: '-3' }] }, 0, 0), null)
})

test('subsets and supersets come in loop order, each once', () => {
  for (let n = 1; n <= 6; n++) for (let m = 0; m < 1 << n; m++) {
    const every = Array.from({ length: 1 << n }, (_, i) => i)
    assert.deepEqual(subsets(m), every.filter(s => (s & m) === s).reverse())
    assert.deepEqual(supersets(m, n), every.filter(s => (s & m) === m))
    assert.equal(popcount(m), binary(m, n).replaceAll('0', '').length)
  }
  assert.deepEqual([combine(12, 10, 'and'), combine(12, 10, 'or'), combine(12, 10, 'xor')], [8, 14, 6])
  const o = { ...newMask(at), at: 1 }
  assert.deepEqual(stepOf(o), { s: 10, says: 's = (1011 − 1) & m = 1010' })
  assert.equal(stepOf({ ...o, up: true })!.says, 's = (1011 + 1) | m = 1111')
  for (let n = 1; n <= 6; n++) {
    const q = resize(resize({ ...newMask(at), m: 15, weights: ['1', '2', '3', '4'] }, n), n), l = maskLayout(q)
    assert.deepEqual(l.cells.map(c => c.m).sort((a, b) => a - b), Array.from({ length: 1 << q.names.length }, (_, i) => i))
    assert.ok(walkOf(q).every(s => s < 1 << q.names.length) && q.weights!.length === q.names.length && new Set(q.names).size === q.names.length)
    for (const a of l.cells) for (const b of l.cells) assert.ok(a === b || Math.abs(a.x - b.x) >= l.wide || Math.abs(a.y - b.y) >= 28)
  }
})

test('arrows hold on to parts and follow them', () => {
  const arrow = (o: Structure, key: string | number): [Obj, ArrowObj] => {
    const q = partsOf(o).find(p => p.key === key)!, s = snap([o.x + q.x + q.w / 2, o.y + q.y + q.h / 2 - 2], [o])
    assert.equal(s.hold?.node, key)
    return [o, { id: 'a', type: 'arrow', x: 0, y: 0, a: [-100, -100], b: s.at, to: s.hold, bend: 0, color: '#fff', head: 'end' }]
  }
  const after = (o: Structure, a: ArrowObj) => follow([o, a])[1] as ArrowObj
  const spot = (o: Structure, key: string | number) => { const q = partsOf(o).find(p => p.key === key)!; return [o.x + q.x + q.w / 2, o.y + q.y + q.h / 2] }
  for (const [o, key] of [[newTree(at), 'n5'], [newTree(at), 'c3'], [newDsu(at), 'e4'], [newPoints(at), 2], [newTrie(at), 'tshe'], [newFlow(at), 3], [newMask(at), 'm6'], [newMask(at), 'b1']] as [Structure, string | number][]) {
    const [, a] = arrow(o, key), moved = after({ ...o, x: 40, y: 30 }, a)
    assert.deepEqual([moved.b[0] - a.b[0], moved.b[1] - a.b[1]].map(Math.round), [40, 30])
  }
  // The part moves inside its structure.
  const d = newDsu(at), [, held] = arrow(d, 'e7'), joined = join(d, 7, 1)
  assert.deepEqual(after(joined, held).b.map(Math.round), spot(joined, 'e7').map(Math.round))
  // A point dragged across another keeps its own arrow.
  const p = newPoints(at) as PointsObj, [, hp] = arrow(p, 0), over: PointsObj = { ...p, pts: p.pts.map((q, i) => (i ? q : p.pts[4]!)) }
  const passed = after({ ...over, pts: over.pts.map((q, i) => (i ? q : [8, 8])) }, after(over, hp))
  assert.equal(passed.to?.node, 0)
  assert.deepEqual(passed.b, [240, 0])
  // Deleting an earlier point renumbers; deleting the held one lets go.
  const [, h3] = arrow(p, 3), fewer = after(dropPoint(p, 1), h3)
  assert.deepEqual([fewer.to?.node, fewer.to?.of, fewer.b], [2, 5, h3.b])
  assert.equal(after(dropPoint(p, 3), h3).to, undefined)
  const tr = newTrie(at), [, ht] = arrow(tr, 'tshe')
  assert.equal(after({ ...tr, words: ['he', 'his'] }, ht).to, undefined)
  assert.equal(after({ ...tr, words: ['a', 'she'] }, ht).to?.node, 'tshe')
})

test('a pasted list of words becomes a trie', () => {
  const kinds = (s: string) => textToObjs(s, at).map(o => o.type)
  assert.deepEqual(kinds('he\nshe\nhers'), ['trie'])
  assert.deepEqual(kinds('3\ncat\ncar\ndog'), ['trie'])
  assert.deepEqual(kinds('abc\nabd'), ['grid'])
  assert.deepEqual(kinds('Some notes\nabout this'), ['text'])
})

test('files with broken structures are dropped instead of hanging the page', () => {
  const t = newTrie(at), f = newFlow(at), m = newMask(at), good = [t, f, m, maximise(f), { ...f, path: findPath(f)! }, { ...m, k: 3, op: 'xor', at: 2, weights: ['1', '2', '3', '4'] }]
  assert.equal(cleanObjs({ objs: good }).length, good.length)
  const bad = [{ ...t, words: [] }, { ...t, words: ['a b'] }, { ...t, words: [''] }, { ...t, words: [1] }, { ...t, words: ['x'.repeat(5000)] }, { ...t, find: 4 }, { ...f, s: 9 }, { ...f, t: 1 }, { ...f, nodes: [] }, { ...f, nodes: f.nodes.map(n => ({ ...n, id: 1 })) },
    { ...f, edges: [{ a: 1, b: 99, c: 1, f: 0 }] }, { ...f, edges: [{ a: 1, b: 2, c: 1, f: 2 }] }, { ...f, edges: [{ a: 1, b: 2, c: 0.5, f: 0 }] }, { ...f, path: 'x' }, { ...m, names: [] }, { ...m, names: 'ABCDEFG'.split('') }, { ...m, m: 99 }, { ...m, op: 'nand' }, { ...m, weights: ['1'] }, { ...m, at: -1 }]
  for (const o of bad) assert.deepEqual(cleanObjs({ objs: [o] }), [], JSON.stringify(o).slice(0, 200))
  // A path that doesn't fit the edges is ignored.
  for (const path of [[[99, 0]], [[0, 1]], [[0, 0], [0, 0]], [[0, 7]]]) assert.equal(pathNow({ ...f, path: path as [number, 0][] }), null)
  for (const o of good) { const b = box(o as Obj); assert.ok([b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 100 && b.h > 100) }
})
