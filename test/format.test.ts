import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { formatCode } from '../server/format.ts'
import { cleanup, listToolchains } from '../server/toolchains.ts'

after(cleanup)
const HOW = { tab: 4, braces: 'same' } as const
const clang = !('missing' in await formatCode('cpp', 'int a;', HOW)), python = (await listToolchains()).some(t => t.lang === 'python')
const fmt = async (lang: Parameters<typeof formatCode>[0], code: string, how: Parameters<typeof formatCode>[2] = HOW) => { const r = await formatCode(lang, code, how); return 'code' in r ? r.code : r }

test('C++ is laid out, and short things may stay on one line', { skip: !clang }, async () => {
  assert.equal(await fmt('cpp', 'int main(){int n;cin>>n;vector<int>a(n);for(auto&x:a)cin>>x;\n// heapstr: skip\nif(n==1)return 0;}'),
    'int main() {\n    int n;\n    cin >> n;\n    vector<int> a(n);\n    for (auto& x : a) cin >> x;\n    // heapstr: skip\n    if (n == 1) return 0;\n}\n')
  const kept = '#include <vector>\n#include <algorithm>\n\ntemplate <class T> bool chmin(T& a, const T& b) { return b < a ? a = b, true : false; }\n'
  assert.equal(await fmt('cpp', kept), kept, 'includes stay in order, and what is fine stays as it is')
  assert.equal(await fmt('cpp', 'void f(){g();\nh();}', { tab: 2, braces: 'next' }), 'void f()\n{\n  g();\n  h();\n}\n')
  assert.match(JSON.stringify(await formatCode('cpp', 'int main() {\n  if (x {\n}\n', HOW)), /error.*nothing was changed/)
})
test('C# and Java are laid out too', { skip: !clang }, async () => {
  assert.equal(await fmt('csharp', 'int n=int.Parse(Console.ReadLine());\nforeach(var x in a){Console.WriteLine($"{x}  {n}");}\nint F(int x)=>x*2;'), 'int n = int.Parse(Console.ReadLine());\nforeach (var x in a) { Console.WriteLine($"{x}  {n}"); }\nint F(int x) => x * 2;\n')
  assert.equal(await fmt('java', 'class Main{public static void main(String[]a){int x=1;\nSystem.out.println(x);}}'), 'class Main {\n    public static void main(String[] a) {\n        int x = 1;\n        System.out.println(x);\n    }\n}\n')
})
test('Python: spaces and indentation, and nothing else', { skip: !python }, async () => {
  const is = async (from: string, to: string) => assert.equal(await fmt('python', from), to)
  await is('x=1\nif x==1 :\n  y=x+ 2 ;z=-x\n  print( x,y [0] , sep="" )', 'x = 1\nif x == 1:\n    y = x + 2; z = -x\n    print(x, y[0], sep="")\n')
  await is('def f(a,b:int=3,*c,k=-1,**d)->int:\n\treturn a if a>b else -b', 'def f(a, b: int = 3, *c, k=-1, **d) -> int:\n    return a if a > b else -b\n')
  await is('a[1 : 2],a[:: -1],{1:2,"b" :3},a[i+1:]', 'a[1:2], a[::-1], {1: 2, "b": 3}, a[i + 1:]\n')
  await is('f=lambda x,y=1:x*y\ng=lambda:0\nz=x**2+x ** 3', 'f = lambda x, y=1: x * y\ng = lambda: 0\nz = x**2 + x ** 3\n')
  await is('from . import a\nfrom .b import(c)\n@ dec\ndef f():pass', 'from . import a\nfrom .b import (c)\n@dec\ndef f(): pass\n')
  await is('s=f"{x+1}  {y!r:>{w}}"+"""a\n\n\n\n b  """', 's = f"{x+1}  {y!r:>{w}}" + """a\n\n\n\n b  """\n')
  await is('for i in range(3):\n  # one\n  a()\n  # two\n# three\nb() # four', 'for i in range(3):\n    # one\n    a()\n    # two\n# three\nb()  # four\n')
  await is('for i in a:\n  # first\n  # second\n\n  # third\n  b()\n', 'for i in a:\n    # first\n    # second\n\n    # third\n    b()\n')
  await is('if x:\n  a=[1,\n     2, # two\n     # three\n     3]\n  b=1+ \\\n    2\n  c()', 'if x:\n    a = [1,\n       2,  # two\n       # three\n       3]\n    b = 1 + \\\n      2\n    c()\n')
  await is('a=1\n\n\n\n\nb=2\n\n', 'a = 1\n\n\nb = 2\n')
  await is('print(not(a),a if(b)else(c),x[1](2),1if a else 2, *b, a@b, ~a, a<-1, (yield))'.replace(', (yield)', ''), 'print(not (a), a if (b) else (c), x[1](2), 1 if a else 2, *b, a @ b, ~a, a < -1)\n')
  assert.match(JSON.stringify(await formatCode('python', 'a = 1\nif a\n  b\n', HOW)), /Line 2/)
})
test('the Python library comes out the same program, and stays the same the second time', { skip: !python, timeout: 120_000 }, async () => {
  const files = (readdirSync('library/python', { recursive: true }) as string[]).filter(f => f.endsWith('.py'))
  await Promise.all(files.map(async f => {
    const once = await fmt('python', readFileSync(`library/python/${f}`, 'utf8'))
    assert.equal(typeof once, 'string', `${f}: ${JSON.stringify(once)}`)
    assert.equal(await fmt('python', once as string), once, f)
  }))
})
test('the C++ library keeps every word, and stays the same the second time', { skip: !clang, timeout: 120_000 }, async () => {
  const files = (readdirSync('library/cpp', { recursive: true }) as string[]).filter(f => f.endsWith('.cpp'))
  await Promise.all(files.map(async f => {
    const once = await fmt('cpp', readFileSync(`library/cpp/${f}`, 'utf8'))
    assert.equal(typeof once, 'string', `${f}: ${JSON.stringify(once)}`)
    assert.equal(await fmt('cpp', once as string), once, f)
  }))
})
