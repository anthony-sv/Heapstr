import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { NAME } from '../shared/extract.ts'
import { checkCpp, extractCpp, namesCpp, renameCpp, stopClangd, warmClangd } from '../server/clangd.ts'
import { cleanup } from '../server/toolchains.ts'

after(() => { stopClangd(); cleanup() })
const HEAD = '#include <bits/stdc++.h>\nusing namespace std;\nstruct P { int x; long long sum(int k) { return x + k; } };\nint n;\n'
/** «» marks a place or a selection. */
const marked = (body: string) => { const s = HEAD + body, from = s.indexOf('«'); return { code: s.replace(/[«»]/g, ''), from, to: s.indexOf('»') < 0 ? from : s.indexOf('»') - 1 } }
const found = (await warmClangd(HEAD)).found
if (found) await checkCpp(HEAD)
const how = { tab: 4, braces: 'same' } as const
const apply = (code: string, r: Awaited<ReturnType<typeof extractCpp>>) => { if ('error' in r) return r.error; let out = code; for (const e of [...r.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.text + out.slice(e.to); return out.slice(HEAD.length).replaceAll(NAME, 'Q') }

test('what can be called on a string, on what a call or an index gives, and on your own struct', { skip: !found }, async () => {
  const names = async (body: string) => { const m = marked(body); return (await namesCpp(m.code, m.from))! }
  const s = await names('int main() { string s; s.« }')
  for (const w of ['size', 'substr', 'find', 'push_back', 'back', 'begin', 'starts_with']) assert.ok(s.some(x => x.name === w), w)
  assert.ok(!s.some(x => /^_|operator|basic_string/.test(x.name)), s.map(x => x.name).join())
  assert.deepEqual([s.find(x => x.name === 'size')!.args, s.find(x => x.name === 'push_back')!.args !== ''], ['', true])
  const p = await names('int main() { map<int, vector<P>> m; m[2][0].« }')
  assert.deepEqual(p.filter(x => x.kind !== 'class').map(x => x.name).sort(), ['sum', 'x']); assert.equal(p.find(x => x.name === 'sum')!.type, 'long long')
  assert.ok((await names('int main() { auto f = [] { return pair{1, string()}; }; f().« }')).some(x => x.name === 'second'))
  const arrow = (await names('int main() { P* p = nullptr; p.« }')).find(x => x.name === 'x')!; assert.equal(arrow.put, '->')
  assert.ok((await names('int main() { int counter = 0; coun« }')).some(x => x.name === 'counter' && x.type === 'int'))
})
test('clangd renames one variable, and says when a name is taken', { skip: !found }, async () => {
  const m = marked('void f() { int n = 2; auto g = [&] { return n; }; cout << «n + g(); }\nint main() { cin >> n; }')
  const r = await renameCpp(m.code, m.from, 'len'); assert.ok(r && 'places' in r); assert.equal(r.places.length, 3)
  const bad = await renameCpp(m.code, m.from, 'g'); assert.match(bad && 'error' in bad ? bad.error : '', /already a g on line 5/)
  const lib = marked('int main() { vector<int> v; «sort(v.begin(), v.end()); }'); assert.equal(await renameCpp(lib.code, lib.from, 'x'), null)
})
test('lines become a function', { skip: !found }, async () => {
  const f = marked('int main() {\n    string s;\n    int total = 0;\n    «for (char c : s) {\n        if (c > 97) total += c; // counted\n    }»\n    cout << total;\n}\n')
  assert.equal(apply(f.code, await extractCpp(f.code, f.from, f.to, how)), 'void Q(string& s, int& total) {\n    for (char c : s) {\n        if (c > 97) total += c; // counted\n    }\n}\n\nint main() {\n    string s;\n    int total = 0;\n    Q(s, total);\n    cout << total;\n}\n')
  const no = marked('int main() {\n    «int a = 1;»\n    cout << a;\n}\n'); assert.match(apply(no.code, await extractCpp(no.code, no.from, no.to, how)), /whole statements/)
  const one = marked('int main() {\n    vector<int> v;\n    «sort(v.begin(), v.end())»;\n}\n')
  assert.equal(apply(one.code, await extractCpp(one.code, one.from, one.to, how)), 'void Q(vector<int>& v) {\n    sort(v.begin(), v.end());\n}\n\nint main() {\n    vector<int> v;\n    Q(v);\n}\n')
  const inside = marked('struct A {\n    int x;\n    void g() {\n        «x++;\n        x--;»\n    }\n};\n')
  assert.equal(apply(inside.code, await extractCpp(inside.code, inside.from, inside.to, how)), 'struct A {\n    int x;\n    void Q() {\n        x++;\n        x--;\n    }\n    void g() {\n        Q();\n    }\n};\n')
  const part = marked('int main() {\n    vector<int> v;\n    sort(v.begin(), «v.end());\n    v.clear();»\n}\n'); assert.match(apply(part.code, await extractCpp(part.code, part.from, part.to, how)), /whole statements/)
})
