import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DOMParser } from 'linkedom'
import { analyze } from '../shared/analyze.ts'
import { parseConstraints } from '../shared/constraints.ts'
import { inferShape, parseShape } from '../shared/shape.ts'
import type { StressEvent } from '../shared/types.ts'
import { readStatement } from '../web/statement.ts'

const root = mkdtempSync(join(tmpdir(), 'heapstr-live-'))
process.env.HEAPSTR_WORKSPACE = root
const store = await import('../server/store.ts')
const { runTests, stress } = await import('../server/judge.ts')
const { listToolchains, cleanup } = await import('../server/toolchains.ts')
after(() => { cleanup(); rmSync(root, { recursive: true, force: true }) })

// A multi-test problem made of plain numbers, marked up the way Codeforces renders it.
const m = (s: string) => `<span class="MathJax"><nobr>junk</nobr><span class="MJX_Assistive_MathML"><math>${s}</math></span></span>`
const i = (s: string) => `<mi>${s}</mi>`
const range = (lo: number, a: string, b: string) => m(`<mn>${lo}</mn><mo>≤</mo>${i(a)}<mo>,</mo>${i(b)}<mo>≤</mo><msup><mn>10</mn><mn>9</mn></msup>`)
const html = `<div class="problem-statement"><div class="header"><div class="title">A. Two Counters</div><div class="time-limit"><div class="property-title">time limit per test</div>1 second</div><div class="memory-limit"><div class="property-title">memory limit per test</div>256 megabytes</div></div>
<div class="input-specification"><div class="section-title">Input</div><p>One integer ${m(i('t'))} (${m(`<mn>1</mn><mo>≤</mo>${i('t')}<mo>≤</mo><mn>100</mn>`)}).</p><p>Then ${m(i('x'))} and ${m(i('y'))} (${range(0, 'x', 'y')}).</p><p>Then ${m(i('a'))} and ${m(i('b'))} (${range(1, 'a', 'b')}).</p></div>
<div class="sample-tests"><div class="section-title">Example</div><div class="sample-test"><div class="input"><div class="title">Input<div title="Copy" class="input-output-copier">Copy</div></div><pre>2\n1 3\n391 555\n0 0\n9 4\n</pre></div><div class="output"><div class="title">Output<div title="Copy" class="input-output-copier">Copy</div></div><pre>1337\n0\n</pre></div></div></div></div>`

test('from pasted statement to stress test', async t => {
  const s = readStatement(html, '', x => new DOMParser().parseFromString(`<html><body>${x}</body></html>`, 'text/html') as unknown as Document)
  assert.equal(s.name, 'A. Two Counters')
  assert.equal(s.timeLimit, 1000)
  const shape = inferShape(s.tests.map(x => x.input), s.constraints)
  assert.equal(shape, 'tests t:\nx y\na b')
  const a = analyze(parseConstraints(s.constraints), parseShape(shape!), 1000, 256, 'cpp')
  assert.deepEqual(a.warnings.map(w => w.title), ['Products need long long'])
  t.diagnostic(JSON.stringify({ constraints: s.constraints, sizes: a.sizes, target: a.target }))

  const tc = (await listToolchains()).find(x => x.lang === 'cpp')
  if (!tc) return
  const meta = store.create({ name: 'two', timeLimit: 1000, constraints: s.constraints, tests: s.tests })
  store.patchMeta(meta.id, { shape: shape!, toolchain: { solution: tc.id, brute: tc.id } })
  const main = (body: string) => `#include <algorithm>\n#include <iostream>\n#include <vector>\nusing namespace std;\nint main(){ int t; cin>>t; while(t--){ long long x,y,a,b; cin>>x>>y>>a>>b; ${body} } }`
  store.writeCode(meta.id, 'brute', 'cpp', main(`vector<vector<long long>> d(x+1, vector<long long>(y+1)); for(int i=0;i<=x;i++) for(int j=0;j<=y;j++){ if(!i&&!j) continue; long long c=4e18; if(i) c=min(c,d[i-1][j]+a); if(j) c=min(c,d[i][j-1]+a); if(i&&j) c=min(c,d[i-1][j-1]+b); d[i][j]=c; } cout<<d[x][y]<<"\\n";`))
  const go = async (sol: string) => {
    store.writeCode(meta.id, 'solution', 'cpp', main(sol))
    const seen: string[] = []
    await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => { if (e.type === 'result') seen.push(e.result.verdict) }, () => false)
    const ev: StressEvent[] = []
    const t0 = performance.now()
    await stress(store.readMeta(meta.id), 300, e => ev.push(e), () => false)
    t.diagnostic(`stress ${Math.round(performance.now() - t0)} ms`)
    return { seen, end: ev.filter(e => e.type !== 'progress' && e.type !== 'compiling' && e.type !== 'done') }
  }
  // The brute force can't survive x = 10^9; stress testing has to back off, not give up.
  const good = await go('cout<<abs(x-y)*a+min(x,y)*min(2*a,b)<<"\\n";')
  assert.deepEqual(good.seen, ['AC'])
  assert.deepEqual(good.end, [{ type: 'clean', total: 300 }])
  const bad = await go('cout<<abs(x-y)*a+min(x,y)*b<<"\\n";')
  assert.equal(bad.end[0]?.type, 'failure')
  if (bad.end[0]?.type === 'failure') t.diagnostic(JSON.stringify(bad.end[0]))
})
