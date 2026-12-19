import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { traceCpp, traceCsharp } from '../server/record.ts'
import { toFrames } from '../shared/lesson.ts'
import type { Trace } from '../shared/lesson.ts'
import { cleanup, listToolchains, tracePython } from '../server/toolchains.ts'

// The three recorders agree: on the call stack, on cutting long loops short, and on functions a hint says to skip.
after(cleanup)
const tools = await listToolchains()
const deepest = (t: { steps: { stack: string[] }[] }) => t.steps.reduce((a, s) => (s.stack.length > a.length ? s.stack : a), [] as string[])
const py = `def f(a, i, s, b, x, d):
    if i == 0:
        return 0
    return f(a, i - 1, s, b, x, d) + 1
print(f([1, 2], 2, "hi", True, 1.5, {1: 2}))
`
const cpp = `#include <bits/stdc++.h>
using namespace std;
long long f(vector<int>& a, int i, string s, bool b, double x, map<int,int> d, char c, pair<int,int> p) {
  if (i == 0) return 0;
  return f(a, i - 1, s, b, x, d, c, p) + 1;
}
int main() { vector<int> a{1, 2}; cout << f(a, 2, "hi", true, 1.5, {{1, 2}}, 'z', {3, 4}) << endl; }
`
const cs = `using System; using System.Collections.Generic;
class P {
  static long F(List<int> a, int i, string s, bool b, double x, Dictionary<int,int> d, char c, (int, int) p) {
    if (i == 0) return 0;
    return F(a, i - 1, s, b, x, d, c, p) + 1;
  }
  static void Main() { Console.WriteLine(F(new List<int>{1, 2}, 2, "hi", true, 1.5, new Dictionary<int,int>{{1, 2}}, 'z', (3, 4))); }
}
`

test('Python: every argument keeps its place', async t => {
  try { assert.deepEqual(deepest(await tracePython(py, '')).at(-1), "f(…, 0, 'hi', True, 1.5, …)") }
  catch (e) { if (/needs Python/.test((e as Error).message)) return t.skip(); throw e }
})
test('C++: every argument keeps its place', { skip: !tools.some(t => t.id === 'wsl-gcc' || t.id === 'gcc'), timeout: 240_000 }, async () => {
  assert.deepEqual(deepest(await traceCpp(cpp, '')).at(-1), `f(…, 0, "hi", true, 1.5, …, 'z', (3, 4))`)
})
test('C#: every argument keeps its place', { skip: !tools.some(t => t.lang === 'csharp'), timeout: 240_000 }, async () => {
  assert.deepEqual(deepest(await traceCsharp(cs, '')).at(-1), `F(…, 0, "hi", true, 1.5, …, 'z', (3, 4))`)
})

// A factorial table up to 10^5 would fill the recording long before the interesting part: it is recorded again,
// each loop cut short after 10 rounds. power is skipped by a hint, so it is never on the stack.
const big = { py: `def power(a, b, m):
    r = 1
    while b:
        if b & 1:
            r = r * a % m
        a = a * a % m
        b >>= 1
    return r
# heapstr: skip power
N = 100000
f = [1] * (N + 1)
for i in range(1, N + 1):
    f[i] = f[i - 1] * i % 998244353
for i in range(100000): M = i
for i in range(3):
    for j in range(50):
        pass
print(f[N], power(2, 10**9, 998244353))
`, cpp: `#include <bits/stdc++.h>
using namespace std;
const int MOD = 998244353;
long long power(long long a, long long b) { // heapstr: skip power
  long long r = 1;
  while (b) {
    if (b & 1) r = r * a % MOD;
    a = a * a % MOD;
    b >>= 1;
  }
  return r;
}
int main() {
  int N = 100000;
  vector<long long> f(N + 1, 1);
  for (int i = 1; i <= N; i++)
    f[i] = f[i - 1] * i % MOD;
  for (int i = 0; i < 3; i++) {
    for (int j = 0; j < 50; j++) {
      f[j] ^= 1;
    }
  }
  for (int i = 0; i < 100000; i++) f[i] += 1;
  cout << f[N] << " " << power(2, 1000000000) << endl;
}
`, cs: `const long MOD = 998244353;
// heapstr: skip Power
static long Power(long a, long b) {
  long r = 1;
  while (b > 0) {
    if ((b & 1) == 1) r = r * a % MOD;
    a = a * a % MOD;
    b >>= 1;
  }
  return r;
}
int N = 100000;
var f = new long[N + 1];
f[0] = 1;
for (int i = 1; i <= N; i++)
  f[i] = f[i - 1] * i % MOD;
for (int i = 0; i < 3; i++) {
  for (int j = 0; j < 50; j++) {
    f[j] ^= 1;
  }
}
for (int i = 0; i < 100000; i++) f[i] += 1;
Console.WriteLine($"{f[N]} {Power(2, 1000000000)}");
` }
const folds = (t: Trace) => toFrames(t, 'all').filter(f => f.ran !== undefined).map(f => f.ran)
/** In order: the factorial table, the 50 rounds inside each of 3, and a loop on one line, which gets no count. Each count leaves out the last round, which is recorded. */
const agree = (t: Trace, want: (number | null)[]) => {
  assert.equal(t.folded, 10)
  assert.ok(!t.cut && !t.error, JSON.stringify(t.error))
  assert.deepEqual(folds(t), want)
  const said = (k: string, v: string) => t.steps.some(s => s.vars[k]?.t === 'scalar' && (s.vars[k] as { v: string }).v === v)
  assert.ok(said('i', '100000') && said('j', '49'), 'the last rounds are recorded')
  assert.ok(toFrames(t, 'all').filter(f => f.last).length === 4, 'four cuts are followed by their last round')
  assert.ok(t.steps.every(s => !s.stack.length), 'power is skipped, so it is never on the stack')
  assert.match(t.out, /^215582594 851104391/)
}
test('Python: long loops are cut short, and power is skipped', async t => {
  try { agree(await tracePython(big.py, ''), [99989, null, 39, 39, 39]) }
  catch (e) { if (/needs Python/.test((e as Error).message)) return t.skip(); throw e }
})
test('C++: long loops are cut short, and power is skipped', { skip: !tools.some(t => t.id === 'wsl-gcc' || t.id === 'gcc'), timeout: 240_000 }, async () => agree(await traceCpp(big.cpp, ''), [99989, 39, 39, 39, null]))
test('C#: long loops are cut short, and power is skipped', { skip: !tools.some(t => t.lang === 'csharp'), timeout: 240_000 }, async () => agree(await traceCsharp(big.cs, ''), [99989, 39, 39, 39, null]))

// Arguments read as the call was made, even after the function changes them.
test('the call stack keeps the values a call was made with', { skip: !tools.some(t => t.id === 'wsl-gcc' || t.id === 'gcc'), timeout: 240_000 }, async () => {
  const c = await traceCpp(`#include <bits/stdc++.h>\nint half(int b) {\n  b /= 2;\n  return b;\n}\nint main() { std::cout << half(10); }\n`, '')
  assert.ok(c.steps.filter(s => s.line === 4).every(s => s.stack.at(-1) === 'half(10)'))
})
