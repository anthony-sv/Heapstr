import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { instrument } from '../shared/instrument.ts'
import { expandMacros } from '../shared/macros.ts'
import { settle, toFrames } from '../shared/lesson.ts'
import type { Trace, Val } from '../shared/lesson.ts'
import { traceCpp } from '../server/record.ts'
import { build as rbBuild } from '../shared/rbtree.ts'
import { build, cleanup, listToolchains } from '../server/toolchains.ts'

after(cleanup)
const tools = (await listToolchains()).filter(t => t.lang === 'cpp')
const gcc = tools.find(t => t.id === 'wsl-gcc' || t.id === 'gcc')
const TOP = '#include <bits/stdc++.h>\nusing namespace std;\n'

test('macros are written out, and lines keep their numbers', () => {
  const out = (s: string) => { const r = expandMacros(s); assert.equal(r.split('\n').length, s.split('\n').length, s); return r.trim().replace(/[^\S\n]+/g, ' ') }
  assert.equal(out('#define rep(i, n) for (int i = 0; i < (n); i++)\nrep(k, x + 1) f(k);'), 'for (int k = 0; k < (x + 1); k++) f(k);')
  assert.equal(out('#define int long long\nint main'), 'long long main')
  assert.equal(out('#define a b\n#define b a\na b'), 'a b', 'a name is never replaced inside itself')
  assert.equal(out('#define S(x) #x\n#define J(a, b) a##b\nS(p + "q") J(v, 1)'), '"p + \\"q\\"" v1')
  assert.equal(out('#define dbg(...) f(__VA_ARGS__)\ndbg(1, (2, 3), g(4, 5))'), 'f(1, (2, 3), g(4, 5))')
  assert.equal(out('#define all(x) x.begin(), x.end()\n#define srt(x) sort(all(x))\nsrt(v);'), 'sort(v.begin(), v.end());')
  assert.equal(out('#define LOOP \\\n  while (true)\nLOOP x;'), 'while (true) x;')
  assert.equal(out('#define add(a, b) a + b\nint z = add(1,\n  2);\nint w;').replace(/\n/g, '|'), 'int z = 1 + 2|;|int w;')
  assert.equal(out('#define f(x) x\nf + "f(1)" + \'f\' // f(2)\n'), 'f + "f(1)" + \'f\'')
  assert.equal(out('#ifdef LOCAL\nbad\n#else\ngood\n#endif\n#ifndef X\n#define X 7\n#endif\nX'), 'good\n\n\n\n\n7')
  assert.equal(out('#if 0\nbad\n#elif 1\nx\n#endif\n#undef y\n1\'000\'000 0x1p-3'), "x\n\n\n1'000'000 0x1p-3")
  assert.match(out('#if __cplusplus > 1\na\n#else\nb\n#endif'), /#if __cplusplus > 1\na\n#else\nb\n#endif/, 'left to the compiler')
})

test('nothing that is added changes the number of a line', () => {
  const code = TOP + 'int a[5];\nint main() {\n  for (int i = 0,\n       j = 2;\n       i < 5; i++)\n    a[i] = j;\n  for (auto& x : a)\n    if (x) break;\n    else x = 1;\n}\n'
  const r = instrument(code)
  assert.equal(r.code.split('\n').length, code.split('\n').length)
  assert.deepEqual(r.pointers, [['a', 'i', 0]])
  assert.equal(instrument(code, new Set(code.split('\n').map((_, i) => i + 1))).code.includes('heapstr_'), false, 'and every line can be left alone')
})

const show = (v: Val | undefined): unknown => (!v ? undefined : v.t === 'scalar' ? v.v : v.t === 'big' ? `${v.n} items` : v.v)
const last = (t: Trace, k: string) => show(t.steps.findLast(s => s.vars[k])?.vars[k])
const rec = async (body: string, input = '') => traceCpp(TOP + body, input, gcc!.id)
const main = (body: string) => `int main() {\n${body}\n}`
const opt = { skip: !gcc, timeout: 120_000 }

test('every kind of container is written down', opt, async () => {
  const t = await rec(`
struct P { int x; double y; };
class Box { int secret = 3; vector<int> in{1, 2}; public: int get() { return secret; } };
struct Mint { int v; friend ostream& operator<<(ostream& o, Mint m) { return o << m.v; } };
const int BIG = 100000; int used[100000]; int never[100000]; int grid[500][500]; char word[50]; enum Color { RED, BLUE };
${main(`int n = 3;
bool yes = true; char c = 'q'; long long inf = LLONG_MAX; double h = 0.5; string s = "hey"; pair<int, string> p{1, "a"}; tuple<int, int, int> t3{1, 2, 3};
vector<bool> vb{true, false}; bitset<4> b(5); array<int, 2> ar{7, 8}; deque<int> dq{1, 2}; stack<int> st; st.push(4); queue<int> q; q.push(5); q.push(6);
priority_queue<int> pq; pq.push(1); pq.push(9); set<int> se{3, 1}; multiset<int> ms{2, 2}; unordered_map<string, int> um{{"k", 1}}; map<int, vector<int>> mv{{1, {2, 3}}};
vector<vector<int>> vv{{1}, {2, 3}}; vector<string> vs{"ab", "c"}; vector<pair<int, int>> vp{{1, 2}}; vector<P> ps{{1, 2.5}}; vector<Mint> mi{{5}}; Mint one{6};
P pt{4, 1.5}; Box box; optional<int> none; int* ptr = &n; auto it = se.begin(); Color col = BLUE; __int128 wide = 5; int small[2][2] = {{1, 2}, {3, 4}}; vector<long long> lots(70, 1);
used[2] = 8; grid[1][2] = 6; strcpy(word, "abc"); vector<set<int>> vset{{2, 1}}; list<int> li{1}; vector<int> empty; unique_ptr<int> up; function<int()> fn;
n = 3;`)}`)
  assert.equal(t.error, null, JSON.stringify(t.error))
  const want: Record<string, unknown> = {
    n: '3', yes: 'true', c: 'q', inf: '∞', h: '0.5', s: 'hey', p: '(1, a)', t3: '(1, 2, 3)', vb: ['1', '0'], b: '0101', ar: ['7', '8'], dq: ['1', '2'], st: ['4'], q: ['5', '6'],
    pq: ['9', '1'], se: ['1', '3'], ms: ['2', '2'], um: [['k', '1']], mv: [['1', '[2, 3]']], vv: [['1'], ['2', '3']], vs: ['ab', 'c'], vp: ['(1, 2)'], ps: ['(1, 2.5)'], mi: ['5'], one: '6',
    'pt.x': '4', 'pt.y': '1.5', 'box.secret': '3', 'box.in': ['1', '2'], none: 'none', col: '1', wide: '5', small: [['1', '2'], ['3', '4']], lots: undefined, word: 'abc', vset: [['1', '2']], li: ['1'], empty: [],
    used: ['0', '0', '8', '0'], grid: [['0', '0', '0', '0'], ['0', '0', '6', '0'], ['0', '0', '0', '0'], ['0', '0', '0', '0']],
    // Nothing to draw, or never used.
    // An iterator is written as where it points in its container.
    it: '0',
    never: undefined, BIG: undefined, ptr: undefined, up: undefined, fn: undefined,
  }
  for (const [k, v] of Object.entries(want)) assert.deepEqual(last(t, k), v, k)
})

const ODD = `
template <class T> T twice(T x) {
    T y = x;
    y += x;
    return y;
}
namespace deep { int f(int x) {
    int y = x * 2;
    return y;
} }
typedef long long ll;
struct Tree {
    vector<vector<int>> g; vector<int> size_;
    Tree(int n) : g(n), size_(n, 1) {}
    int dfs(int u, int p) {
        for (int v : g[u])
            if (v != p) size_[u] += dfs(v, u);
        return size_[u];
    }
    static int zero() {
        int z = 0;
        return z;
    }
};
int find_first(const vector<int>& v, int x) {
    for (int y : v) {
        for (int z : v)
            if (z == x && y == x) return z;
        switch (y) { case 1: break; case 2: { for (int q : v) { if (q) break; } break; } default: continue; }
        if (y > 5) break;
    }
    return -1;
}
int total = [] { int s = 0; for (int i = 0; i < 4; i++) s += i; return s; }();
void solve() {
    int n; scanf("%d", &n);
    vector<int> a(n);
    for (auto& x : a) scanf("%d", &x);
    sort(a.begin(), a.end(), [&](int x, int y) {
        int s = x;
        return s > y;
    });
    for (auto it = a.begin(); it != a.end(); ++it) printf("%d ", *it);
    puts("");
    int i = 0;
    do i++; while (i < 3);
again:
    if (i-- > 0) goto again;
    else if (int k = n; k > 2) printf("k%d\\n", k);
    else
        printf("small\\n");
    map<int, int> m{{1, 2}};
    if (auto f = m.find(1); f != m.end()) f->second++;
    for (auto& [k, v] : m) v += k;
    for (const auto& [k, v] : m) cout << k << v << endl;
    try { if (n == 3) throw runtime_error("no"); cout << "fine\\n"; } catch (exception& e) { cout << e.what() << "\\n"; }
    function<int(int)> fact = [&](int k) { if (k < 2) return 1; return k * fact(k - 1); };
    auto fib = [&](auto&& self, int k) -> ll {
        if (k < 2) return k;
        return self(self, k - 1) + self(self, k - 2);
    };
    cout << fact(4) << fib(fib, 6) << twice(string("ab")) << deep::f(4) << Tree::zero() << find_first(a, 2) << total << "\\n";
    for (int x = 0, y = 5; x < y; x++, y--) { if (x == 1) continue; cout << x << y; }
    for (;;) { if (++i > 4) break; }
    int w = 3; while (w --> 0) if (w == 1) break;
    cout << i << w << endl;
    Tree t(4); t.g[0] = {1, 2}; t.g[1] = {0, 3}; t.g[2] = {0}; t.g[3] = {1};
    cout << t.dfs(0, -1) << '\\n';
    if (n) for (int z : a) if (z > 100) return; else n++;
    else n--;
    cout << n << "\\n";
}
int main() { int t; scanf("%d", &t); while (t--) solve(); return cout << "end" << endl, 0; }
`
test('odd but valid programs print exactly what they print without a recorder', opt, async () => {
  const input = '3\n3\n5 1 2\n1\n7\n4\n2 2 1 9\n'
  const own = await build(gcc!.id, TOP + ODD)
  assert.ok(own.ok, own.ok ? '' : own.log)
  const r = await own.program.run({ input, timeout: 5000, memoryMb: 256 })
  const t = await traceCpp(TOP + ODD, input, gcc!.id)
  assert.deepEqual([t.error, t.cut], [null, false])
  assert.equal(t.out, r.stdout)
  // main only counts the tests, so the recording is about solve.
  assert.ok(t.steps.every(s => !s.stack.includes('solve()')) && t.steps.some(s => s.vars.a))
  assert.deepEqual(t.steps.filter(s => s.stack.at(-1)?.startsWith('dfs(3')).map(s => s.stack)[0], ['dfs(0, -1)', 'dfs(1, 0)', 'dfs(3, 1)'])
  assert.ok(!t.steps.some(s => s.vars.s && s.vars.x && s.vars.y && s.stack.length === 0 && s.line > 40 && s.line < 45), 'comparing stays one step')
})

test('main that computes with plain numbers keeps its own steps, while one that only reads stays out of the way', opt, async () => {
  const twice = 'struct Mint { unsigned v = 0; };\nMint twice(Mint a) {\n    Mint b{a.v * 2};\n    return b;\n}\n'
  const t = await rec(twice + main('Mint a{3};\nMint b = twice(a);\nMint c = twice(b);\ncout << c.v;'))
  assert.equal(t.out, '12')
  assert.ok(t.steps.some(s => s.stack.length === 0 && s.vars['c.v']), 'main is shown, with what it computed')
  const reads = await rec('int solve(int n) {\n    int s = 0;\n    for (int i = 1; i <= n; i++) s += i;\n    return s;\n}\n' + main('int t;\ncin >> t;\nwhile (t--) {\n    int n;\n    cin >> n;\n    cout << solve(n) << "\\n";\n}'), '2\n3\n4\n')
  assert.equal(reads.out, '6\n10\n')
  assert.ok(reads.steps.slice(0, -1).every(s => s.stack.length > 0), 'main only reads and hands out the work, so the recording is about solve')
})

test('skipping a one-line function keeps quiet what it calls', opt, async () => {
  const fns = 'long long power(long long a, long long e) {\n    long long r = 1;\n    for (; e; e /= 2, a = a * a % 998244353) if (e % 2) r = r * a % 998244353;\n    return r;\n}\nlong long inverse(long long a) { return power(a, 998244351); }\n'
  const t = await rec(fns + main('long long x = inverse(6);  // heapstr: skip inverse\ncout << x;'))
  assert.equal(t.out, '166374059')
  assert.ok(t.steps.every(s => !s.stack.some(f => f.startsWith('power'))), 'power runs inside the skipped inverse, so it is not stepped through')
})

for (const tc of tools) test(`a loop, step by step: ${tc.label}`, { timeout: 120_000 }, async () => {
  const t = await traceCpp(TOP + main('int n; cin >> n;\nvector<int> a(n);\nfor (int i = 0; i < n; i++)\n    cin >> a[i];\nint best = 0;\nfor (int i = 0; i < n; i++)\n    if (a[i] > best)\n        best = a[i];\ncout << best;'), '3\n4 2 6\n', tc.id)
  assert.equal(t.out, '6')
  const f = toFrames(settle(t), 'changes')
  assert.deepEqual(f.map(x => `${x.line} ${Object.keys(x.changed).map(k => `${k}=${show(x.after[k])}`)}`), ['8 best=0', '9 i=0', '11 best=4', '9 i=1', '9 i=2', '11 best=6', '12 '])
  assert.deepEqual(t.pointers, [['a', 'i', 0]])
})

test('crashes say where and why', opt, async () => {
  const error = async (body: string, input = '') => { const t = await rec(body, input); return `${t.error?.line} ${t.error?.text}` }
  assert.match(await error(main('vector<int> a(3);\nint i = 3;\na[i] = 1;')), /^6 .*past the end of a container/)
  assert.match(await error('int a[3];\n' + main('int i = 3;\na[i] = 1;')), /^6 Index 3 out of bounds/)
  assert.match(await error(main('int x = INT_MAX;\nx++;')), /^5 Signed integer overflow/)
  assert.match(await error(main('int x = 0;\ncout << 5 / x;')), /^5 .*[Dd]ivision by zero/)
  assert.match(await error(main('queue<int> q;\nint x = q.front();')), /^5 .*empty container/)
  assert.match(await error(main('int x = 1;\nthrow runtime_error("bad day");')), /^5 Uncaught exception: bad day/)
  assert.match(await error(main('int* p = nullptr;\n*p = 1;')), /^5 .*null pointer/)
  assert.match(await error(main('int x = 1;\nint y = z;')), /^5 It doesn't compile: .*z/)
  assert.match(await error(main('int n;\ncin >> n;')), /^5 .*input is empty/)
  assert.match(await error('int x;'), /no main/)
})

test('endless programs stop, and exit() still ends the recording', opt, async () => {
  const deep = await rec('int f(int x) {\n  int y = x;\n  return f(x + 1) + y;\n}\n' + main('cout << f(0);'))
  assert.ok(deep.cut && deep.steps.length === 3000)
  const loop = await rec(main('int x = 0;\nwhile (true)\n  x ^= 1;'))
  assert.ok(loop.cut)
  const out = await rec(main('int x = 5;\ncout << x;\nexit(0);'))
  assert.deepEqual([out.error, out.cut, out.out, last(out, 'x')], [null, false, '5', '5'])
  const tight = await rec(main('int x = 1;\nfor (;;) { x ^= 1; if (x > 5) break; }'))
  assert.ok(tight.cut || /endless/.test(tight.error?.text ?? ''), JSON.stringify(tight.error))
})

test('a main that only calls solve() is left out, and one that does the work is not', opt, async () => {
  const solve = await rec('int a[200005];\nvoid solve() {\n  int n; cin >> n;\n  for (int i = 0; i < n; i++)\n    a[i] = i * i + 1;\n  cout << a[n - 1];\n}\n' + main('int t; cin >> t;\nwhile (t--)\n  solve();'), '1\n4\n')
  assert.ok(solve.steps.every(s => !s.stack.length && !s.vars.t), 'no solve() and no t')
  assert.deepEqual([last(solve, 'a'), solve.out], [['1', '2', '5', '10'], '10'])
  const work = await rec('int a[200005];\nint twice(int x) {\n  int y = 2 * x;\n  return y;\n}\n' + main('for (int i = 0; i < 3; i++)\n  a[i] = twice(i);'))
  assert.ok(work.steps.some(s => s.stack[0] === 'twice(1)') && work.steps.some(s => !s.stack.length))
})

test('a graph kept in oversized arrays looks like a graph', opt, async () => {
  const t = await rec('vector<int> g[200005];\nbool seen[200005];\n' + main('int n, m;\ncin >> n >> m;\nwhile (m--) {\n  int u, v; cin >> u >> v;\n  g[u].push_back(v);\n  g[v].push_back(u);\n}\nseen[1] = true;'), '4 2\n1 2\n2 4\n')
  assert.deepEqual(last(t, 'g'), [[], ['2'], ['1', '4'], [], ['2']])
  assert.deepEqual(last(t, 'seen'), ['0', '1', '0', '0', '0'])
})

test('sets, iterators, heaps, union-find and masks are written as what they are', opt, async () => {
  const t = await rec(main(`
set<int> s{5, 1, 9}; multiset<int> ms{2, 2}; unordered_set<int> us{4};
auto it = s.lower_bound(6);
auto last = prev(s.end());
vector<int> a{1, 3, 3, 7};
int pos = lower_bound(a.begin(), a.end(), 3) - a.begin();
auto at = upper_bound(a.begin(), a.end(), 100);
priority_queue<int> big; big.push(1); big.push(9); big.push(4);
priority_queue<int, vector<int>, greater<int>> small; small.push(5); small.push(2);
s.erase(it);
int mask = 5;
for (auto j = s.begin(); j != s.end(); ++j) mask ^= *j;
int done = 1;`))
  assert.equal(t.error, null, JSON.stringify(t.error))
  const at = (k: string) => t.steps.findLast(s => s.vars[k])?.vars[k]
  // With GCC a sorted set also comes with the red-black tree it is kept in.
  assert.deepEqual(at('s'), { t: 'set', v: ['1', '5'], sorted: true, rb: { root: 1, l: [-1, 0], r: [-1, -1], red: '10' } })
  assert.deepEqual(at('ms'), { t: 'set', v: ['2', '2'], sorted: true, rb: { root: 0, l: [-1, -1], r: [1, -1], red: '01' } })
  assert.deepEqual(at('us'), { t: 'set', v: ['4'] })
  assert.deepEqual(at('big'), { t: 'heap', v: ['9', '1', '4'] })
  assert.deepEqual(at('small'), { t: 'heap', v: ['2', '5'], min: true })
  // Where iterators point, end() being the size; one to an erased value is left out.
  const before = t.steps.find(s => s.vars.it && s.vars.last)!
  assert.deepEqual(before.vars.it, { t: 'scalar', v: '2', iter: true })
  assert.deepEqual(before.vars.last, { t: 'scalar', v: '2', iter: true })
  assert.equal(t.steps.at(-2)!.vars.it, undefined)
  assert.deepEqual(at('at'), { t: 'scalar', v: '4', iter: true })
  // A place worked out with an iterator is a number, and still a pointer into its vector.
  assert.deepEqual(at('pos'), { t: 'scalar', v: '1' })
  for (const p of [['s', 'it'], ['s', 'last'], ['a', 'pos'], ['a', 'at'], ['s', 'j']]) assert.ok(t.pointers.some(q => q[0] === p[0] && q[1] === p[1]), p.join(' '))
  assert.equal(last(t, 'mask'), String(5 ^ 1 ^ 5))
})

test("a std::set's red-black tree is read from GCC, and the board's copy of GCC's algorithm builds the same one", opt, async () => {
  let seed = 7
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n }
  const less = (a: string, b: string) => +a < +b
  for (const multi of [false, true]) {
    for (let round = 0; round < 3; round++) {
      const ops: string[] = []
      for (let i = 0; i < 70; i++) {
        const v = String(rand(multi ? 12 : 40))
        ops.push(rand(10) < 7 ? `+${v}` : multi && rand(2) ? `-${v}` : `*${v}`)
      }
      const cpp = ops.map(o => o[0] === '+' ? `s.insert(${o.slice(1)});` : o[0] === '*' ? `s.erase(${o.slice(1)});` : `{ auto f = s.find(${o.slice(1)}); if (f != s.end()) s.erase(f); }`).join(' ')
      const t = await rec(main(`${multi ? 'multiset' : 'set'}<int> s;\n${cpp}\nint done = 1;`))
      assert.equal(t.error, null, JSON.stringify(t.error))
      const got = t.steps.findLast(s => s.vars.done)!.vars.s as Extract<Val, { t: 'set' }>
      const want = rbBuild(ops, less, multi)
      assert.deepEqual(got.v, want.values, `${multi} ${round} values`)
      assert.deepEqual(got.rb, want.shape, `${multi} ${round} shape`)
    }
  }
})
