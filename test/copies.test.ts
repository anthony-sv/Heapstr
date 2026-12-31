import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copiesIn } from '../shared/copies.ts'

const TOP = '#include <bits/stdc++.h>\nusing namespace std;\nusing vi = vector<int>;\nstruct Edge { int to, flow; };\nstruct Seg { vector<int> t; };\n'
const main = (body: string) => `${TOP}int main() {\n  string str; vector<int> a, b; stack<int> l, U; vector<vector<int>> g; vector<Edge> es; map<string, vector<int>> m; int n = 0, i = 0;\n  vector<bool> skip; vector<string> words; queue<vector<int>> q; priority_queue<vector<int>> pq; int cnt[10]; vector<int> adj[10]; Seg seg; vector<int*> ptr;\n  ${body}\n}\n`
const found = (code: string) => copiesIn(code).map(c => `${c.kind} ${code.slice(c.from, c.to)}`)
const fixed = (code: string) => { let out = code; for (const e of copiesIn(code).flatMap(c => c.fix?.edits ?? []).sort((x, y) => y.from - x.from)) out = out.slice(0, e.from) + e.text + out.slice(e.to); return out }
const says = (body: string, ...want: string[]) => assert.deepEqual(found(main(body)), want, body)

test('changes to a copy that nobody reads', () => {
  const user = (t: string) => `for (int i = 0; i < str.size(); i++) {
    bool B_or_b = str[i] == 'B' || str[i] == 'b';
    if (B_or_b) {
      ${t} st = str[i] == 'b' ? l : U;
      skip[i] = true;
      if (!st.empty()) {
        skip[st.top()] = true;
        st.pop();
      }
    } else {
      ${t} st = isupper(str[i]) ? U : l;
      st.push(i);
    }
  }`
  for (const t of ['auto', 'stack<int>']) { says(user(t), `lost ${t} st`, `lost ${t} st`); assert.equal(fixed(main(user(t))), main(user(`${t}&`))) }
  says(user('auto&'))
  says('auto st = n ? l : U; st.pop(); if (!st.empty()) n = st.top();', 'lost auto st')
  says('for (auto x : a) x *= 2;', 'lost auto x'); says('for (int x : a) cin >> x;', 'lost int x'); says('for (auto x : g) sort(x.begin(), x.end());', 'lost auto x')
  says('for (auto [k, v] : m) v.push_back(1);', 'lost auto [k, v]'); says('for (auto e : es) { e.flow -= 1; }', 'lost auto e')
  says('auto e = es[i]; e.flow -= n;', 'lost auto e'); says('Edge e = es[i]; n += e.to; e.flow--;', 'lost Edge e'); says('auto c = cnt[i]; c++;', 'lost auto c')
  says('auto v = g[i]; for (int j = 0; j < n; j++) v.push_back(j);', 'lost auto v'); says('vector<int> v(g[i]); v.push_back(1);', 'lost vector<int> v')
  assert.deepEqual(found(`${TOP}void add(vector<int> v, int x) { v.push_back(x); }`), ['lost vector<int> v'])
})
test('copies nobody needs', () => {
  says('for (auto v : g) n += v.size();', 'slow auto v'); says('for (string w : words) cout << w;', 'slow string w'); says('for (auto [k, v] : m) cout << k;', 'slow auto [k, v]')
  says('auto v = g[i]; for (int x : v) n += x;', 'slow auto v'); says('vi v = g[i]; n = v[0];', 'slow vi v'); says('auto t = pq.top(); n = t[0];', 'slow auto t')
  const f = (head: string, body: string) => found(`${TOP}${head} { ${body} }`)
  assert.deepEqual(f('int f(string s)', 'return s.size();'), ['slow string s']); assert.deepEqual(f('bool cmp(string a, string b)', 'return a.size() < b.size();'), ['slow string a', 'slow string b'])
  assert.deepEqual(f('void dfs(int u, vector<vector<int>> g, vector<int>& seen)', 'seen[u] = 1; for (int v : g[u]) if (!seen[v]) dfs(v, g, seen);'), ['slow vector<vector<int>> g'])
  assert.deepEqual(f('int f(Seg s)', 'return s.t[0];'), ['slow Seg s']); says('auto f = [&](vector<int> v) { return v[0]; }; n = f(a);', 'slow vector<int> v')
  assert.equal(fixed(`${TOP}int f(string s, map<int, int> c) { return s.size() + c[0]; }`), `${TOP}int f(const string& s, map<int, int>& c) { return s.size() + c[0]; }`)
  assert.equal(fixed(main('for (const string w : words) cout << w;')), main('for (const string& w : words) cout << w;')); assert.equal(fixed(main('for (auto [k, v] : m) cout << k;')), main('for (const auto& [k, v] : m) cout << k;'))
})
test('copies that are wanted', () => {
  for (const body of [
    'auto s = a; sort(s.begin(), s.end()); cout << s[0];', 'vector<int> old = a; a[0] = 5; cout << old[0];', 'auto cur = q.front(); q.pop(); cout << cur[0];', 'auto v = g[i]; g[i].clear(); for (int x : v) cout << x;',
    'auto t = l; while (!t.empty()) { cout << t.top(); t.pop(); }', 'auto nx = a; for (int j = 0; j < n; j++) nx[j] += a[j]; a = nx;', 'for (int x : a) { while (x) { n += x & 1; x >>= 1; } }', 'for (auto x : a) n += x;', 'for (auto [t, f] : es) n += t;',
    'auto x = pq.top(); pq.pop(); n = x[0];', 'int x = a[0]; x++; cout << x;', 'auto p = ptr[i]; *p = 3;', 'auto b2 = skip[i]; b2 = true;', 'for (auto x : skip) x = true;', 'auto e = es[i]; n += e.to;', 'string s = "abc"; cout << s;', 'auto v = a; auto& r = v; v.push_back(1); cout << r[0];',
    'auto v = a; auto f = [&] { return v.size(); }; v.push_back(1); cout << f();', 'auto row = adj; row[0].push_back(1);', 'auto s = str.substr(1); cout << s;', 'vector<int> v(n); cout << v[0];', 'auto it = m.begin(); ++it;', 'auto v = a; // heapstr: copy\n  cout << v[0];',
    'auto best = n ? a : b; cout << best[0]; a.clear();', 'static vector<int> v = a; v.push_back(1);', 'int cur = cnt[i]; cnt[i]--; cout << cur;', 'for (auto c : str) { if (c == 97) c = 98; cout << c; }',
  ]) says(body)
  for (const f of ['string up(string s) { for (char& c : s) c = toupper(c); return s; }', 'int f(vector<int> v) { sort(v.begin(), v.end()); return v[0]; }', 'void put(vector<int> v) { g = move(v); }', 'void f(vector<int>& v) { v.push_back(1); }', 'int f(const string& s) { return s.size(); }', 'int f(Edge e) { return e.to; }', 'void f(vector<int> v);', 'void ch(vector<int>& x) { x[0] = 1; } int f(vector<int> v, vector<int>& w) { ch(w), ch(v); return v[0]; }', 'template <class T> int f(T v) { return v.size(); }', 'int f(int x) { x++; return 1; }', 'struct S { vector<int> a; S(vector<int> v) : a(move(v)) {} };'])
    assert.deepEqual(found(`${TOP}vector<int> g;\n${f}\n`), [], f)
})
