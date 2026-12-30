import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readHints, withHints } from '../shared/hints.ts'
import { settle, toFrames } from '../shared/lesson.ts'
import type { Trace } from '../shared/lesson.ts'
import { traceCpp, traceCsharp } from '../server/record.ts'
import { cleanup, listToolchains, tracePython } from '../server/toolchains.ts'

after(cleanup)
const tools = await listToolchains()
const gcc = tools.find(t => t.id === 'wsl-gcc' || t.id === 'gcc')
const cpp = { skip: !gcc, timeout: 240_000 }, csharp = { skip: !tools.some(t => t.lang === 'csharp'), timeout: 240_000 }, python = { skip: !tools.some(t => t.lang === 'python'), timeout: 60_000 }
const value = (t: Trace, line: number, k: string) => { const v = t.steps.find(s => s.line === line)?.vars[k]; return v?.t === 'scalar' ? v.v : v?.t === 'list' ? v.v.join(' ') : undefined }

test('a skip covers its line, the statement below, or everything up to its end', () => {
  const quiet = (code: string) => { const h = readHints(code); return [h.quiet, h.bad] }
  assert.deepEqual(quiet('a();\nb(); // heapstr: skip\nc();'), [[[2, 2]], []])
  assert.deepEqual(quiet('for (int i = 0; i < 3; i++) { // heapstr: skip\n  if (x) { y(); }\n  s = "}";  // }\n}\nc();'), [[[1, 4]], []], 'a whole loop, brackets in text and comments aside')
  assert.deepEqual(quiet('for (int i = 0; i < 3; i++) // heapstr: skip\n  for (int j = 0; j < 3; j++)\n    a[i] = {1, 2};\nc();'), [[[1, 3]], []], 'without braces')
  assert.deepEqual(quiet('if (a) { // heapstr: skip\n  b();\n}\nelse if (c) {\n  d();\n} else\n  e();\nf();'), [[[1, 7]], []], 'with its else')
  assert.deepEqual(quiet('do { // heapstr: skip\n  a();\n} while (b);\nwhile (c) d();'), [[[1, 3]], []])
  assert.deepEqual(quiet('while (b) { // heapstr: skip\n  a();\n}\nwhile (c) d();'), [[[1, 3]], []])
  assert.deepEqual(quiet('// heapstr: skip\n\nfor (auto x : a) {\n  f(x);\n}\ng();'), [[[3, 5]], []], 'the statement below')
  assert.deepEqual(quiet('// heapstr: skip\na();\n\nb();\n// heapstr: end\nc();'), [[[2, 4]], []], 'up to its end')
  assert.deepEqual(quiet('// heapstr: skip\na();\nb();\n// heapstr: skip\nc();\nd();\n// heapstr: end'), [[[2, 2], [5, 6]], []], 'an end belongs to the skip nearest above it')
  assert.deepEqual(quiet('for i in range(3):  # heapstr: skip\n    a(i)\n\n    b(")")\nelse:\n    c()\nd()'), [[[1, 6]], []], 'by indentation in Python')
  assert.deepEqual(quiet('x = [1,  # heapstr: skip\n2,\n3]\ny = 1'), [[[1, 3]], []])
  assert.deepEqual(quiet('a();\n// heapstr: end\nb();\n// heapstr: skip'), [[], ['end', 'skip']])
  assert.deepEqual([readHints('// heapstr: skip f g').skip, readHints('// heapstr: skip f g').quiet], [['f', 'g'], []], 'names still mean functions')
})

const PY = `import sys
f = [1] * 8
# heapstr: skip
for i in range(1, 8):
    f[i] = f[i - 1] * i
def add(k):
    f[0] += k
    return k
for i in range(3):
    add(i)
# heapstr: end
n = int(input())
for q in range(n):  # heapstr: skip
    add(q)
print(f[0])
print(f[7])
`
const CPP = `#include <bits/stdc++.h>
using namespace std;
long long f[8] = {1};
int add(int k) {
  f[0] += k;
  return k;
}
int main() {
  int n;
  // heapstr: skip
  for (int i = 1; i < 8; i++)
    f[i] = f[i - 1] * i;
  for (int i = 0; i < 3; i++)
    add(i);
  // heapstr: end
  cin >> n;
  for (int q = 0; q < n; q++) { // heapstr: skip
    add(q);
  }
  cout << f[0] << "\\n";
  cout << f[7] << "\\n";
}
`
const CS = `var f = new long[8];
f[0] = 1;
int Add(int k) {
  f[0] += k;
  return k;
}
// heapstr: skip
for (int i = 1; i < 8; i++)
  f[i] = f[i - 1] * i;
for (int i = 0; i < 3; i++)
  Add(i);
// heapstr: end
int n = int.Parse(Console.ReadLine());
for (int q = 0; q < n; q++) { // heapstr: skip
  Add(q);
}
Console.WriteLine(f[0]);
Console.WriteLine(f[7]);
`
/** The skipped parts are one step each, nothing they call is stepped into, and the values after them are right. */
const agree = (t: Trace, code: string, one: [number, number], two: [number, number], prints: [number, number]) => {
  assert.equal(t.error, null)
  assert.equal(t.out.replace(/\r/g, ''), '10\n5040\n')
  for (const [a, b] of [one, two]) assert.equal(t.steps.filter(s => s.line >= a && s.line <= b).length, 1, `lines ${a} to ${b} are one step`)
  assert.ok(t.steps.every(s => !s.stack.length), 'nothing they call is stepped into')
  assert.equal(value(t, two[0], 'f'), '4 1 2 6 24 120 720 5040')
  assert.equal(value(t, prints[0], 'f'), '10 1 2 6 24 120 720 5040')
  const said = toFrames(settle(withHints(t, code)), 'changes').filter(f => f.out > f.outBefore).map(f => [f.line, t.out.slice(f.outBefore, f.out).trim()])
  assert.deepEqual(said, [[prints[0], '10'], [prints[1], '5040']], 'each print is a step of its own')
}
test('Python: skipped lines are one step', python, async () => agree(await tracePython(PY, '4\n'), PY, [4, 10], [13, 14], [15, 16]))
test('C++: skipped lines are one step', cpp, async () => agree(await traceCpp(CPP, '4\n', gcc!.id), CPP, [11, 14], [17, 19], [20, 21]))
test('C#: skipped lines are one step', csharp, async () => agree(await traceCsharp(CS, '4\n'), CS, [8, 11], [14, 16], [17, 18]))

const SIEVE = (skip: string, call: string) => `#include <bits/stdc++.h>
using namespace std;
const int N = 200000;
int low[N];
int solve() {
  int n; cin >> n;
  int c = 0;
  while (n > 1) {
    n /= low[n];
    c++;
  }
  return c;
}
int main() {
  for (int i = 2; i < N; i++) ${skip}
    if (!low[i])
      for (int j = i; j < N; j += i)
        if (!low[j]) low[j] = i;
  int t; cin >> t;
  while (t--) ${call};
}
`
test('a skipped sieve in main leaves the whole recording for solve', cpp, async () => {
  const quiet = SIEVE('// heapstr: skip', 'cout << solve() << "\\n"'), t = await traceCpp(quiet, '2\n12\n7\n', gcc!.id)
  assert.equal(t.out, '3\n1\n')
  assert.equal(t.folded, undefined, 'nothing has to be cut short')
  const said = toFrames(settle(withHints(t, quiet)), 'changes').filter(f => f.out > f.outBefore).map(f => t.out.slice(f.outBefore, f.out).trim())
  assert.deepEqual(said, ['3', '1'], 'what main prints shows as solve hands it over')
  const loud = await traceCpp(SIEVE('', 'solve()'), '2\n12\n7\n', gcc!.id)
  assert.equal(loud.folded, 10)
  assert.ok(t.steps.every(s => s.line < 14), 'a main that only gets ready, in skipped lines, is left out')
})
