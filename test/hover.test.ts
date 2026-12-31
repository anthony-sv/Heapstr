import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readClangd, signature, tidyType } from '../shared/hover.ts'
import { readDoc } from '../shared/doc.ts'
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
  assert.deepEqual([f.returns, f.doc?.text, signature(f)], ['ll = long long', ['Adds two numbers.'], 'll add(ll a)'])
  assert.equal(readClangd('nothing of the kind'), null)
})
const SYNC = '[27.4.2.4] ios_base static members\n @brief  Interaction with the standard C I/O objects.  \n @param  \\_\\_sync  Whether to synchronize or not.  \n @return  True if the standard streams were previously synchronized.\n\n The synchronization referred to is @e only that between the standard\n C facilities (e.g., stdout) and the standard C++ objects (e.g.,  \n cout).  See\n https://gcc.gnu.org/x.html#std.io'
test('notes for documentation tools are read for what they mean', () => {
  const h = readClangd(`### static-method \`sync_with_stdio\`\n\nprovided by \`<ios>\`\n\n---\n→ \`bool\`\n\nParameters:\n\n- \`bool __sync = true\`\n\n${SYNC}\n\n---\n\`\`\`cpp\n// In ios_base\npublic: static bool sync_with_stdio(bool __sync = true)\n\`\`\``)!
  assert.deepEqual(h.doc, { text: ['Interaction with the standard C I/O objects.', 'The synchronization referred to is only that between the standard C facilities (e.g., stdout) and the standard C++ objects (e.g., cout). See https://gcc.gnu.org/x.html#std.io'], params: [['sync', 'Whether to synchronize or not.']], returns: 'True if the standard streams were previously synchronized.', more: [] })
  assert.equal(signature(h), 'static bool sync_with_stdio(bool sync = true)')
  const it = '__gnu_cxx::__normal_iterator<int *, std::vector<int>>', code = (name: string, c: string) => signature(readClangd(`### function \`${name}\`\n\nprovided by \`<x>\`\n\n---\n\`\`\`cpp\n// In namespace std\n${c}\n\`\`\``)!)
  assert.equal(code('search_n', `template <>\ninline constexpr ${it}\nsearch_n<${it}, int, int>(\n    ${it} __first,\n    ${it} __last, int __count,\n    const int &__val)`), 'vector<int>::iterator search_n(vector<int>::iterator first, vector<int>::iterator last, int count, const int& val)')
  assert.equal(code('emplace', 'public: template <> value_type &emplace << int >> (int &&__args)'), 'value_type& emplace(int&& args)'); assert.equal(code('__gcd', 'template <> constexpr int __gcd<int>(int __m, int __n)'), 'int __gcd(int m, int n)')
  assert.equal(code('normal_distribution<double>', 'template <> class normal_distribution<double> {}'), 'class normal_distribution<double>')
  const s = readDoc('@brief Search.\n@ingroup algorithms\n@param  __first  A forward iterator.\n@return The first iterator @c i in the range @p\n[__first,__last-__count) such that @c *(i+N) == @p __val for each @c N.\n\nOver @f$[min, max]@f$ in a <a href="tables.html#65">container</a>, not a %vector (see @c back).', true)!
  assert.deepEqual(s, { text: ['Search.', 'Over \u0001[min, max]\u0001 in a container, not a vector (see `back`).'], params: [['first', 'A forward iterator.']], returns: 'The first iterator `i` in the range `[first,last-count)` such that `*(i+N)` == `val` for each `N`.', more: [] })
  // Yours, with everything in it kept.
  assert.deepEqual(readDoc('Adds two.\n\nWorks with `ll`:\n- one\n- two\n@param[in] a the first\n  and more\n@param b the other\n@note mod is 5 % 2\n@code\nadd(1, 2);\n@endcode'), { text: ['Adds two.', 'Works with `ll`:\n- one\n- two', '```add(1, 2);'], params: [['a', 'the first and more'], ['b', 'the other']], more: [['Note', 'mod is 5 % 2']] })
  for (const plain of ['a < b and c > d', 'mail me@home.org', 'O(n log n) % 2', '__gcd of both']) assert.deepEqual(readDoc(plain)!.text, [plain])
  assert.equal(readDoc('@ingroup x', true), null)
})
test('auto shows the type behind it', () => {
  const auto = (code: string, doc = '') => readClangd(`### type-alias \`auto\`\n\n---\n${doc}\n\n---\n\`\`\`cpp\n${code}\n\`\`\``)!
  assert.deepEqual(auto('stack<int>'), { kind: 'type-alias', name: 'auto', type: 'stack<int>' })
  assert.equal(auto('iterator // aka: __gnu_cxx::__normal_iterator<int *, vector<int,\n         // std::allocator<int>>>').type, 'vector<int>::iterator')
  assert.equal(auto('class(lambda)').type, 'a lambda'); assert.equal(auto('std::pair<const int, int>').type, 'pair<const int, int>')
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
