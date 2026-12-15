import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { StressEvent } from '../shared/types.ts'
import { GENERATORS } from '../web/templates.ts'

// Uses the real compilers on this machine; languages that aren't installed are skipped.
const root = mkdtempSync(join(tmpdir(), 'heapstr-gen-'))
process.env.HEAPSTR_WORKSPACE = root
const store = await import('../server/store.ts')
const { generateOne, stress } = await import('../server/judge.ts')
const { canDebug, cleanup, debugCpp, listToolchains } = await import('../server/toolchains.ts')
const { readReport } = await import('../server/debug.ts')
const tools = await listToolchains()
after(() => { cleanup(); rmSync(root, { recursive: true, force: true }) })
const python = tools.some(t => t.id === 'python')

for (const tc of tools) test(`example generator: ${tc.label}`, async () => {
  const meta = store.create({ name: `gen ${tc.id}` })
  store.patchMeta(meta.id, { inputs: 'custom', toolchain: { generator: tc.id } })
  store.writeCode(meta.id, 'generator', tc.lang, GENERATORS[tc.lang])
  const seen = new Set<string>()
  for (const [seed, size] of [[1, 1], [2, 10], [3, 10], [999_999_999, 10], [2, 10]] as const) {
    const r = await generateOne(store.readMeta(meta.id), seed, size)
    assert.ok('input' in r, JSON.stringify(r))
    const [n, ...a] = r.input.trim().split(/\s+/).map(Number)
    assert.ok(n! >= 1 && n! <= size && a.length === n && a.every(x => x >= 1 && x <= 10), r.input)
    assert.ok(!r.input.includes('\r'))
    seen.add(r.input)
  }
  assert.ok(seen.size >= 2 && seen.size <= 4, 'the same seed gives the same input')
})

test('stress testing uses your generator and needs no input format', { skip: !python }, async () => {
  const meta = store.create({ name: 'bipartite only' })
  store.patchMeta(meta.id, { inputs: 'custom', toolchain: { solution: 'python', brute: 'python', generator: 'python' } })
  const go = async (total = 60) => { const ev: StressEvent[] = []; await stress(store.readMeta(meta.id), total, e => ev.push(e), () => false); return ev }
  assert.ok((await go()).some(e => e.type === 'error'), 'an empty solution is reported')
  store.writeCode(meta.id, 'brute', 'python', 'n = int(input())\nprint(sum(map(int, input().split())))')
  store.writeCode(meta.id, 'solution', 'python', 'n = int(input())\na = list(map(int, input().split()))\nprint(sum(a) if n < 4 else 0)')
  assert.match((await go()).map(e => (e.type === 'error' ? e.message : '')).join(''), /Write the generator first/)
  store.writeCode(meta.id, 'generator', 'python', GENERATORS.python)
  const bad = (await go()).find(e => e.type === 'failure')
  assert.ok(bad?.type === 'failure')
  assert.match(bad.input, /^4\n/, 'shrunk to the smallest n that fails')
  store.writeCode(meta.id, 'solution', 'python', 'n = int(input())\nprint(sum(map(int, input().split())))')
  assert.ok((await go(20)).some(e => e.type === 'clean'))
  for (const [code, why] of [['raise ValueError("oops")', /crashed[\s\S]*oops/], ['pass', /printed nothing/]] as const) {
    store.writeCode(meta.id, 'generator', 'python', code)
    assert.match((await go(20)).map(e => (e.type === 'error' ? e.message : '')).join(''), why)
  }
})

test('problems made before generators existed still open', () => {
  const meta = store.create({ name: 'old one' })
  writeFileSync(join(root, 'problems', meta.id, 'problem.json'), JSON.stringify({ name: 'old one', toolchain: { solution: 'python', brute: 'python' } }))
  const m = store.readMeta(meta.id)
  assert.deepEqual([m.inputs, m.toolchain.generator, m.toolchain.solution], ['format', '', 'python'])
})

test('only code saved by other programs is reported', async () => {
  const meta = store.create({ name: 'watched' })
  const seen: string[] = []
  const w = store.watchCode(e => { if (e.id === meta.id) seen.push(`${e.slot}.${e.lang}`) })
  const wait = () => new Promise(r => setTimeout(r, 500))
  try {
    store.writeCode(meta.id, 'solution', 'cpp', 'int main(){}')
    await wait()
    assert.deepEqual(seen, [])
    writeFileSync(join(root, 'problems', meta.id, 'solution.cpp'), 'int main(){ return 0; }')
    writeFileSync(join(root, 'problems', meta.id, 'notes.txt'), 'x')
    await wait()
    assert.deepEqual(seen, ['solution.cpp'])
    // Saved again without a change, as editors do.
    writeFileSync(join(root, 'problems', meta.id, 'solution.cpp'), 'int main(){ return 0; }')
    await wait()
    assert.deepEqual(seen, ['solution.cpp'])
  } finally { w.close() }
})

test('a folder open in another editor keeps its name', () => {
  const meta = store.create({})
  store.openElsewhere(meta.id, 'solution', 'python', 'print(1)')
  assert.equal(store.readCode(meta.id, 'solution', 'python'), 'print(1)')
  store.patchMeta(meta.id, { name: 'Named later' })
  store.tidyFolders()
  assert.equal(store.readMeta(meta.id).id, meta.id)
})

const BUGS = `#include <bits/stdc++.h>
using namespace std;
int deep(int n) { volatile int x[50]; x[0] = n; return deep(n + 1) + x[0]; }
int main() {
    int k; cin >> k;
    vector<int> a(5);
    int b[5] = {0};
    if (k == 1) a[k + 4] = 1;
    if (k == 2) b[k + 3] = 1;
    if (k == 3) { int x = INT_MAX; x += k; cout << x; }
    if (k == 4) cout << 10 / (k - 4);
    if (k == 5) { int* p = new int[3]; p[k] = 1; cout << p[k]; }
    if (k == 6) cout << deep(0);
    if (k == 7) a.at(k) = 1;
    if (k == 8) { auto it = a.begin(); a.push_back(1); cout << *it; }
    if (k == 9) assert(k < 5);
    if (k == 10) while (true) k = 10;
    if (k == 11) return 3;
    cout << "fine";
}
`
test('a debug run names the line and the reason', { skip: !(await canDebug()) }, async () => {
  const at = async (k: number) => { const r = await debugCpp(BUGS, `${k}\n`); return [r.found, r.line, r.title] as const }
  assert.deepEqual((await at(0)).slice(0, 2), [false, null])
  const want: [number, number, RegExp][] = [
    [1, 8, /out-of-bounds index 5.*holds 5/], [2, 9, /index 5 out of bounds/i], [3, 10, /overflow/], [4, 11, /division by zero/i],
    [5, 12, /past the end/], [6, 3, /Recursion/], [7, 14, /out_of_range/], [8, 15, /singular|invalid/i], [9, 16, /assert\(k < 5\)/],
  ]
  for (const [k, line, why] of want) { const r = await at(k); assert.equal(r[1], line, `${k}: ${r}`); assert.match(r[2], why) }
  assert.match((await at(10))[2], /first 20 seconds/)
  assert.match((await at(11))[2], /code 3/)
  assert.match((await debugCpp('int main( {', '')).title, /did not compile/)
  assert.equal(readReport('just some debug output'), null)
})
