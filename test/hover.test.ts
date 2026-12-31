import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readClangd, signature, tidyType } from '../shared/hover.ts'
import { checkCpp, hoverCpp, stopClangd, warmClangd } from '../server/clangd.ts'
import { cleanup } from '../server/toolchains.ts'

after(() => { stopClangd(); cleanup() })

test('types are written the way you would write them', () => {
  for (const [from, to] of [
    ['std::vector<int, std::allocator<int>>', 'vector<int>'],
    ['std::map<int, std::vector<P, std::allocator<P>>, std::less<int>, std::allocator<std::pair<const int, std::vector<P>>>>', 'map<int, vector<P>>'],
    ['std::priority_queue<int, std::vector<int, std::allocator<int>>, std::less<int>>', 'priority_queue<int>'],
    ['std::priority_queue<int, std::vector<int>, std::greater<int>>', 'priority_queue<int, vector<int>, greater<int>>'],
    ['std::basic_string<char, std::char_traits<char>, std::allocator<char>>', 'string'],
    ['__gnu_cxx::__normal_iterator<int *, std::vector<int>>', 'vector<int>::iterator'],
    ['__gnu_cxx::__normal_iterator<const int *, std::vector<int>>', 'vector<int>::const_iterator'],
    ['borrowed_iterator_t<std::vector<int, std::allocator<int>> &> (aka __gnu_cxx::__normal_iterator<int *, vector<int, std::allocator<int>>>)', 'vector<int>::iterator'],
    ['std::_Rb_tree_iterator<std::pair<const int, long>>', 'iterator to pair<const int, long>'],
    ['ll (aka long long)', 'll = long long'], ['size_type (aka unsigned long)', 'unsigned long'], ['std::array<int, 3UL>', 'array<int, 3>'], ['int &', 'int&'], ['function<int(int, int)>', 'function<int(int, int)>'],
  ]) assert.equal(tidyType(from!), to)
  for (const odd of ['', '<', 'vector<', 'a -> b<c>', '>>>']) tidyType(odd)
})
test('a card is read out of what clangd writes', () => {
  const field = readClangd('### field `c`\n\n---\nType: `char`\n\nOffset: 0 bytes\n\nSize: 1 byte (+7 bytes padding), alignment 1 byte\n\n---\n```cpp\n// In P\npublic: char c\n```')!
  assert.deepEqual([field.kind, field.type, field.size, field.align, field.offset, field.padding], ['field', 'char', '1 byte', '1 byte', '0 bytes', '7 bytes'])
  const f = readClangd('### function `add`\n\n---\n→ `ll (aka long long)`\n\nParameters:\n\n- `ll a (aka long long)`\n\nAdds two numbers.\n\n---\n```cpp\nll add(ll a)\n```')!
  assert.deepEqual([f.returns, f.doc, signature(f)], ['ll = long long', 'Adds two numbers.', 'll add(ll a)'])
  assert.equal(readClangd('nothing of the kind'), null)
})
const CODE = '#include <bits/stdc++.h>\nusing namespace std;\nstruct P { char c; long long x; int y; };\nint main() {\n  vector<int> v{1};\n  auto it = ranges::upper_bound(v, 1);\n  P p{};\n}\n'
test('clangd knows types, sizes and errors', async t => {
  if (!(await warmClangd(CODE)).found) return t.skip('no clangd here')
  const lines = CODE.split('\n'), at = (word: string) => { const l = lines.findIndex(x => x.includes(word)); return hoverCpp(CODE, l, lines[l]!.indexOf(word)) }
  assert.equal((await at('it ='))?.type, 'vector<int>::iterator')
  const p = await at('P {'), x = await at('x;')
  assert.deepEqual([p?.size, p?.align, x?.offset], ['24 bytes', '8 bytes', '8 bytes'])
  assert.deepEqual(await checkCpp(CODE), { problems: [] })
  const bad = (await checkCpp(CODE.replace('P p{};', 'P p{}; p.z = 1;'))).problems!
  assert.deepEqual([bad.length, bad[0]!.line], [1, 6]); assert.match(bad[0]!.message, /No member named 'z'/)
  // One missing header would make everything after it look wrong.
  assert.deepEqual(await checkCpp('#include <atcoder/all>\nint main() { x; }'), { problems: [] })
})
