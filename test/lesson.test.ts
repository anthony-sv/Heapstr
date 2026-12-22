import { readdirSync, readFileSync } from 'node:fs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { checkLesson, lessonFromFile, lessonToFile, settle, toFrames } from '../shared/lesson.ts'
import { shippedLessons } from '../server/store.ts'
import { cleanup, listToolchains, tracePython } from '../server/toolchains.ts'
import { traceCpp } from '../server/record.ts'
import { withHints } from '../shared/hints.ts'

after(cleanup)
const list = (v: unknown) => (v as { v: string[] }).v

const WINDOW = `k = int(input())
a = list(map(int, input().split()))
l = total = best = 0
for r, x in enumerate(a):
    total += x
    while total > k:
        total -= a[l]
        l += 1
    best = max(best, r - l + 1)
print(best)
`
test('sliding window: pointers, skipping the input, and what changed', async () => {
  const t = await tracePython(WINDOW, '8\n2 1 3 2 4 1 1 2\n')
  assert.equal(t.out, '4\n')
  assert.equal(t.error, null)
  assert.deepEqual(t.pointers.map(p => p.join()).sort(), ['a,l,0', 'a,r,0'])
  const all = toFrames(t, 'all'), few = toFrames(t, 'changes')
  assert.equal(all[0]!.line, 3, 'starts after the input is read')
  assert.ok(few.length < all.length)
  const add = few.find(f => f.line === 5)!
  assert.deepEqual(Object.keys(add.changed), ['total'])
  assert.deepEqual([add.before.total, add.after.total], [{ t: 'scalar', v: '0' }, { t: 'scalar', v: '2' }])
  // A quiet line comes back when it has something to say.
  const quiet = all.find(f => f.line === 6)!
  assert.ok(!few.some(f => f.key === quiet.key))
  assert.ok(toFrames(t, 'changes', { [quiet.key]: { ask: 'Too big?' } }).some(f => f.key === quiet.key))
})

test('graphs, queues and grids', async () => {
  const t = await tracePython(`from collections import deque
g = [[1, 2], [0, 3], [0, 3], [1, 2]]
dist = [-1] * 4
dist[0] = 0
q = deque([0])
while q:
    v = q.popleft()
    for u in g[v]:
        if dist[u] < 0:
            dist[u] = dist[v] + 1
            q.append(u)
dp = [[0] * 3 for _ in range(2)]
for i in range(2):
    for j in range(3):
        dp[i][j] = i * j
print(dist)`, '')
  assert.equal(t.out, '[0, 1, 1, 2]\n')
  const fs = toFrames(t, 'changes')
  assert.deepEqual(fs.filter(f => f.line === 10).map(f => f.changed.dist), [[1], [2], [3]])
  assert.deepEqual(fs.find(f => f.line === 11)!.changed.q, [0])
  assert.ok(t.pointers.some(p => p.join() === 'dp,j,1') && t.pointers.some(p => p.join() === 'dp,i,0'))
  assert.equal(list(fs.at(-1)!.after.dist).join(), '0,1,1,2')
})

test('recursion shows the calls that are open', async () => {
  const t = await tracePython('def f(n):\n    if n < 2:\n        return n\n    return f(n - 1) + f(n - 2)\nprint(f(4))\n', '')
  assert.equal(t.out, '3\n')
  assert.ok(t.steps.some(s => s.stack.join(' ') === 'f(4) f(3) f(2) f(1)'))
})

test('mistakes and endless loops are reported, not hung on', async () => {
  const bad = await tracePython('a = [1]\nprint(a[3])\n', '')
  assert.deepEqual(bad.error, { line: 2, text: 'IndexError: list index out of range' })
  assert.equal(bad.steps.length >= 2, true)
  assert.equal((await tracePython('for x in\n', '')).error?.line, 1)
  const loop = await tracePython('try:\n    i = 0\n    while True:\n        i += 1\nexcept Exception:\n    pass\n', '')
  assert.equal(loop.cut, true)
  const big = await tracePython('a = list(range(1000))\nb = 1\n', '')
  assert.deepEqual(big.steps.at(-1)!.vars.a, { t: 'big', n: 1000 })
})

test('only well-formed lessons are accepted', () => {
  assert.equal(checkLesson({ pages: [] }), null)
  assert.equal(checkLesson({ pages: [{ id: 'a', type: 'run', title: '', code: 1 }] }), null)
  assert.ok(checkLesson({ pages: [{ id: 'a', type: 'board', title: '', board: null }] }))
})

const gcc = (await listToolchains()).find(t => t.id === 'wsl-gcc' || t.id === 'gcc')

test('every shipped lesson is valid, runs, and has no note on a step that never happens', { timeout: 600_000 }, async () => {
  const dir = new URL('../lessons/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const lesson = checkLesson(JSON.parse(readFileSync(new URL(f, dir), 'utf8')))
    assert.ok(lesson, f)
    for (const p of lesson.pages) if (p.type === 'run') {
      // C++ pages need GCC, which not every machine running the tests has.
      if (p.lang === 'cpp' && !gcc) continue
      const raw = p.lang === 'cpp' ? await traceCpp(p.code, p.input, gcc!.id) : await tracePython(p.code, p.input)
      assert.equal(raw.error, null, `${f}: ${p.title}`)
      // As the lesson shows it.
      const t = settle(withHints(raw, p.code))
      const keys = new Set(toFrames(t, p.show, p.notes).map(x => x.key))
      for (const k of Object.keys(p.notes)) assert.ok(keys.has(k), `${f}: ${p.title} has a note on missing step ${k}`)
    }
  }
})

test('shipped lessons are listed in teaching order', () => {
  assert.deepEqual(shippedLessons().map(l => l.file), ['first-problem', 'complexity', 'sliding-window', 'stacks-queues', 'sets-heaps'].map(f => `${f}.json`))
})

test('index variables left over from reading the input are dropped', async () => {
  const t = settle(await tracePython('n = int(input())\ng = [[] for _ in range(3)]\nfor _ in range(n):\n    a, b = map(int, input().split())\n    g[a].append(b)\n    g[b].append(a)\nseen = [0] * 3\nfor v in range(3):\n    seen[v] = len(g[v])\n', '2\n0 1\n1 2\n'))
  assert.deepEqual([...new Set(t.pointers.map(p => p[1]))], ['v'])
  const last = t.steps.at(-1)!.vars
  assert.deepEqual([last.a, last.b, last.n?.t], [undefined, undefined, 'scalar'])
})

test('a lesson survives being exported and opened, and bad files are refused', () => {
  const l = checkLesson(JSON.parse(readFileSync(new URL('../lessons/sliding-window.json', import.meta.url), 'utf8')))!
  const back = lessonFromFile(JSON.parse(lessonToFile('Mine', l)))
  assert.deepEqual(back, { name: 'Mine', lesson: l })
  for (const bad of [null, 5, [], {}, { name: 'x' }, { pages: [{ type: 'board' }] }]) assert.equal(lessonFromFile(bad), null)
  // Broken objects would crash the board, so they are left out.
  const odd = checkLesson({ pages: [{ id: 'a', type: 'board', title: '', board: { objs: [{ id: 'x', x: 0, y: 0, type: 'array' }, { id: 'y', x: 0, y: 0, type: 'text', text: 'ok' }, null, { type: 'nope' }] } }] })!
  assert.deepEqual((odd.pages[0] as { board: { objs: { id: string }[] } }).board.objs.map(o => o.id), ['y'])
})

test('heapq lists are heaps, and bisect finds a place in a list', async () => {
  const t = await tracePython(`import heapq
from bisect import bisect_left
h = []
for x in [5, 1, 4]:
    heapq.heappush(h, x)
a = [1, 3, 3, 7]
i = bisect_left(a, 3)
done = 1
`, '')
  assert.equal(t.error, null)
  const end = t.steps.at(-1)!.vars
  assert.deepEqual(end.h, { t: 'heap', v: ['1', '5', '4'], min: true })
  assert.deepEqual(end.i, { t: 'scalar', v: '1' })
  assert.ok(t.pointers.some(p => p[0] === 'a' && p[1] === 'i'))
})
