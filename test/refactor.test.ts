import test from 'node:test'
import assert from 'node:assert/strict'
import { badName, clash, notesOf, placesOf, putName, taken } from '../shared/define.ts'
import { extractVariable, guessName, named, notLines } from '../shared/extract.ts'
import { longestFirst } from '../shared/pattern.ts'
import type { Lang } from '../shared/types.ts'

/** «name» is where the cursor is. The new name is always Q. */
function renamed(lang: Lang, marked: string): string {
  const at = marked.indexOf('«'), code = marked.replace(/[«»]/g, ''), p = placesOf(code, lang, at + 1)!
  return putName(code, [...p.places, ...notesOf(code, lang, p)].sort((a, b) => a.from - b.from), 'Q')
}
const is = (lang: Lang, marked: string, want: string) => assert.equal(renamed(lang, marked), want)

test('renaming changes one variable and leaves others with its name', () => {
  is('cpp', 'int n;\nvoid f() { int n = 2; cout << «n»; }\nint main() { cin >> n; }', 'int n;\nvoid f() { int Q = 2; cout << Q; }\nint main() { cin >> n; }')
  is('cpp', 'int n;\nvoid f() { int n = 2; cout << n; }\nint main() { cin >> «n»; }', 'int Q;\nvoid f() { int n = 2; cout << n; }\nint main() { cin >> Q; }')
  is('cpp', 'int f(int a);\nint main() { «f»(1); /* f */ cout << "f"; }\nint f(int a) { return a; }', 'int Q(int a);\nint main() { Q(1); /* f */ cout << "f"; }\nint Q(int a) { return a; }')
  is('java', 'class A { void f() { int i = 1; g(i); } void h() { int «i» = 2; g(i + i); } }', 'class A { void f() { int i = 1; g(i); } void h() { int Q = 2; g(Q + Q); } }')
  is('csharp', 'class A { void F() { int n = 1; Console.WriteLine($"{n} is n, {n:F2}"); } void G() { int «n» = 2; Console.WriteLine($"n {n} {{n}} {n + 1:F2}"); } }', 'class A { void F() { int n = 1; Console.WriteLine($"{n} is n, {n:F2}"); } void G() { int Q = 2; Console.WriteLine($"n {Q} {{n}} {Q + 1:F2}"); } }')
})
test('Python: assigned again, global, f-strings and arguments by name', () => {
  is('python', 'n = 1\nn = n + 1\ndef f():\n    n = 5\n    return n\nprint(f"n is {«n»:>{n}}")', 'Q = 1\nQ = Q + 1\ndef f():\n    n = 5\n    return n\nprint(f"n is {Q:>{Q}}")')
  is('python', 't = 0\ndef f():\n    global t\n    t += 1\n    t = 2\nprint(«t»)', 'Q = 0\ndef f():\n    global Q\n    Q += 1\n    Q = 2\nprint(Q)')
  is('python', 'def f(k, n=1):\n    return k + n\nn = 3\nf(1, n=«n»)', 'def f(k, n=1):\n    return k + n\nQ = 3\nf(1, n=Q)')
  is('python', 'def f(k, «n»=1):\n    return k + n\nn = 3\nf(1, n=n)', 'def f(k, Q=1):\n    return k + Q\nn = 3\nf(1, Q=n)')
  is('python', 'class A:\n    def __init__(self):\n        self.x = 1\n    def g(self):\n        self.«x» = 2\n        x = 3\n', 'class A:\n    def __init__(self):\n        self.Q = 1\n    def g(self):\n        self.Q = 2\n        x = 3\n')
})
test('the comments for step-through go along, when the name means one thing', () => {
  is('cpp', '// heapstr: p union-find\nint main() { vector<int> «p»; p.clear(); } // p', '// heapstr: Q union-find\nint main() { vector<int> Q; Q.clear(); } // p')
  is('cpp', '// heapstr: p union-find\nint p;\nint main() { int «p» = 1; }', '// heapstr: p union-find\nint p;\nint main() { int Q = 1; }')
})
test('a name that would mix two things up is refused', () => {
  const code = 'int total;\nint main() { int n = 1; total += n; }', p = placesOf(code, 'cpp', code.indexOf('n = '))!
  assert.match(clash(code, 'cpp', p, 'total')!, /already a total/); assert.equal(clash(code, 'cpp', p, 'len'), null)
  assert.deepEqual([badName('2a', 'cpp') !== null, badName('int', 'cpp') !== null, badName('int', 'python'), badName('len', 'cpp')], [true, true, null, null])
  assert.deepEqual([taken(code, 'cpp', code.indexOf('n = '), 'total'), taken(code, 'cpp', 3, 'n')], [true, false])
  assert.equal(placesOf('int main() { sort(a, b); }', 'cpp', 14)!.places.length, 0); assert.equal(placesOf('// hello', 'cpp', 4), null)
})
const pull = (lang: Lang, marked: string) => {
  const from = marked.indexOf('«'), to = marked.indexOf('»') - 1, code = marked.replace(/[«»]/g, ''), r = extractVariable(code, lang, from, to)
  if ('error' in r) return r.error
  let out = code
  for (const e of named(r.edits, 'Q').sort((a, b) => b.from - a.from || b.to - a.to)) out = out.slice(0, e.from) + e.text + out.slice(e.to)
  return out
}
test('an expression becomes a variable on the line above', () => {
  assert.equal(pull('python', 'def f(a):\n    if a:\n        x = « a[1] * 2 » + 3\n'), 'def f(a):\n    if a:\n        Q = a[1] * 2\n        x =  Q  + 3\n')
  assert.equal(pull('python', 'if a: print(«a + 1»)'), 'if a: Q = a + 1; print(Q)')
  assert.equal(pull('java', 'class A { void f() {\n    g(«a.b + 1», 2);\n} }'), 'class A { void f() {\n    var Q = a.b + 1;\n    g(Q, 2);\n} }')
  assert.equal(pull('csharp', 'class A { void F() {\n    foreach (var x in y) {\n        Console.WriteLine($"{x}", «x.Length + 1»);\n    }\n} }'), 'class A { void F() {\n    foreach (var x in y) {\n        var Q = x.Length + 1;\n        Console.WriteLine($"{x}", Q);\n    }\n} }')
})
test('C++: in conditions, lambdas and declarations too', () => {
  const inMain = (s: string) => pull('cpp', `int main() {\n    ${s}\n}`).replace(/^int main\(\) \{\n {4}|\n\}$/g, '')
  for (const [from, to] of [
    ['x = («s[i] - \'0\'») * 2;', "auto Q = s[i] - '0';\n    x = (Q) * 2;"], ['if («n * 2 > x») x++;', 'auto Q = n * 2 > x;\n    if (Q) x++;'], ['auto f = [&](int k) { return «k * 2» + 1; };', 'auto f = [&](int k) { auto Q = k * 2; return Q + 1; };'],
    ['int y = «n * 2», z = 1;', 'auto Q = n * 2;\n    int y = Q, z = 1;'], ['vector<int> a(«n + 1»);', 'auto Q = n + 1;\n    vector<int> a(Q);'], ['cout << «s.substr(1, 2)» << 1;', 'auto Q = s.substr(1, 2);\n    cout << Q << 1;'], ['for (auto& e : «g[u]») x++;', 'auto Q = g[u];\n    for (auto& e : Q) x++;'],
    ['map<int, vector<int>> m; m[«n + 1»].push_back(3);', 'map<int, vector<int>> m; auto Q = n + 1; m[Q].push_back(3);'], ['x = max(«n * 2», x);', 'auto Q = n * 2;\n    x = max(Q, x);'],
  ]) assert.equal(inMain(from!), to)
  for (const [s, why] of [['int a = 1, b = «a + 1»;', /uses a/], ['for (int i = 0; i < «n * 2»; i++) {}', /each time/], ['while («x < n») x++;', /each time/], ['if (x) y = «n * 2»;', /\{ \}/], ['cin >> «a[i]»;', /changes/], ['«a[i]»++;', /changes/], ['x = «n»;', /already/], ['«a.size»();', /brackets/], ['«x = 3»;', /whole/]] as const) assert.match(inMain(s), why, s)
})
test('and stays where it is when moving it would change what it does', () => {
  assert.match(pull('python', 'while «a < b»:\n    pass'), /each time/); assert.match(pull('python', 'y = [«i * 2» for i in a]'), /each time/)
  assert.match(pull('python', 'if a:\n    pass\nelif «b + 1»:\n    pass'), /elif/); assert.match(pull('python', '«x» = 3'), /assigns/)
  assert.match(pull('java', 'class A { void f() { for (int i = 0; i < «n * 2»; i++) {} } }'), /each time/); assert.match(pull('java', 'class A { void f() { if (a) g(«n * 2»); } }'), /\{ \}/)
  assert.match(pull('python', 'x = a «+ b»'), /whole/); assert.match(pull('python', 'x = a« »'), /first/)
})
test('a first name to type over', () => {
  assert.equal(guessName('a.size()', () => true), 'size'); assert.equal(guessName('a + 1', n => n !== 'value'), 'value2')
})
test('one word or another finds the longer one', () => {
  for (const [p, want] of [['Print|Println', 'Println|Print'], ['a|b', 'a|b'], ['(in|int|x) \\w+', '(int|in|x) \\w+'], ['in\\|int', 'in\\|int'], ['(?:a|ab)c', '(?:ab|a)c'], ['a.|ab', 'a.|ab'], ['x\\(|x\\(\\)', 'x\\(\\)|x\\(']]) assert.equal(longestFirst(p!), want)
  assert.deepEqual('Print Println'.match(new RegExp(longestFirst('Print|Println'), 'g')), ['Print', 'Println'])
})
/** Every copy that is replaced, and how many stay. */
const pullAll = (lang: Lang, marked: string) => {
  const from = marked.indexOf('«'), to = marked.indexOf('»') - 1, code = marked.replace(/[«»]/g, ''), r = extractVariable(code, lang, from, to)
  if ('error' in r) return r.error
  let out = code
  for (const e of named((r.all ?? r).edits, 'Q').sort((a, b) => b.from - a.from || b.to - a.to)) out = out.slice(0, e.from) + e.text + out.slice(e.to)
  return `${out}${r.left ? ` // ${r.left} stay` : ''}`
}
const inMain = (s: string) => pullAll('cpp', `int main() {\n${s}\n}`).replace(/^int main\(\) \{\n|\n\}(?=$| \/\/ \d)/g, '')
test('every copy with the same value goes along', () => {
  assert.equal(inMain('x = «a[i] + 1»;\ny = a[i]+1;\nif (z) w = 2 * (a[i] + 1);'), 'auto Q = a[i] + 1;\nx = Q;\ny = Q;\nif (z) w = 2 * (Q);')
  assert.equal(inMain('x = a[i] * 2;\ny = «a[i] * 2»;'), 'auto Q = a[i] * 2;\nx = Q;\ny = Q;', 'one further up as well')
  assert.equal(inMain('if (a[i] > best) best = «a[i]»;'), 'auto Q = a[i];\nif (Q > best) best = Q;')
  assert.equal(inMain('for (auto [v, w] : g[u]) {\n  if (d[v] > «d[u] + w») {\n    d[v] = d[u] + w;\n    q.push({d[u] + w, v});\n  }\n}'), 'for (auto [v, w] : g[u]) {\n  auto Q = d[u] + w;\n  if (d[v] > Q) {\n    d[v] = Q;\n    q.push({d[u] + w, v});\n  }\n} // 1 stay')
  assert.equal(pullAll('python', 'x = «len(a) - 1»\nfor i in range(3):\n    y = len(a) - 1\n'), 'Q = len(a) - 1\nx = Q\nfor i in range(3):\n    y = Q\n')
  assert.equal(pullAll('java', 'class A { void f() {\n    g(«a.b + 1»);\n    g(a.b + 1);\n} }'), 'class A { void f() {\n    var Q = a.b + 1;\n    g(Q);\n    g(Q);\n} }')
})
test('a copy that may have another value stays', () => {
  for (const between of ['n++;', 'n = 3;', 'cin >> n;', 'a.push_back(1);', 'sort(a.begin(), a.end());', 'a[0] += 2;', 'swap(n, m);', 'for (int i = 0; i < 3; i++) --n;', 'int& r = n; r++;', 'for (auto& e : a) e = 0;', 'auto& e = a[1]; e--;']) assert.equal(inMain(`x = «a[n] * 2»;\n${between}\ny = a[n] * 2;`), `auto Q = a[n] * 2;\nx = Q;\n${between}\ny = a[n] * 2; // 1 stay`, between)
  for (const between of ['m = n;', 'cout << a.size() << n;', 'if (n == 3) m++;', 'b[n] = 1;', 'm = max(n, 2);', 'int& r = n; m = r;', 'for (auto& e : a) m += e;', 'auto& r = a[n] > 2 ? b : c; r[0] = 1;']) assert.equal(inMain(`x = «a[n] * 2»;\n${between}\ny = a[n] * 2;`), `auto Q = a[n] * 2;\nx = Q;\n${between}\ny = Q;`, between)
  assert.equal(inMain('int x = «n * 2»;\nwhile (n * 2 > x) n--;'), 'auto Q = n * 2;\nint x = Q;\nwhile (n * 2 > x) n--; // 1 stay')
  assert.equal(inMain('{ int n = 1; y = n * 2; }\nx = «n * 2»;'), '{ int n = 1; y = n * 2; }\nauto Q = n * 2;\nx = Q;', 'another n')
  assert.equal(inMain('if (i < n) x = a[i] + 1;\ny = «a[i] + 1»;'), 'if (i < n) x = a[i] + 1;\nauto Q = a[i] + 1;\ny = Q; // 1 stay', 'only worked out when i < n')
  assert.equal(inMain('x = «rand() % 5»;\ny = rand() % 5;'), 'auto Q = rand() % 5;\nx = Q;\ny = rand() % 5; // 1 stay')
  const call = (f: string) => pullAll('cpp', `int n;\n${f}\nint main() {\nx = «n * 2»;\ngo();\ny = n * 2;\n}`)
  assert.match(call('void go() { n++; }'), /y = n \* 2/); assert.match(call('void go() { cout << n; }'), /y = Q/)
  assert.match(pullAll('python', 'def f(n):\n    x = «n * 2»\n    n, m = m, n\n    y = n * 2\n'), /y = n \* 2/)
})
test('a size stays the same when only what is inside changes', () => {
  const size = (between: string) => inMain(`x = «s.size()»;\n${between}\ny = s.size();`)
  for (const b of ["s[0] = 'x';", 'sort(s.begin(), s.end());', 'reverse(s.begin(), s.end());', 'for (auto& c : s) c++;', 'swap(s[0], s[1]);', 'cin >> s[0];', 'auto& c = s[0]; c = 1;', "auto& st = s[i] == 'b' ? l : U; st.pop();"]) assert.match(size(b), /y = Q;$/, b)
  for (const b of ["s += 'x';", 's.push_back(1);', 's.pop_back();', 'cin >> s;', 'swap(s, t);', 'getline(cin, s);', 's = t;', 'auto& r = s; r.clear();', 's.erase(0, 1);']) assert.match(size(b), /1 stay$/, b)
  assert.match(pullAll('python', 'x = «len(a)»\na[0], a[1] = a[1], a[0]\na.sort()\ny = len(a)\n'), /y = Q/)
  // From a real solution: st is another name for l or U, never for str.
  const loop = "for (auto& str : lines) {\n  stack<int> U, l;\n  vector<bool> skip(A);\n  for (int i = 0; i < B; i++) {\n    auto& st = str[i] == 'b' ? l : U;\n    skip[i] = true;\n    if (!st.empty()) st.pop();\n  }\n  for (int i = 0; i < str.size(); i++) if (!skip[i]) cout << str[i];\n}"
  const want = loop.replace('  vector<bool>', '  auto Q = str.size();\n  vector<bool>').replace(/[AB](?=[);])|str\.size\(\)(?=; i)/g, 'Q')
  assert.equal(inMain(loop.replace('(A)', '(«str.size()»)').replace('< B', '< str.size()')), want); assert.equal(inMain(loop.replace('(A)', '(str.size())').replace('< B', '< «str.size()»')), want, 'from the loop as well')
})
test('only whole statements can become a function', () => {
  const can = (marked: string) => { const from = marked.indexOf('«'), to = marked.indexOf('»') - 1; return notLines(marked.replace(/[«»]/g, ''), from, to) === null }
  for (const s of ['int main() {\n  «for (int i = 0; i < s.size(); i++) {\n    x++;\n  }»\n}', 'int main() {\n«  x++;\n  y++;\n»}', 'int main() { «f(x)»; }', 'int main() { if (a) { «x = 1;» } }', 'int main() { «vector<int> a(n);\n// all of them\nfor (auto& x : a) cin >> x;» }']) assert.ok(can(s), s)
  for (const s of ['int main() { x = «a + b»; }', 'int main() { «for (int i = 0; i < n; i++)» x++; }', 'int main() { x«++; y++;» }', 'int main() { « » }', '«int main() { }»', 'int main() { auto f = [&] { «x++;» }; }', 'template <class T> void f(T a) { «a++;» }', '«int» n;']) assert.ok(!can(s), s)
})
test('the list of a range-based loop is the variable from above', () => {
  const code = 'int main() {\n  vector<int> a;\n  for (auto x : a) x;\n  for (const auto& [p, q] : a) p;\n  for (std::pair<int, int> y : a) y;\n  a[0];\n}'
  assert.equal(placesOf(code, 'cpp', code.indexOf('a;'))!.places.length, 5); assert.equal(placesOf(code, 'cpp', code.indexOf('y :'))!.places.length, 2)
})
