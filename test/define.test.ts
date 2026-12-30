import test from 'node:test'
import assert from 'node:assert/strict'
import { definitionAt } from '../shared/define.ts'
import type { Lang } from '../shared/types.ts'

/** «name» marks where the cursor is, and ‹name› where it should go. Neither is part of the code. */
function goes(lang: Lang, marked: string, why = '') {
  let code = '', from = -1, to = -1
  for (const c of marked) { if (c === '«') from = code.length; else if (c === '‹') to = code.length; else if (c !== '»' && c !== '›') code += c }
  const d = definitionAt(code, lang, from + 1), line = (at: number) => code.slice(0, at).split('\n').length
  assert.equal(d?.target ? `line ${line(d.target.from)}, ${d.target.from}` : 'not here', to < 0 ? 'not here' : `line ${line(to)}, ${to}`, why || marked)
}

test('C++: functions, by scope, arguments and body', () => {
  goes('cpp', 'void ‹solve›() {\n  int n;\n}\nint main() { «solve»(); }')
  goes('cpp', 'int f(int a);\nint main() { «f»(1); }\nint ‹f›(int a) { return a; }', 'the body, not the announcement')
  goes('cpp', 'int «f»(int a);\nint ‹f›(int a) { return a; }')
  goes('cpp', 'int f(int a) { return a; }\nint ‹f›(int a, int b) { return a; }\nint x = «f»(g(1, 2), 2);', 'by how many arguments')
  goes('cpp', 'template <class T> bool ‹chmin›(T& a, const T& b) { return b < a ? a = b, true : false; }\nint main() { int x; «chmin»(x, 3); }')
  goes('cpp', 'int main() {\n  auto ‹dfs› = [&](auto&& self, int u) -> void { self(self, u); };\n  «dfs»(dfs, 0);\n}')
  goes('cpp', 'int main() {\n  function<void(int)> ‹dfs› = [&](int u) { «dfs»(u); };\n}')
  goes('cpp', 'void f(int k = 3);\nint ‹g›(int a, int b = 2) { return a; }\nint main() { «g»(1); }')
  goes('cpp', 'int main() { vector<int> a; «sort»(a.begin(), a.end()); }')
})

test('C++: variables, types and macros', () => {
  goes('cpp', 'int n;\nint main() {\n  int ‹n› = 2;\n  cout << «n»;\n}', 'the nearest one')
  goes('cpp', 'int ‹n›;\nint main() {\n  { int n = 2; }\n  cout << «n»;\n}', 'not one that is gone')
  goes('cpp', 'int main() {\n  for (int i = 0; i < 3; i++) {}\n  for (int ‹i› = 0; «i» < 3; i++) {}\n}')
  goes('cpp', 'int f(vector<int>& ‹a›, int k) { return «a»[k]; }')
  goes('cpp', 'int main() { int a = 1, *‹b› = &a, c[3]; *«b» = 2; }')
  goes('cpp', 'int main() { int n; vector<long long> ‹a›(n); cin >> «a»[0]; }')
  goes('cpp', 'int main() { map<int, pair<int, int>> m; for (auto& [k, ‹v›] : m) cout << «v».first; }')
  goes('cpp', 'int main() { sort(a, b, [&](int ‹x›, int y) { return «x» < y; }); }')
  goes('cpp', 'using ‹ll› = long long;\n«ll» x;')
  goes('cpp', 'typedef vector<int> ‹vi›;\n«vi» x;')
  goes('cpp', 'const int ‹MOD› = 7;\nint main() { return 5 % «MOD»; }')
  goes('cpp', '#define ‹rep›(i, a, b) for (int i = a; i < b; i++)\nint main() { «rep»(i, 0, 3) cout << i; }')
  goes('cpp', '#define ‹all›(x) x.begin(), x.end()\nint main() { sort(«all»(v)); }')
  goes('cpp', 'template <class ‹T›> T twice(«T» x) { return x + x; }')
  goes('cpp', 'enum Color { RED, ‹BLUE› };\nint x = «BLUE»;')
  assert.equal(definitionAt('int solve; // solve', 'cpp', 14), null, 'a comment has no names')
  assert.equal(definitionAt('int n;', 'cpp', 4)?.here, true)
})

test('C++: members go by the type that is written', () => {
  const two = 'struct Fen {\n  int n;\n  void add(int i) {}\n};\nstruct Seg {\n  int n;\n  void ‹add›(int i) {}\n};\n'
  goes('cpp', two + 'int main() { Seg s; s.«add»(1); }')
  goes('cpp', two + 'int main() { vector<Seg> s(3); s[0].«add»(1); }')
  goes('cpp', two + 'void f(Seg& s) { s.«add»(1); }')
  goes('cpp', two + 'int main() { auto s = Seg(); s.«add»(1); }')
  goes('cpp', two + 'void f(Seg* s) { s->«add»(1); }')
  goes('cpp', 'struct Node { int size; };\nint main() { vector<Node> v; cout << v.«size»(); }', "the vector's own")
  goes('cpp', 'int size;\nint main() { vector<int> v; v.«size»(); }', 'a member is never a plain variable')
  goes('cpp', 'struct T {\n  int ‹k› = 0;\n  int get() { return «k»; }\n};')
  goes('cpp', 'struct T {\n  int ‹k› = 0;\n  int get() { return this->«k»; }\n};')
  goes('cpp', 'struct T { void go(int x); };\nvoid T::‹go›(int x) {}\nint main() { T t; t.«go»(1); }', 'the body outside the struct')
  goes('cpp', 'struct ‹Seg› { Seg(int n) {} };\nint main() { «Seg» s(4); }')
  goes('cpp', 'struct Seg { Seg(int n) {} };\nint main() { Seg ‹s›(4); «s».x; }')
  goes('cpp', 'struct Node { int l = 0, ‹r› = 0; bool on = false; };\nstruct Tree { vector<Node> t{Node{}}; int f(int o) { return t[t[o].l].«r»; } };')
  goes('cpp', 'struct Node { int c[2] = {0, 0}, ‹p› = -1; };\nvector<Node> t;\nint f(int x) { int p = t[x].«p»; return p; }')
  goes('cpp', 'namespace geo { double ‹cross›(int a) { return a; } }\nint main() { geo::«cross»(1); }')
  goes('cpp', 'int max(int a) { return a; }\nint main() { std::«max»(1); }')
})

test('Python: functions, variables and classes', () => {
  goes('python', 'def main():\n    «solve»()\n\ndef ‹solve›():\n    pass\n')
  goes('python', '‹n› = 3\ndef f():\n    n = 2\nprint(«n»)\n')
  goes('python', 'def f(‹a›, b=2):\n    return «a»\n')
  goes('python', 'def f():\n    ‹x› = 1\n    x = 2\n    return «x»\n')
  goes('python', 'for i, ‹v› in enumerate(a):\n    print(«v»)\n')
  goes('python', 'print([«x» for ‹x› in a])\n')
  goes('python', '‹n›, m = map(int, input().split())\nprint(«n»)\n')
  goes('python', 'class A:\n    def ‹go›(self): pass\nclass B:\n    def go(self): pass\na = A()\na.«go»()\n')
  goes('python', 'class A:\n    def __init__(self):\n        self.‹n› = 1\n    def f(self):\n        return self.«n»\n')
  goes('python', 'from math import ‹gcd›\nprint(«gcd»(1, 2))\n')
  goes('python', 'print(«len»(a))\n')
})

test('Java: methods, fields and variables', () => {
  goes('java', 'class Main {\n  static int ‹f›(int a) { return a; }\n  public static void main(String[] args) { «f»(1); }\n}')
  goes('java', 'class Main {\n  static int f(int a) { return a; }\n  static int ‹f›(int a, int b) { return a; }\n  void m() { f(1); «f»(1, 2); }\n}')
  goes('java', 'class Main { int n; void m() { int ‹n› = 1; n = «n» + 1; } }')
  goes('java', 'class Main { void m(int[] a) { for (int ‹x› : a) System.out.println(«x»); } }')
  goes('java', 'class P { int ‹x›; }\nclass Main { int x; void m() { P p = new P(); p.«x» = 1; } }')
})

test('C#: methods, fields and variables', () => {
  goes('csharp', 'int n = 1;\n«Solve»(n);\nvoid ‹Solve›(int k) {\n  Console.WriteLine(k);\n}\n')
  goes('csharp', 'int F(int a) => a;\nint ‹F›(int a, int b) => a + b;\nvar x = «F»(1, 2);')
  goes('csharp', 'var ‹d› = new Dictionary<int, List<int>>();\n«d»[1] = null;')
  goes('csharp', 'int a = F(1, 2), ‹b› = 3;\nConsole.WriteLine(«b»);')
  goes('csharp', 'foreach (var ‹x› in a) {\n  Console.WriteLine(«x»);\n}')
  goes('csharp', 'void F(int[] ‹a›, int k) {\n  a[k] = «a»[0];\n}')
  goes('csharp', 'var q = a.Where(‹x› => «x» > 1);')
  goes('csharp', 'class Seg {\n  int[] ‹t›;\n  public void Add(int i) { «t»[i]++; }\n}')
  goes('csharp', 'class Fen { public void Add(int i) { } }\nclass Seg { public void ‹Add›(int i) { } }\nvar s = new Seg();\ns.«Add»(1);')
  goes('csharp', 'record ‹Edge›(int To, int W);\nvar e = new «Edge»(1, 2);')
  goes('csharp', 'var (a, ‹b›) = (1, 2);\nConsole.WriteLine(«b»);')
  goes('csharp', 'Console.«WriteLine»(1);')
})
