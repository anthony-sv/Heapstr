import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RunEvent, StressEvent } from '../shared/types.ts'

// Uses the real compilers on this machine; languages that aren't installed are skipped.
const root = mkdtempSync(join(tmpdir(), 'heapstr-test-'))
process.env.HEAPSTR_WORKSPACE = root
const store = await import('../server/store.ts')
const { runScratch, runTests, stress } = await import('../server/judge.ts')
const { listToolchains, cleanup } = await import('../server/toolchains.ts')
const tools = await listToolchains()
after(() => { cleanup(); rmSync(root, { recursive: true, force: true }) })

const CPP = (b: string) => `#include <iostream>\n#include <vector>\nusing namespace std;\nint main(){ long long a,b; cin>>a>>b; ${b} }`
const PROGRAMS = {
  cpp: { ok: CPP('cout<<a+b<<endl;'), loop: CPP('volatile int x=0; while(true) x=x+1;'), crash: CPP('return 3;'), bad: 'int main( {', deep: `#include <cstdio>\nint f(int n, volatile int* p){ volatile int x[16]; x[0]=n; return n? f(n-1,x)+x[0]%2 : 0; }\nint main(){ int z=0; std::printf("%d", f(1000000,&z)>0 ? 5 : 0); }` },
  python: { ok: 'a,b=map(int,input().split())\nprint(a+b)', loop: 'while True: pass', crash: 'raise SystemExit(3)', bad: 'def (', deep: '' },
  csharp: { ok: 'var p = Console.ReadLine().Split().Select(long.Parse).ToArray(); Console.WriteLine(p[0]+p[1]);', loop: 'while(true){}', crash: 'Environment.Exit(3);', bad: 'class {', deep: '' },
  java: { ok: 'import java.util.*; public class Sol { public static void main(String[] x){ Scanner s=new Scanner(System.in); System.out.println(s.nextLong()+s.nextLong()); } }', loop: 'public class Main { public static void main(String[] x){ while(true){} } }', crash: 'public class Main { public static void main(String[] x){ System.exit(3); } }', bad: 'public class Main {', deep: '' },
}

for (const tc of tools) test(tc.label, async t => {
  const meta = store.create({ name: `sum ${tc.id}`, timeLimit: 1000, tests: [{ input: '2 3\n', output: '5\n' }] })
  store.patchMeta(meta.id, { toolchain: { solution: tc.id, brute: tc.id } })
  const go = async (src: string) => {
    store.writeCode(meta.id, 'solution', tc.lang, src)
    const ev: RunEvent[] = []
    await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => ev.push(e), () => false)
    return ev.find(e => e.type === 'result' || e.type === 'compile-error' || e.type === 'error')!
  }
  const P = PROGRAMS[tc.lang]
  const ok = await go(P.ok)
  assert.equal(ok.type === 'result' && ok.result.verdict, 'AC', JSON.stringify(ok))
  t.diagnostic(`accepted in ${ok.type === 'result' && ok.result.ms} ms`)
  const loop = await go(P.loop)
  assert.equal(loop.type === 'result' && loop.result.verdict, 'TLE', JSON.stringify(loop))
  const crash = await go(P.crash)
  assert.equal(crash.type === 'result' && crash.result.verdict, 'RE', JSON.stringify(crash))
  const bad = await go(P.bad)
  assert.equal(bad.type, 'compile-error', JSON.stringify(bad))
  if (P.deep) { const deep = await go(P.deep); assert.notEqual(deep.type === 'result' && deep.result.verdict, 'RE', JSON.stringify(deep)) }
})

test('stress finds a small counterexample', { skip: !tools.some(t => t.lang === 'cpp') }, async t => {
  const tc = tools.find(x => x.lang === 'cpp')!
  const meta = store.create({ name: 'max', constraints: '1≤n≤10^5\n-10^9≤a_i≤10^9', tests: [{ input: '3\n1 2 3\n', output: '3\n' }] })
  assert.equal(meta.shape, 'n\na[n]')
  store.patchMeta(meta.id, { toolchain: { solution: tc.id, brute: tc.id } })
  const src = (init: string) => `#include <iostream>\nint main(){ long long n,x,m=${init}; std::cin>>n; while(n--){ std::cin>>x; if(x>m) m=x; } std::cout<<m; }`
  const run = async (init: string) => {
    store.writeCode(meta.id, 'solution', 'cpp', src(init))
    store.writeCode(meta.id, 'brute', 'cpp', src('-4e18'))
    const ev: StressEvent[] = []
    const start = performance.now()
    await stress(store.readMeta(meta.id), 100, e => ev.push(e), () => false)
    t.diagnostic(`${ev.filter(e => e.type === 'progress').length} rounds in ${Math.round(performance.now() - start)} ms`)
    return ev
  }
  const bad = (await run('0')).find(e => e.type === 'failure')
  assert.ok(bad?.type === 'failure' && bad.verdict === 'WA')
  assert.match(bad.input, /^1\n-\d+\n$/)
  assert.ok((await run('-4e18')).some(e => e.type === 'clean'))
})

for (const tc of tools) test(`loose code: ${tc.label}`, async () => {
  const P = PROGRAMS[tc.lang]
  const ok = await runScratch(tc.id, P.ok, '2 3\n')
  assert.deepEqual([ok.ok, ok.output.trim()], [true, '5'], JSON.stringify(ok))
  const bad = await runScratch(tc.id, P.bad, '')
  assert.ok(!bad.ok && bad.error && bad.ms === null)
  const crash = await runScratch(tc.id, P.crash, '')
  assert.ok(!crash.ok && /code 3/.test(crash.error), JSON.stringify(crash))
})
