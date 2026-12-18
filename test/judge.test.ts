import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RunEvent, StressEvent } from '../shared/types.ts'
import { CHECKERS } from '../web/templates.ts'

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

// Uses the example checkers people start from.
const PRINT = (s: string) => ({ cpp: `#include <cstdio>\nint main(){ puts("${s}"); }`, python: `print("${s}")`, csharp: `Console.WriteLine("${s}");`, java: `public class Main { public static void main(String[] a){ System.out.println("${s}"); } }` })

for (const tc of tools) test(`custom checker: ${tc.label}`, async () => {
  const meta = store.create({ name: `checker ${tc.id}`, timeLimit: 5000, tests: [{ input: '3\n', output: '1 2 3\n' }] })
  store.patchMeta(meta.id, { checker: 'custom', toolchain: { solution: tc.id, brute: tc.id, checker: tc.id } })
  store.writeCode(meta.id, 'checker', tc.lang, CHECKERS[tc.lang])
  const go = async (prints: string) => {
    store.writeCode(meta.id, 'solution', tc.lang, PRINT(prints)[tc.lang])
    const ev: RunEvent[] = []
    await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => ev.push(e), () => false)
    const r = ev.find(e => e.type === 'result')
    return r?.type === 'result' ? [r.result.verdict, r.result.note] : ev
  }
  assert.deepEqual(await go('3 1 2'), ['AC', undefined])
  const [verdict, note] = await go('3 1 1') as string[]
  assert.equal(verdict, 'WA')
  assert.match(note!, /^Not the same/)
})

test('a crashing checker is not a wrong answer, and stress testing uses the checker', { skip: !tools.some(t => t.id === 'python') }, async () => {
  const meta = store.create({ name: 'any divisor', constraints: '2≤n≤50', tests: [{ input: '12\n', output: '2\n' }] })
  store.patchMeta(meta.id, { shape: 'n', checker: 'custom', toolchain: { solution: 'python', brute: 'python', checker: 'python' } })
  const run = async () => { const ev: RunEvent[] = []; await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => ev.push(e), () => false); const r = ev.find(e => e.type === 'result'); return r?.type === 'result' ? r.result : null }
  const strain = async () => { const ev: StressEvent[] = []; await stress(store.readMeta(meta.id), 20, e => ev.push(e), () => false); return ev.filter(e => e.type !== 'progress' && e.type !== 'compiling' && e.type !== 'done')[0] }
  store.writeCode(meta.id, 'brute', 'python', 'n = int(input())\nprint(next(d for d in range(2, n + 1) if n % d == 0))')
  store.writeCode(meta.id, 'solution', 'python', 'n = int(input())\nprint(n)')
  store.writeCode(meta.id, 'checker', 'python', 'import sys\nraise ValueError("oops")')
  const r = await run()
  assert.equal(r?.verdict, 'JE')
  assert.match(r!.note!, /oops/)
  assert.equal((await strain())?.type, 'error')
  // Any divisor above 1 is fine, so n itself is as good as the smallest one.
  store.writeCode(meta.id, 'checker', 'python', 'import sys\nn = int(open(sys.argv[1]).read())\nd = int(open(sys.argv[2]).read())\nif d < 2 or n % d:\n    print(d, "does not divide", n)\n    sys.exit(1)')
  assert.equal((await run())?.verdict, 'AC')
  assert.equal((await strain())?.type, 'clean')
  store.writeCode(meta.id, 'solution', 'python', 'print(2)')
  const f = await strain()
  assert.ok(f?.type === 'failure' && /does not divide/.test(f.note!), JSON.stringify(f))
})

test('testlib.h is picked up from the workspace folder', { skip: !tools.some(t => t.lang === 'cpp') }, async () => {
  const tc = tools.find(t => t.lang === 'cpp')!
  writeFileSync(join(root, 'testlib.h'), '#include <cstdio>\n#include <cstdlib>\ninline void quitf(int code, const char* s) { std::fputs(s, stderr); std::exit(code); }\n')
  const meta = store.create({ name: 'lib', timeLimit: 5000, tests: [{ input: '1\n', output: '1\n' }] })
  store.patchMeta(meta.id, { checker: 'custom', toolchain: { solution: tc.id, checker: tc.id } })
  store.writeCode(meta.id, 'solution', 'cpp', PRINT('x').cpp)
  store.writeCode(meta.id, 'checker', 'cpp', '#include "testlib.h"\nint main(int argc, char** argv) { quitf(argc == 4 ? 1 : 3, "wrong answer from testlib"); }')
  const ev: RunEvent[] = []
  await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => ev.push(e), () => false)
  const r = ev.find(e => e.type === 'result')
  assert.deepEqual(r?.type === 'result' && [r.result.verdict, r.result.note], ['WA', 'wrong answer from testlib'], JSON.stringify(ev))
})

test('each test runs again with checks, which find overflow and bad indexes the normal run gets away with', { skip: !tools.some(t => t.lang === 'cpp') }, async () => {
  const { canDebug } = await import('../server/toolchains.ts')
  const cpp = tools.find(t => t.id === 'wsl-gcc') ?? tools.find(t => t.lang === 'cpp')!
  const meta = store.create({ name: 'checks', timeLimit: 1000, tests: [{ input: '2000000000\n', output: '-294967296\n' }, { input: '1\n', output: '2\n' }] })
  store.patchMeta(meta.id, { toolchain: { solution: cpp.id } })
  // The sum overflows int on the first test; the normal build wraps and prints what was expected.
  store.writeCode(meta.id, 'solution', 'cpp', '#include <bits/stdc++.h>\nint main() {\n  int n; std::cin >> n;\n  int twice = n;\n  twice += n;\n  std::cout << twice << "\\n";\n}\n')
  const events: RunEvent[] = []
  await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => events.push(e), () => false)
  const results = events.flatMap(e => (e.type === 'result' ? [e.result] : []))
  assert.deepEqual(results.map(r => r.verdict), ['AC', 'AC'])
  const checks = events.flatMap(e => (e.type === 'check' ? [e] : []))
  if (!await canDebug()) return assert.equal(checks.length, 0)
  assert.ok(events.some(e => e.type === 'checking'))
  assert.equal(checks.length, 1, JSON.stringify(events.filter(e => e.type !== 'result')))
  assert.equal(checks[0]!.testId, results[0]!.testId)
  assert.equal(checks[0]!.check.found, true)
  assert.equal(checks[0]!.check.line, 5)
  assert.match(checks[0]!.check.title, /overflow/i)
})

test('warnings come with a program that compiles, and -Wshadow is one of them', { skip: !tools.some(t => t.lang === 'cpp' && t.id !== 'msvc') }, async () => {
  const cpp = tools.find(t => t.id === 'wsl-gcc') ?? tools.find(t => t.id === 'gcc')!
  const meta = store.create({ name: 'warnings', timeLimit: 1000, tests: [{ input: '3\n', output: '3\n' }] })
  store.patchMeta(meta.id, { toolchain: { solution: cpp.id } })
  store.writeCode(meta.id, 'solution', 'cpp', '#include <iostream>\nint main() {\n  int n; std::cin >> n;\n  { int n = 3; std::cout << n << "\\n"; }\n}\n')
  const events: RunEvent[] = []
  await runTests(store.readMeta(meta.id), 'solution', store.readTests(meta.id), e => events.push(e), () => false)
  const w = events.find(e => e.type === 'warnings')
  assert.ok(w && w.type === 'warnings' && /-Wshadow/.test(w.log), JSON.stringify(events))
  assert.deepEqual(events.flatMap(e => (e.type === 'result' ? [e.result.verdict] : [])), ['AC'])
})
