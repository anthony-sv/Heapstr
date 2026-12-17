import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { settle, toFrames } from '../shared/lesson.ts'
import type { Trace, Val } from '../shared/lesson.ts'
import { traceCsharp } from '../server/record.ts'
import { build, cleanup, listToolchains } from '../server/toolchains.ts'

after(cleanup)
const dotnet = (await listToolchains()).find(t => t.lang === 'csharp')
const opt = { skip: dotnet ? false : 'no .NET SDK here', timeout: 240_000 }
const show = (v: Val | undefined): unknown => (!v ? undefined : v.t === 'scalar' ? v.v : v.t === 'big' ? `${v.n} items` : v.v)
const last = (t: Trace) => t.steps.at(-1)!.vars

test('a C# program is recorded line by line, with the calls in progress', opt, async () => {
  const code = `var n = int.Parse(Console.ReadLine()!);
var a = Console.ReadLine()!.Split().Select(int.Parse).ToArray();
long best = 0;
for (int i = 0; i < n; i++) {
    best = Math.Max(best, Twice(a[i]));
}
Console.WriteLine(best);
long Twice(int x) => 2L * x;
`
  const t = await traceCsharp(code, '3\n4 9 2\n')
  assert.equal(t.error, null)
  assert.equal(t.out.trim(), '18')
  assert.deepEqual(t.reads, [1, 2])
  assert.deepEqual(t.pointers, [['a', 'i', 0]])
  // The for line comes once before it starts and again at each check.
  assert.deepEqual(t.steps.map(s => s.line).slice(0, 7), [1, 2, 3, 4, 4, 5, 8])
  assert.deepEqual(t.steps[6]!.stack, ['Twice(4)'])
  assert.equal(show(t.steps[6]!.vars.x), '4')
  assert.equal(t.steps.at(-1)!.line, 0)
  assert.deepEqual([show(last(t).best), show(last(t).a), last(t).i], ['18', ['4', '9', '2'], undefined])
  // Reading the input is skipped when shown.
  assert.equal(toFrames(settle(t), 'changes')[0]!.line, 3)
})

test('C# containers are written as what they are', opt, async () => {
  const t = await traceCsharp(`var pq = new PriorityQueue<int, int>();
foreach (var x in new[] { 5, 3, 8, 1, 9, 2, 7 }) pq.Enqueue(x, x);
var far = new PriorityQueue<string, int>(Comparer<int>.Create((a, b) => b - a));
far.Enqueue("a", 1); far.Enqueue("b", 5);
var st = new Stack<int>(); st.Push(1); st.Push(2);
var q = new Queue<(int, int)>(); q.Enqueue((1, 2));
var hs = new HashSet<int> { 3, 1 };
var ss = new SortedSet<int>();
foreach (var x in new[] { 40, 12, 85, 27, 63, 5, 91, 34, 70, 18 }) ss.Add(x);
var d = new SortedDictionary<string, int> { ["b"] = 2, ["a"] = 1 };
long[] dp = new long[200001]; dp[0] = 1; dp[1] = 2;
var adj = new List<int>[3]; for (int i = 0; i < 3; i++) adj[i] = new List<int>();
adj[0].Add(1); adj[1].Add(2);
int[,] g = new int[2, 3]; g[1, 2] = 7;
char[][] grid = { "ab".ToCharArray(), "cd".ToCharArray() };
string s = "hey";
bool[] used = new bool[3]; used[2] = true;
double third = 1.0 / 3; long inf = long.MaxValue; int two = 2_000_000_000; int? none = null;
var p = new Pt(3, 4);
var e = new Edge { From = 1, To = 2 };
Console.WriteLine();
record Pt(int X, int Y);
class Edge { public int From, To; public int W = 5; }
`, '')
  assert.equal(t.error, null)
  const v = last(t)
  assert.deepEqual(v.pq, { t: 'heap', v: ['1', '2', '8', '3', '9', '5', '7'], ary: 4, min: true }, 'four children to a place, as .NET keeps it')
  assert.deepEqual(v.far, { t: 'heap', v: ['(b, 5)', '(a, 1)'], ary: 4 }, 'an order of its own is neither min nor max')
  assert.deepEqual([show(v.st), v.st?.t], [['1', '2'], 'queue'], 'a stack from the bottom up')
  assert.deepEqual(show(v.q), ['(1, 2)'])
  assert.deepEqual(v.hs, { t: 'set', v: ['3', '1'] })
  assert.deepEqual(show(v.d), [['a', '1'], ['b', '2']])
  assert.deepEqual(show(v.dp), ['1', '2'], 'a long array as far as it is used')
  assert.deepEqual(show(v.adj), [['1'], ['2'], []])
  assert.deepEqual(show(v.g), [['0', '0', '0'], ['0', '0', '7']])
  assert.deepEqual(show(v.grid), [['a', 'b'], ['c', 'd']])
  assert.deepEqual(v.s, { t: 'scalar', v: 'hey', chars: ['h', 'e', 'y'] })
  assert.deepEqual(show(v.used), ['0', '0', '1'])
  assert.deepEqual([show(v.third), show(v.inf), show(v.two), show(v.none)], ['0.33333333', '∞', '2e9', 'null'])
  assert.deepEqual([show(v['p.X']), show(v['p.Y']), show(v['e.From']), show(v['e.To']), show(v['e.W'])], ['3', '4', '1', '2', '5'])

  // The tree a SortedSet really keeps: in order, a red-black tree.
  const ss = v.ss as Extract<Val, { t: 'set' }>
  assert.equal(ss.sorted, true)
  const rb = ss.rb!
  const order: number[] = []
  const walk = (i: number): number => { if (i < 0) return 1; const l = walk(rb.l[i]!); order.push(i); const r = walk(rb.r[i]!); assert.equal(l, r, 'as many black on every path'); if (rb.red[i] === '1') for (const c of [rb.l[i]!, rb.r[i]!]) if (c >= 0) assert.equal(rb.red[c], '0', 'no red under red'); return l + (rb.red[i] === '1' ? 0 : 1) }
  walk(rb.root)
  assert.deepEqual(order, ss.v.map((_, i) => i))
  assert.equal(rb.red[rb.root], '0')
})

test('functions inside the program see what they read from outside them, and Main programs work too', opt, async () => {
  const top = await traceCsharp(`int n = 5;
var p = Enumerable.Range(0, n).ToArray();
int Find(int x) => p[x] == x ? x : p[x] = Find(p[x]);
void Unite(int a, int b) { a = Find(a); b = Find(b); if (a != b) p[a] = b; }
Unite(0, 1); Unite(1, 2);
`, '')
  assert.equal(top.error, null)
  const inFind = top.steps.find(s => s.stack.join() === 'Unite(1, 2),Find(1)')!
  assert.deepEqual([show(inFind.vars.x), show(inFind.vars.p)], ['1', ['1', '1', '2', '3', '4']])
  assert.equal(inFind.vars.n, undefined, "Find doesn't read n, so it isn't shown there")

  const main = await traceCsharp(`using System;
using System.Collections.Generic;
namespace Contest;
class Program {
    static int[] cnt = new int[4];
    int own = 3;
    static void Main() {
        var words = new List<string> { "a", "b", "a" };
        foreach (var w in words) cnt[w[0] - 'a']++;
        new Program().Go();
    }
    void Go() { own++; Console.WriteLine(own + cnt[0]); }
}
`, '')
  assert.equal(main.error, null)
  assert.equal(main.out.trim(), '6')
  assert.deepEqual(show(main.steps.find(s => s.line === 10)!.vars.cnt), ['2', '1', '0', '0'])
  const go = main.steps.find(s => s.stack.at(-1) === 'Go()')!
  assert.deepEqual([show(go.vars.own), show(go.vars.cnt)], ['3', ['2', '1', '0', '0']])
  assert.deepEqual(Object.keys(main.steps.at(-1)!.vars), ['cnt', 'words'], 'main holds its words at the end')
  // The foreach line comes once before it starts, and again at the end of each round, where the next word is taken.
  assert.deepEqual(main.steps.filter(s => s.line === 9).map(s => show(s.vars.w)), [undefined, 'a', 'a', 'b', 'b', 'a', 'a'])
})

test('C# that doesn\'t compile, crashes or never ends says so', opt, async () => {
  assert.deepEqual((await traceCsharp('int x = "a";\n', '')).error, { line: 1, text: "It doesn't compile: Cannot implicitly convert type 'string' to 'int'" })
  const crash = await traceCsharp('var a = new int[3];\nfor (int i = 0; i <= 3; i++)\n    a[i] = i;\n', '')
  assert.deepEqual(crash.error, { line: 3, text: 'IndexOutOfRangeException: Index was outside the bounds of the array.' })
  assert.deepEqual(show(crash.steps.at(-1)!.vars.a), ['0', '1', '2'])
  const endless = await traceCsharp('long x = 0;\nwhile (true) x++;\n', '')
  assert.equal(endless.cut, true)
  assert.equal(endless.steps.length, 3000)
  const empty = await traceCsharp('var n = int.Parse(Console.ReadLine() ?? "0");\nConsole.WriteLine(n);\n', '')
  assert.equal(empty.error?.text, 'The program reads input, but the input is empty.')
})

test('odd but valid C# prints exactly what it prints without a recorder', opt, async () => {
  const programs: [string, string][] = [
    [`using var w = new StreamWriter(Console.OpenStandardOutput());
var r = new StreamReader(Console.OpenStandardInput());
int t = int.Parse(r.ReadLine()!);
while (t-- > 0) { var x = r.ReadLine()!.Split().Select(long.Parse).ToArray(); w.WriteLine(x.Sum()); }
`, '2\n1 2\n3 4 5\n'],
    [`IEnumerable<int> Evens(int n) { for (int i = 0; i < n; i++) if (i % 2 == 0) yield return i; }
foreach (var e in Evens(7)) { if (e == 4) continue; Console.Write(e); }
Console.WriteLine(string.Join(",", Evens(5).Where(x => x > 0)));
`, ''],
    [`using System.Threading.Tasks;
class P { static async Task Main() { await Task.Delay(1); int s = 0; for (int i = 0; i < 3; i++) s += await Get(i); Console.WriteLine(s); }
  static async Task<int> Get(int i) { await Task.Yield(); return i * 2; } }
`, ''],
    [`Span<int> buf = stackalloc int[4];
for (int i = 0; i < buf.Length; i++) buf[i] = i * i;
ref int first = ref buf[0];
first = 9;
int[] arr = { 5, 6 };
ref int r = ref arr[1];
r++;
Console.WriteLine(buf[0] + buf[3] + arr[1]);
`, ''],
    [`int i = 0;
again:
i++;
if (i < 3) goto again;
object o = i;
var msg = o switch { int k when k > 2 => $"big {k}", int k => $"small {k}", _ => "?" };
if (o is int m && m == 3) Console.WriteLine(msg + " " + m);
switch (o) { case int z when z > 1: Console.WriteLine(z * 2); break; default: break; }
`, ''],
    [`int total = 0;
static int Sq(int x) => x * x;
void Add(int x) => total += x;
int Twice(int x) { return x * 2; }
Action<int> act = x => total -= x;
Func<int, int> f = x => { int y = x + total; return y; };
Add(Sq(3)); act(1); Add(Twice(2));
if (int.TryParse("12", out var v)) Add(v);
var (a, b) = (total, f(1));
Console.WriteLine($"{a} {b}");
`, ''],
    [`var c = new Counter();
c.Bump();
checked { c.N *= 2; }
do { c.N--; } while (c.N > 10);
for (;;) { if (c.N-- < 8) break; }
foreach (var (k, v) in new Dictionary<int, string> { [1] = "x" }) Console.Write(k + v);
Console.WriteLine(c.N);
struct Counter { public int N; public void Bump() { N++; Func<int> f = () => 7; N += f(); } }
`, ''],
    [`int Fib(int n) => n < 2 ? n : Fib(n - 1) + Fib(n - 2);
int Bad(int x) => x > 0 ? x : throw new ArgumentException("neg");
void Log(string s) => Console.WriteLine(s);
Log(Fib(10).ToString());
try { Bad(-1); } catch (ArgumentException e) { Log(e.Message); }
var list = new List<int> { 3, 1, 2 };
list.Sort((x, y) => y.CompareTo(x));
foreach (var x in list)
    foreach (var y in list) {
        if (y == x) break;
        if (y == 2) continue;
        Console.Write(x * 10 + y + " ");
    }
Console.WriteLine();
`, ''],
    [`using System.Text;
var sb = new StringBuilder();
unsafe { int k = 4; int* p = &k; *p = 5; sb.Append(k); }
var people = new[] { new { Name = "a", Age = 3 }, new { Name = "b", Age = 1 } };
foreach (var x in people.OrderBy(q => q.Age)) sb.Append(x.Name);
Console.WriteLine(sb);
`, ''],
  ]
  for (const [code, input] of programs) {
    const plain = await build(dotnet!.id, code)
    assert.ok(plain.ok, plain.ok ? '' : plain.log)
    const want = (await plain.program.run({ input, timeout: 20_000, memoryMb: 1024 })).stdout
    const t = await traceCsharp(code, input)
    assert.equal(t.error, null, `${code}\n${JSON.stringify(t.error)}`)
    assert.equal(t.out, want, code)
    assert.ok(t.steps.length > 1, code)
  }
})
