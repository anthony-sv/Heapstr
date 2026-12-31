import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { entryOf, fillIn, formsOf, headersFor, knownAt, searchStl, STL, STL_GROUPS, varsIn } from '../shared/stl.ts'
import type { Std } from '../shared/stl.ts'
import { exec } from '../server/exec.ts'
import { cleanup, cppHome } from '../server/toolchains.ts'

after(cleanup)
const home = await cppHome()
const compile = async (std: Std, source: string) => {
  const flags = `-std=gnu++${std} -O0 -w -fdiagnostics-color=never`
  // Its own folder in WSL's /tmp, removed right after.
  return home!.wsl ? exec('wsl.exe', ['-e', 'bash', '-c', `d=$(mktemp -d) && cd $d && cat > m.cpp && ${home!.gpp} ${flags} m.cpp -o m && ./m; r=$?; rm -rf $d; exit $r`], { input: source, timeout: 100_000 })
    : exec(home!.gpp, [...flags.split(' '), '-x', 'c++', '-fsyntax-only', '-'], { input: source, timeout: 100_000 })
}
const TOP = `#include <bits/stdc++.h>
#include <ext/pb_ds/assoc_container.hpp>
#include <ext/pb_ds/tree_policy.hpp>
using namespace std;
`
const SHOW = `
void show(bool b) { cout << (b ? "true" : "false"); }
void show(const string& s) { cout << s; }
void show(const char* s) { cout << s; }
template<class T> requires is_arithmetic_v<T> void show(T x) { cout << x; }
template<class T> concept Pairy = requires { tuple_size<T>::value; } && !ranges::range<T>;
template<Pairy T> void show(const T& t);
template<class T> requires (ranges::range<T> && !is_convertible_v<T, string>) void show(T&& r) { cout << "["; bool first = true; for (auto&& e : r) { if (!first) cout << ", "; first = false; show(e); } cout << "]"; }
template<Pairy T> void show(const T& t) { cout << "("; apply([](auto&&... e) { bool first = true; ((cout << (first ? "" : ", "), first = false, show(e)), ...); }, t); cout << ")"; }
`

test('every example really gives what the sheet says', { skip: !home?.wsl && process.platform === 'win32' ? 'no GCC in WSL' : false }, async () => {
  const body = STL.map((e, i) => {
    const lines = e.ex.split('\n'), last = lines.pop()!
    return `void t${i}() {\nauto& real = std::cout;\n#line 1 "${e.name}"\n${lines.join('\n')}\nshow(${last}); real << '\\n';\n}`
  })
  const r = await compile('23', `${TOP}${SHOW}${body.join('\n')}\nint main() { ${STL.map((_, i) => `t${i}();`).join(' ')} }`)
  assert.equal(r.exit, 0, r.stderr.slice(0, 3000))
  if (r.stdout) assert.deepEqual(r.stdout.trimEnd().split('\n').map((l, i) => `${STL[i]!.name}: ${l}`), STL.map(e => `${e.name}: ${e.out}`))
})

/** What a form becomes once inserted, with every place filled in as suggested. */
const inserted = (f: { code: string; res?: string }, alone: boolean, code = 'using namespace std;') => fillIn(f, code, code.length, alone).replace(/\$\{([^}]*)\}/g, '$1')
for (const std of ['17', '20', '23'] as const) test(`every form compiles as C++${std}, as part of a line and on its own`, { skip: !home?.wsl && process.platform === 'win32' ? 'no GCC in WSL' : false }, async () => {
  const body: string[] = []
  STL.forEach(e => {
    const own = e.kind === 'set' || e.kind === 'multiset' ? '' : ''
    formsOf(e, std).forEach((f, i) => {
      const setup = /On a /.test(f.label) ? (/string/.test(f.label) ? '' : f.code.startsWith('m.') ? 'map<int, int> m;' : 'set<int> s;') : ''
      const text = inserted(f, true)
      body.push(`#line 1 "${e.name} ${i}"\n{ ${setup}\n${text}${/^if /.test(text) ? ';' : ''}\n}`)
      if (f.res) body.push(`#line 1 "${e.name} ${i} inline"\n{ ${setup}\n(void)(${inserted(f, false)});\n}`)
    })
    // Members on a container made the way the sheet says.
    for (const m of (e.members ?? []).filter(m => Number(m[3] ?? 17) <= Number(std))) body.push(`#line 1 "${e.name} ${m[0]}"\n{ ${own}${inserted({ code: e.c! }, true)} ${e.kind === 'list' ? 'list<int> w;' : ''}\n${inserted({ code: m[0] }, true)}\n}`)
    for (const [code] of e.more ?? []) body.push(`#line 1 "${e.name} more"\n{ ${/^auto/.test(code) ? inserted({ code: e.c! }, true) : ''}\n${inserted({ code }, true).replace('(3, x)', '(3, 1)')}\n}`)
  })
  const r = await compile(std, `${TOP}int n = 3; long long x = 2, a = 1, b = 2, k = 1, i = 1, l = 0, r = 5; string str = "ab"; mt19937 rng(1); vector<int> v{1, 2, 3}, w{1, 2}, out(5);
template<int> void all() {\n${body.join('\n')}\n}\nint main(int c, char**) { if (c > 9) all<0>(); }`)
  assert.equal(r.exit, 0, r.stderr.slice(0, 3500))
})

test('the sheet is complete and in order', () => {
  assert.equal(new Set(STL.map(e => e.name)).size, STL.length)
  for (const e of STL) {
    assert.ok(STL_GROUPS.includes(e.group), e.name)
    assert.ok(e.about.length > 10 && (e.r || e.c) && e.ex && e.out, e.name)
    assert.ok(formsOf(e, '23').length, e.name)
  }
})
test('searching finds what someone means', () => {
  const first = (q: string) => searchStl(q)[0]?.name
  for (const [q, name] of [['upper_bound', 'upper_bound'], ['upper bound', 'upper_bound'], ['first greater than x', 'upper_bound'], ['remove duplicates', 'unique'], ['min heap', 'priority_queue'], ['kth smallest', 'nth_element'], ['prefix sum', 'partial_sum'], ['ordered set', 'tree'], ['sum', 'accumulate'], ['std::sort', 'sort'], ['set', 'set'], ['binary search the answer', 'partition_point'], ['random', 'mt19937_64'], ['power of two', 'countr_zero']] as const) assert.ok(searchStl(q).slice(0, 3).some(e => e.name === name), `${q}: ${searchStl(q).slice(0, 4).map(e => e.name)}`)
  assert.equal(first('upper_bound'), 'upper_bound'); assert.equal(first('min heap'), 'priority_queue'); assert.equal(first('remove duplicates'), 'unique')
  assert.deepEqual(searchStl('qwertyuiop'), [])
  assert.equal(searchStl('').length, STL.length)
})
test('variables are found with their kind, nearest first', () => {
  const code = 'using vi = vector<int>;\nvector<pair<int, int>> e(n), f{{1, 2}, {3, 4}};\nstring name; // vector<int> no;\nvi z;\nvoid go(const set<int>& seen, int k) {\n  map<int, vector<int>> m;\n  priority_queue<int, vector<int>, greater<int>> pq;\n  auto s = "vector<int> neither;";\n'
  assert.deepEqual(varsIn(code), { priority_queue: ['pq'], map: ['m'], set: ['seen'], vector: ['z', 'e', 'f'], string: ['name'] })
  assert.deepEqual(varsIn('vector<int> f(int n);\nvector<vector<int>> g;').vector, ['g', 'f'])
  for (const odd of ['vector<', 'vector<int', 'vector<int>', 'set<int> a(', 'map', '<vector']) varsIn(odd)
})
test('what is inserted fits the code', () => {
  const upper = entryOf('upper_bound')!, at = (code: string, std: Std = '23', alone = false) => fillIn(formsOf(upper, std, varsIn(code))[0]!, code, code.length, alone)
  const using = '#include <bits/stdc++.h>\nusing namespace std;\n'
  assert.equal(at(`${using}`), 'ranges::upper_bound(${v}, ${x})')
  assert.equal(at(`${using}vector<int> a, dp;`), 'ranges::upper_bound(${dp}, ${x})')
  assert.equal(at(`${using}vector<int> a; auto `, '17'), 'upper_bound(${a}.begin(), ${a}.end(), ${x})')
  assert.equal(at(`${using}#define all(x) x.begin(), x.end()\nvector<int> a;`, '17'), 'upper_bound(all(${a}), ${x})')
  assert.equal(at(`${using}set<int> seen;`), '${seen}.upper_bound(${x})')
  assert.equal(at(`vector<int> a;`), 'std::ranges::upper_bound(${a}, ${x})')
  assert.equal(at(`${using}vector<int> a; auto it = 1;`, '23', true), 'auto ${it2} = ranges::upper_bound(${a}, ${x});')
  assert.equal(fillIn(formsOf(entryOf('binary_search')!, '20')[0]!, using, using.length, true), 'if (ranges::binary_search(${v}, ${x})) ${}')
  // A declaration doesn't take a name that is there.
  assert.equal(fillIn({ code: 'vector<int> v(n)' }, `${using}vector<int> a;`, 60, true), 'vector<int> ${v}(${n});')
})
test('headers are added only when they are missing', () => {
  assert.deepEqual(headersFor(entryOf('gcd')!, '#include <bits/stdc++.h>'), [])
  assert.deepEqual(headersFor(entryOf('gcd')!, '#include <vector>'), ['numeric'])
  assert.deepEqual(headersFor(entryOf('tree')!, '#include <bits/stdc++.h>\n#include <ext/pb_ds/assoc_container.hpp>'), ['ext/pb_ds/tree_policy.hpp'])
})
test('a word in the code is known by what it is called on', () => {
  const at = (code: string) => { const i = code.indexOf('|'); const k = knownAt(code.replace('|', ''), i); return k && [k.entry.name, k.member?.[0]] }
  assert.deepEqual(at('sort(v.be|gin()'), null)
  assert.deepEqual(at('so|rt(v)'), ['sort', undefined])
  assert.deepEqual(at('std::ranges::upper_bo|und(v, 1)'), ['upper_bound', undefined])
  assert.deepEqual(at('v | views::rev|erse'.replace(' | ', ' ; ')), ['views::reverse', undefined])
  assert.deepEqual(at('multiset<int> s;\ns.era|se(x);'), ['multiset', 's.erase(s.find(x))'])
  assert.deepEqual(at('set<int> s;\ns.lower_bo|und(x);'), ['set', 's.lower_bound(x)'])
  assert.deepEqual(at('int count = 0;\ncou|nt++;'), null)
  assert.deepEqual(at('// so|rt it'), null)
  assert.deepEqual(at('string t = "so|rt";'), null)
})
