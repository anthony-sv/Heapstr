import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build, canDebug, cleanup, debugCpp, listToolchains } from '../server/toolchains.ts'
import { atCursor, EXTENSIONS, forCursor, isWhole, placeSnippet, readSnippet, withNeeds } from '../shared/snippet.ts'
import type { Snippet } from '../shared/snippet.ts'
import { TEMPLATES } from '../web/templates.ts'

after(cleanup)
const LIB = resolve(import.meta.dirname, '..', 'library')
const all: Snippet[] = ['cpp', 'python'].flatMap(lang => (readdirSync(join(LIB, lang), { recursive: true }) as string[]).filter(f => /\.\w+$/.test(f)).map(f => {
  const path = f.replaceAll('\\', '/')
  return readSnippet(path, EXTENSIONS[path.split('.').at(-1)!]!, readFileSync(join(LIB, lang, f), 'utf8'), 'heapstr')
}))
const cpp = all.filter(s => s.lang === 'cpp')
const tools = await listToolchains()
// Visual Studio has no 128-bit numbers, so the reference is written for GCC.
const gcc = tools.find(t => t.id === 'gcc' || t.id === 'wsl-gcc')

test('every snippet is described, and what it needs exists', () => {
  assert.ok(cpp.length > 50)
  for (const s of all) {
    assert.ok(s.title && s.about.length > 20 && s.code.trim(), s.key)
    assert.ok(s.code.length < 5000, s.key)
    assert.equal(withNeeds(s, all).length, 1 + s.needs.length, `${s.key} needs something that isn't there`)
  }
})

/** Every block of library.cpp, with its snippet, in a namespace of its own. */
function program(): string {
  const blocks = readFileSync(join(import.meta.dirname, 'library.cpp'), 'utf8').replace(/\r\n/g, '\n').split(/^\/\/=== /m).slice(1).map(b => [b.slice(0, b.indexOf('\n')).trim(), b.slice(b.indexOf('\n') + 1)] as const)
  const tested = blocks.map(b => b[0])
  assert.deepEqual(cpp.map(s => s.key).filter(k => k !== 'other/template' && !tested.includes(k)), [], 'snippets without a test')
  const includes = new Set<string>()
  const lift = (code: string) => code.replace(/^#include.*$/gm, l => { includes.add(l); return '' })
  const body = blocks.map(([key, code], i) => {
    const s = cpp.find(x => x.key === key)
    assert.ok(s, `${key} has a test but no snippet`)
    return `namespace s${i} {\n${withNeeds(s, all).map(x => lift(x.code)).join('\n')}\nvoid test() {\nconst char* what_ = "${key}"; const int from_ = __LINE__;\n${code}}\n}\n`
  })
  return `#include <bits/stdc++.h>\n${[...includes].join('\n')}
using namespace std;
mt19937_64 source(12345);
long long R(long long l, long long r) { return uniform_int_distribution<long long>(l, r)(source); }
string word(int n, int letters) { string s; while (n--) s += char('a' + R(0, letters - 1)); return s; }
pair<vector<vector<int>>, vector<int>> tree(int n) {
  vector<vector<int>> g(n); vector<int> par(n, -1);
  int kind = R(0, 2);
  for (int v = 1; v < n; v++) { int p = kind == 0 ? v - 1 : kind == 1 ? R(0, v - 1) : R(max(0, v - 3), v - 1); par[v] = p, g[p].push_back(v), g[v].push_back(p); }
  return {g, par};
}
void check(bool ok, const char* what, int line) { if (!ok) { cout << what << " fails at line " << line << " of its test" << endl; exit(0); } }
#define CHECK(...) check(bool(__VA_ARGS__), what_, __LINE__ - from_)
${body.join('\n')}
int main() {
${blocks.map(([key], i) => `  s${i}::test(); cerr << "${key}" << endl;`).join('\n')}
  cout << "all good" << endl;
}
`
}

test('the C++ snippets agree with slow versions of themselves', { skip: !gcc, timeout: 180_000 }, async () => {
  const b = await build(gcc!.id, program())
  assert.ok(b.ok, b.ok ? '' : b.log.slice(0, 6000))
  const r = await b.program.run({ input: 'x 12 -7\n9000000000000000000', timeout: 60_000, memoryMb: 1024 })
  assert.equal(r.stdout.trim(), 'all good', r.stderr.slice(-600))
})

test('the same with every check on', { skip: !process.env.HEAPSTR_SLOW_TESTS || !(await canDebug()), timeout: 240_000 }, async () => {
  const r = await debugCpp(program(), 'x 12 -7\n9000000000000000000')
  assert.ok(!r.found, `${r.line}: ${r.title}\n${r.log.slice(0, 3000)}`)
})

test('the Python snippets work', { skip: !tools.some(t => t.id === 'python') }, async () => {
  const code = all.filter(s => s.lang === 'python' && s.key !== 'other/deep-recursion').map(s => s.code).join('\n') + `
import random
random.seed(5)
for _ in range(200):
    n = random.randint(1, 12)
    a = [random.randint(-9, 9) for _ in range(n)]
    f, s, d, c = Fenwick(n), SegTree(a, min, 99), DSU(n), list(range(n))
    for i, x in enumerate(a): f.add(i, x)
    for _ in range(20):
        l = random.randint(0, n - 1); r = random.randint(l + 1, n); i = random.randrange(n); x = random.randint(-9, 9)
        assert f.range(l, r) == sum(a[l:r]) and s.get(l, r) == min(a[l:r]) and s.get(l, l) == 99
        f.add(i, x - a[i]); s.set(i, x); a[i] = x
        assert d.join(l, i) == (c[l] != c[i])
        old, new = c[l], c[i]
        c = [new if v == old else v for v in c]
        assert d.size(i) == c.count(new) and all((d.find(u) == d.find(v)) == (c[u] == c[v]) for u in range(n) for v in range(n))
    g = [[] for _ in range(n)]; best = [[10**9] * n for _ in range(n)]
    for _ in range(n * 2):
        u, v, w = random.randrange(n), random.randrange(n), random.randint(0, 9)
        g[u].append((v, w)); best[u][v] = min(best[u][v], w)
    for k in range(n):
        best[k][k] = 0
    for k in range(n):
        for i in range(n):
            for j in range(n): best[i][j] = min(best[i][j], best[i][k] + best[k][j])
    assert [10**9 if x == float('inf') else x for x in dijkstra(g, 0)] == best[0]
    t = ''.join(random.choice('ab') for _ in range(12)); w = ''.join(random.choice('ab') for _ in range(random.randint(1, 4)))
    assert occurrences(t, w) == [i for i in range(12) if t[i:i + len(w)] == w]
low = sieve(500)
for x in range(1, 501):
    p = 1
    for q, e in factor(x, low).items():
        assert all(q % y for y in range(2, q)); p *= q ** e
    assert p == x
from math import comb
b = Binomials(40)
assert all(b.choose(n, k) == comb(n, k) % 998244353 for n in range(41) for k in range(41)) and b.choose(3, -1) == 0
print('all good')
`
  const b = await build('python', code)
  assert.ok(b.ok)
  const r = await b.program.run({ input: '', timeout: 30_000, memoryMb: 512 })
  assert.equal(r.stdout.trim(), 'all good', r.stderr)
})

const put = (s: Snippet, code: string) => { const p = placeSnippet(s, all, code); return p && code.slice(0, p.at) + p.text + code.slice(p.at) }
test('a snippet goes above main, with what it needs, and only once', () => {
  const sat = cpp.find(s => s.key === 'graphs/two-sat')!
  const one = put(sat, TEMPLATES.cpp)!
  assert.ok(one.indexOf('struct SCC') < one.indexOf('struct TwoSat') && one.indexOf('struct TwoSat') < one.indexOf('int main'))
  assert.ok(one.startsWith('#include') && one.indexOf('using namespace std') < one.indexOf('struct SCC'))
  assert.equal(put(sat, one), null)
  assert.equal(put(cpp.find(s => s.key === 'graphs/scc')!, one.replaceAll('    ', '\t')), null, 'spacing does not matter')
  const solve = put(cpp.find(s => s.key === 'data/dsu')!, 'using namespace std;\nvoid solve() {}\nint main() { solve(); }\n')!
  assert.ok(solve.indexOf('struct DSU') < solve.indexOf('void solve'))
  const py = put(all.find(s => s.lang === 'python' && s.key === 'data/dsu')!, 'import sys\ninput = sys.stdin.readline\n\nprint(1)\n')!
  assert.ok(py.indexOf('input =') < py.indexOf('class DSU') && py.indexOf('class DSU') < py.indexOf('print(1)'))
})

test('files of your own are read without any special format', () => {
  const bare = readSnippet('flows/push_relabel.h', 'cpp', 'struct PR {};\r\n', 'folder')
  assert.deepEqual([bare.title, bare.group, bare.about, bare.code], ['Push relabel', 'Flows', '', 'struct PR {};\n'])
  const note = readSnippet('a.cpp', 'cpp', '// int x = 3; was slower\nint y;\n', 'folder')
  assert.deepEqual([note.title, note.about, note.group], ['A', 'int x = 3; was slower', 'Mine'])
  // Two that need each other don't loop.
  const a = readSnippet('a.cpp', 'cpp', '// A\n// needs: b\nint a;', 'own'), b = readSnippet('b.cpp', 'cpp', '// B\n// needs: a\nint b;', 'own')
  assert.deepEqual(withNeeds(a, [a, b]), [b, a])
})

test('statements go at the cursor; functions, types and includes go above main', () => {
  const at = (code: string, lang: 'cpp' | 'python' = 'cpp') => atCursor(readSnippet(`x.${lang === 'cpp' ? 'cpp' : 'py'}`, lang, code, 'own'))
  assert.equal(at('ios_base::sync_with_stdio(false);\ncin.tie(nullptr);\n'), true)
  assert.equal(at('int t = 1;\ncin >> t;\nwhile (t--) {\n    solve();\n}\n'), true)
  assert.equal(at('if (a) {\n} else if (b) {\n}\n'), true, 'else if is not a function')
  assert.equal(at('long long power(long long a, long long b) {\n    return a;\n}\n'), false)
  assert.equal(at('struct DSU {};\n'), false)
  assert.equal(at('#define all(x) begin(x), end(x)\n'), false)
  assert.equal(at('using ll = long long;\n'), false)
  assert.equal(at('template <class T> T sq(T x) { return x * x; }\n'), false)
  assert.equal(at('for _ in range(int(input())):\n    solve()\n', 'python'), true)
  assert.equal(at('import sys\ninput = sys.stdin.readline\n', 'python'), false)
  // The file can say so itself, either way.
  assert.equal(at('// Fast IO\n// where: top\n\nios::sync_with_stdio(false);\n'), false)
  const said = readSnippet('s.cpp', 'cpp', '// S\n// where: cursor\n\nstruct S {};\n', 'own')
  assert.deepEqual([atCursor(said), said.about, said.title], [true, '', 'S'])
  // None of the ones that come with Heapstr is a statement.
  assert.deepEqual(all.filter(s => !isWhole(s) && atCursor(s)).map(s => s.key), [])
})

test('code put at the cursor lines up with the line it lands on', () => {
  assert.equal(forCursor('a;\n  b;\nc;\n', '    '), 'a;\n      b;\n    c;')
  assert.equal(forCursor('    x;\n    y;\n', '\t'), 'x;\n\ty;')
})
