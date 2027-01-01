import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanObjs } from '../shared/preview.ts'
import { CELL } from '../web/board/model.ts'
import type { ArrayObj, Obj } from '../web/board/model.ts'
import { regexMatches } from '../web/board/regex.ts'
import { extended, foundIn, freeName, letterCounts, matches, newString, othersLike, palindromes, partOf, power, prefixFunction, reversed, rotated, stringFacts, suffixArray, without, zFunction } from '../web/board/strings.ts'

const at = { x: 0, y: 0 }
const make = (s: string, marks: number[] = [], more: Partial<ArrayObj> = {}): ArrayObj => ({ ...newString(at), cells: [...s], marks, ...more })
const text = (o: ArrayObj) => o.cells.join('')
let seed = 9
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n }

test('reverse, rotate and cut work on all of it, or between two marks', () => {
  assert.equal(text(reversed(make('abcde'))), 'edcba')
  assert.equal(text(reversed(make('abcde', [3, 1]))), 'adcbe')
  assert.equal(text(reversed(make('abcde', [2]))), 'edcba', 'one mark is no part')
  assert.equal(text(rotated(make('abcde'))), 'bcdea')
  assert.equal(text(rotated(make('abcde', [1, 3]))), 'acdbe')
  const cut = without(make('abcde', [1, 2], { pointers: [{ name: 'i', i: 0 }, { name: 'j', i: 2 }, { name: 'k', i: 4 }] }))
  assert.deepEqual([text(cut), cut.marks, cut.pointers.map(p => p.i)], ['ade', [], [0, 1, 2]])
  assert.equal(without(make('abcde', [1, 2], { tall: 'up' })).y, 2 * CELL)
  assert.equal(text(without(make('abc', [0, 2]))), 'abc', 'something always stays')
  assert.equal(partOf(make('abc', [1, 9])), null)
})
test('what is worked out from a string matches its definition', () => {
  for (let round = 0; round < 400; round++) {
    const t = Array.from({ length: 1 + rnd(14) }, () => 'abc'[rnd(1 + rnd(3))]).join(''), s = [...t], n = t.length, rev = (x: string) => [...x].reverse().join('')
    s.forEach((_, i) => {
      const p = t.slice(0, i + 1), k = Array.from({ length: i + 1 }, (_, x) => i - x).find(x => p.slice(0, x) === p.slice(p.length - x))!
      assert.equal(prefixFunction(s)[i], k, `pi of ${t} at ${i}`)
      let z = 0
      while (i && i + z < n && t[z] === t[i + z]) z++
      assert.equal(zFunction(s)[i], z, `z of ${t} at ${i}`)
      const count = (even: number) => Array.from({ length: n }, (_, x) => x + 1).filter(x => { const a = i - x + 1 - even, b = i + x; return a >= 0 && b <= n && t.slice(a, b) === rev(t.slice(a, b)) }).length
      assert.deepEqual([palindromes(s).odd[i], palindromes(s).even[i]], [count(0), count(1)], `palindromes of ${t} at ${i}`)
    })
    const { sa, lcp } = suffixArray(s), suf = s.map((_, i) => t.slice(i)).sort()
    assert.deepEqual(sa.map(i => t.slice(i)), suf)
    lcp.forEach((k, i) => { if (!i) return assert.equal(k, 0); assert.equal(suf[i]!.slice(0, k), suf[i - 1]!.slice(0, k)); assert.ok(suf[i]!.length === k || suf[i - 1]!.length === k || suf[i]![k] !== suf[i - 1]![k]) })
    const p = t.slice(rnd(n), n), all = s.flatMap((_, i) => (t.startsWith(p, i) ? [i] : []))
    assert.deepEqual(matches(s, p), all)
  }
  assert.deepEqual(matches([...'aaaa'], 'aa'), [0, 1, 2])
  assert.deepEqual(matches([...'aaaa'], ''), [])
})
test('the facts name the part, what was found, the longest palindrome and the period', () => {
  assert.deepEqual(stringFacts(make('abacab', [1, 3], { find: 'ab' })), ['2 found, at 1, 5', 's[2..4] = bac', 'longest palindrome bacab', 'period 4'])
  assert.deepEqual(stringFacts(make('abab', [0, 2], { base: 0, find: 'x' })), ['not found', 's[0..2] = aba, a palindrome', 'longest palindrome aba', 'period 2, so (ab)^2'])
  assert.deepEqual(stringFacts(make('abba')), ['palindrome', 'period 3'])
  const c = letterCounts(make('banana'), at)
  assert.deepEqual([c.fields, c.rows], [['a', 'b', 'n'], [['3', '1', '2']]])
  assert.equal(cleanObjs({ objs: [make('abc', [], { find: 'b' }), c] }).length, 2)
  assert.equal(cleanObjs({ objs: [{ ...make('abc'), find: 3 }] }).length, 0)
  assert.equal(cleanObjs({ objs: [{ ...make('abc'), regex: true }] }).length, 1)
  assert.equal(cleanObjs({ objs: [{ ...make('abc'), regex: 'yes' }] }).length, 0)
})
test('a regular expression finds what JavaScript finds', () => {
  const js = (t: string, p: string) => [...t.matchAll(new RegExp(p, 'g'))].filter(m => m[0]).map(m => [m.index, m.index + m[0].length])
  const atom = (d: number): string => { const k = rnd(d > 0 ? 9 : 6); return k < 3 ? 'abc'[k]! : k === 3 ? '.' : k === 4 ? '[ab]' : k === 5 ? '[^a]' : k === 8 ? `(?:${any(d - 1)})` : `(${any(d - 1)})` }
  const all = (d: number): string => Array.from({ length: rnd(4) }, () => atom(d) + ['', '', '', '*', '+', '?', '*?', '+?', '??', '{2}', '{1,2}', '{2,}', '{0,2}?'][rnd(13)]!).join('')
  const any = (d: number): string => Array.from({ length: 1 + rnd(3) }, () => all(d)).join('|')
  let some = 0
  for (let k = 0; k < 6000; k++) {
    const p = (rnd(8) ? '' : '^') + any(2) + (rnd(8) ? '' : '$'), t = Array.from({ length: rnd(10) }, () => 'abc'[rnd(3)]).join(''), mine = regexMatches([...t], p)
    assert.equal(mine.error, undefined, p)
    assert.deepEqual(mine.found, js(t, p), `${p} on ${t}`)
    some += Number(mine.found.length > 0)
  }
  assert.ok(some > 1000)
  for (const [t, p] of [['aBbAb', 'B|b'], ['a1b22_c', '\\d+'], ['a1b22_c', '\\W|[\\d_]'], ['ab-cd', '\\b.'], ['a.b|c', '\\.|\\|'], ['a-z]', '[a\\-\\]]'], ['x-1', '[-x]+'], ['a{b', 'a{']]) assert.deepEqual(regexMatches([...t!], p!).found, js(t!, p!), p)
})
test('a pattern that is wrong or slow says so and never hangs', () => {
  for (const [p, why] of [['(a', /missing \)/], ['a)', /without/], ['[a', /missing \]/], ['*a', /repeat/], ['a**', /repeat/], ['[b-a]', /wrong way/], ['a{3,2}', /wrong way/], ['a\\', /needs/], ['(a)\\1', /supported/], ['(?=a)', /supported/]] as const) assert.match(regexMatches([...'aab'], p).error ?? '', why, p)
  const t0 = Date.now()
  for (const p of ['(a+)+b', '(a|a)*b', '((a*)*)*b', '(((a{0,900}){0,900}){0,900}){0,900}b', `${'('.repeat(49)}a${')'.repeat(49)}*b`]) regexMatches([...'a'.repeat(200)], p)
  assert.ok(Date.now() - t0 < 5000)
  assert.deepEqual(regexMatches([...'a'.repeat(40)], '(a+)+b'), { found: [] })
  regexMatches([...'a'.repeat(5000)], 'a*b')
})
test('powers, names and what is found', () => {
  assert.deepEqual(power(make('ab'), '3'), [...'ababab'])
  assert.deepEqual(power(make('abcd', [1, 2]), '2'), [...'bcbc'], 'only the marked part')
  for (const k of ['0', '-1', 'x', '1.5', '']) assert.equal(typeof power(make('ab'), k), 'string')
  assert.match(power(make('ab'), '101') as string, /at most 100/)
  assert.deepEqual([freeName([]), freeName(['s', 'a']), freeName([...'stuvwxyz'])], ['s', 't', 's1'])
  assert.equal(stringFacts(make('aBbab', [], { find: 'B|b', regex: true }))[0], '3 found, at 2, 3, 5')
  assert.equal(stringFacts(make('aBbab', [], { find: '[Bb]+', regex: true }))[0], '2 found, at 2..3, 5')
  assert.equal(stringFacts(make('aBbab', [], { find: '(', regex: true }))[0], 'regex: missing )')
  assert.deepEqual(foundIn(make('a|b|', [], { find: '|' })).found, [[1, 2], [3, 4]], 'plain letters unless asked')
  assert.ok(stringFacts(make('aaa')).includes('period 1, so a^3'))
})
test('the other strings come with the test they stand under', () => {
  const head = (n: number, x: number, y: number): Obj => ({ id: `h${n}`, type: 'text', x, y, text: `**Test ${n}**` }), put = (id: string, x: number, y: number) => ({ ...make('ab'), id, x, y })
  const objs = [put('b', 0, 348), head(1, 0, 0), put('a', 0, 48), head(2, 0, 300), put('c', 500, 10), put('me', 0, 60), { ...put('n', 0, 50), str: false }]
  assert.deepEqual(othersLike(objs, 'me').map(q => [q.o.id, q.test]), [['a', 'Test 1'], ['b', 'Test 2'], ['c', undefined]])
  assert.deepEqual(othersLike([...objs, { ...put('k', 0, 400), str: false }], 'n').map(q => q.o.id), ['k'], 'an array is offered arrays')
})
test('cells typed together, and an array repeated', () => {
  const a = { ...make('12'), str: false, cells: ['10', '-2'] }
  assert.deepEqual(power(a, '2'), ['10', '-2', '10', '-2'])
  assert.match(power(a, '101') as string, /200 cells/)
  assert.deepEqual((extended(a, ' 3, 1  4 ') as typeof a).cells, ['10', '-2', '3', '1', '4'])
  const up = extended({ ...a, tall: 'up', y: 100 }, '7 8') as typeof a
  assert.equal(up.y, 100 - 2 * 42, 'the bottom cell stays where it is')
  assert.equal(typeof extended(a, '  '), 'string')
  assert.match(extended(a, '1 '.repeat(199)) as string, /at most 198/)
})
