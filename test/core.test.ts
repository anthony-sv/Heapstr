import test from 'node:test'
import assert from 'node:assert/strict'
import { evalExpr, parseConstraints, rangeOf } from '../shared/constraints.ts'
import { charSet, describeShape, inferShape, parseShape, readInput, writeInput } from '../shared/shape.ts'
import { generate, missingRanges, presets } from '../shared/generate.ts'
import { analyze } from '../shared/analyze.ts'
import { calc, factor } from '../shared/calc.ts'
import { quick } from '../shared/calculator.ts'

const R = (t: string, n: string, env = {}) => rangeOf(parseConstraints(t), n, env)

test('expressions', () => {
  assert.equal(evalExpr('2*10^5'), 200000n)
  assert.equal(evalExpr('n(n-1)/2', { n: 5n }), 10n)
  assert.equal(evalExpr('2^31 - 1'), 2147483647n)
  assert.equal(evalExpr('10^9+7'), 1000000007n)
  assert.throws(() => evalExpr('n +'))
})

test('constraints in every pasted form', () => {
  for (const t of ['1 ≤ n ≤ 2·10⁵', '$1 \\le n \\le 2 \\cdot 10^5$', '1≤n≤2⋅105', '1 <= n <= 200,000', '$1 \\leq n \\leq 2 \\times 10^{5}$'])
    assert.deepEqual(R(t, 'n'), [1n, 200000n], t)
  assert.deepEqual(R('−109≤ai≤109', 'a'), [-(10n ** 9n), 10n ** 9n])
  assert.deepEqual(R('$-10^9 \\le a_i \\le 10^9$', 'a'), [-(10n ** 9n), 10n ** 9n])
  const c = parseConstraints('The first line contains two integers n and m (1 ≤ n, m ≤ 10^5), 1 ≤ k ≤ n. 1 ≤ l_i ≤ r_i ≤ n')
  assert.deepEqual(rangeOf(c, 'm'), [1n, 100000n])
  assert.deepEqual(rangeOf(c, 'k', { n: 7n }), [1n, 7n])
  assert.ok(c.orders.some(o => o.a === 'l' && o.b === 'r'))
  assert.deepEqual(R('1 ≤ n ≤ 5, 1 ≤ m ≤ 6', 'm'), [1n, 6n])
  assert.deepEqual(R('0 ≤ x < 10', 'x'), [0n, 9n])
  assert.deepEqual(R('1≤n≤10^5\n-10^9≤a_i≤10^9', 'a'), [-(10n ** 9n), 10n ** 9n])
  assert.deepEqual(R('1≤n≤10^5\n-10^9≤a_i≤10^9', 'n'), [1n, 100000n])
  assert.deepEqual(R('1\n≤\nn\n≤\n2⋅105', 'n'), [1n, 200000n])
  const s = parseConstraints('It is guaranteed that the sum of $n$ over all test cases does not exceed $2 \\cdot 10^5$.')
  assert.equal(s.sums[0]?.name, 'n')
  assert.equal(evalExpr(s.sums[0]!.hi), 200000n)
})

test('shape inference', () => {
  assert.equal(inferShape(['5\n1 2 3 4 5\n'], '1≤n≤100\n1≤a_i≤10'), 'n\na[n]')
  assert.equal(inferShape(['2\n3\n1 2 3\n2\n5 5\n'], '1≤t≤10\n1≤n≤100\n1≤a_i≤10'), 'tests t:\nn\na[n]')
  assert.equal(inferShape(['4 3\n1 2\n2 3\n3 4\n', '5 4\n1 2\n1 3\n4 5\n2 3\n'], '1≤n,m≤10^5'), 'n m\ngraph n m')
  assert.equal(inferShape(['5\n1 2\n1 3\n3 4\n3 5\n'], '1≤n≤10^5'), 'n\ntree n')
  assert.equal(inferShape(['3 4\n..#.\n#...\n....\n'], '1≤n,m≤50'), 'n m\ngrid g[n][m] #.')
  assert.equal(inferShape(['8 3\n3 2 4 5 1 1 5 3\n2 4\n5 6\n1 8\n'], '1≤n,q≤2*10^5\n1≤x_i≤10^9\n1≤a≤b≤n'), 'n q\nx[n]\nrows q: a b')
})

test('test cases with several lines each, blank lines between them, or a count named T', () => {
  // Codeforces 1547C: a wrong first guess used to wander through later cases until the search gave up.
  const pair = '5\n\n3 2 2\n2 0\n0 5\n\n4 3 2\n2 0 5\n0 6\n\n0 2 2\n1 0\n2 3\n\n5 4 4\n6 0 7 0\n0 8 0 9\n\n5 4 1\n8 7 8 0\n0\n'
  assert.equal(inferShape([pair], '1 ≤ t ≤ 1000\n0 ≤ k ≤ 100, 1 ≤ n, m ≤ 100\n0 ≤ a_i ≤ 300\n0 ≤ b_j ≤ 300'), 'tests t:\nk n m\na[n]\nb[m]')
  assert.equal(inferShape(['5\n2\n4\n6\n8\n10\n'], 'T (1 ≤ T ≤ 105)\nn (2 ≤ n ≤ 2 × 105)'), 'tests T:\nn')
  // Imported with only the samples, as Competitive Companion sends them.
  assert.equal(inferShape([pair], ''), 'tests t:\nn m k\na[m]\nb[k]')
  assert.equal(inferShape(['5\n2\n4\n6\n8\n10\n'], ''), 'tests t:\nn')
  assert.equal(inferShape(['5\n1 2 3 4 5\n'], ''), 'n\na[n]')
})

test('two arrays of n are not n rows of two', () => {
  // Codeforces 1353B: with n = 2 first, the numbers fit both ways, and only the line breaks tell them apart.
  const two = '3\n2 1\n1 2\n3 4\n5 5\n5 5 6 6 5\n1 2 5 4 3\n4 0\n2 2 4 3\n2 4 2 3\n', c = '1≤t≤200\n1≤n≤30;0≤k≤n\n1≤a_i≤30\n1≤b_i≤30'
  assert.equal(inferShape([two], c), 'tests t:\nn k\na[n]\nb[n]')
  assert.equal(inferShape([two], ''), 'tests t:\nn m\na[n]\nb[n]')
  // Only n = 2 to go by: the statement lists them as arrays.
  assert.equal(inferShape(['2 1\n1 5\n3 4\n'], '1≤n≤30, 0≤k≤n\nn integers a_1,a_2,\\ldots,a_n (1≤a_i≤30)\nn integers b_1,b_2,\\ldots,b_n (1≤b_i≤30)'), 'n k\na[n]\nb[n]')
  // Rows that really are rows stay so, and a sample with odd line breaks still gets a format.
  assert.equal(inferShape(['3\n1 5\n3 4\n7 7\n'], '1≤n≤30\n1≤a_i≤30\n1≤b_i≤30'), 'n\nrows n: a b')
  assert.ok(inferShape(['4\n1 2\n3 4\n'], '1≤n≤30\n1≤a_i≤30'))
})

test('an edge list stays a graph when only other values have constraints', () => {
  assert.equal(inferShape(['5 6\n4 -2 7 1 3\n1 2\n1 3\n2 4\n3 4\n4 5\n2 5\n'], '1≤n,m≤2⋅105\n-109≤ai≤109'), 'n m\na[n]\ngraph n m')
})

test('samples where n = m', () => {
  assert.equal(inferShape(['3 3\n1 2\n2 3\n3 1\n'], '1≤n,m≤100'), 'n m\ngraph n m')
  assert.equal(inferShape(['4 4\n1 2 3 4\n5 6 7 8\n1 2 3 4\n5 6 7 8\n'], '1≤n,m≤100\n1≤a_{ij}≤9'), 'n m\na[n][m]')
})

test('round trip and size updates', () => {
  const shape = parseShape('n m\na[n]\ngraph n m w')
  const text = '3 2\n5 6 7\n1 2 9\n2 3 8\n'
  assert.equal(writeInput(shape, readInput(shape, text)), text)
  const plain = parseShape('n\na[n]')
  const one = readInput(plain, '2\n1 2\n')
  ;(one[0]!.a as { v: bigint[] }).v.push(9n)
  assert.equal(writeInput(plain, one), '3\n1 2 9\n')
  assert.throws(() => readInput(plain, '2\n1 2 3\n'), /left over/)
})

test('every preset obeys the constraints', () => {
  const specs: [string, string][] = [
    ['tests t:\nn k\na[n]', '1≤t≤10^4\n1≤k≤n≤2*10^5\n-10^9≤a_i≤10^9\nthe sum of n over all test cases does not exceed 2*10^5'],
    ['n m\ngraph n m connected w', '2≤n≤1000, 1≤m≤2000\n1≤w≤10^9'],
    ['n m\ngraph n m', '1≤n≤2000, 1≤m≤3000'],
    ['n m\ndigraph n m connected', '1≤n≤5000, 3≤m≤3000'],
    ['n\ntree n', '1≤n≤10^5'],
    ['n m\ngrid g[n][m] .#', '1≤n,m≤10^5\n1≤n*m≤10^5'],
    ['n q\nperm p[n]\nrows q: l r', '2≤n,q≤1000\n1≤l<r≤n'],
    ['str s ab', '1≤|s|≤1000'],
    ['n\nparents p[n]', '2≤n≤1000'],
  ]
  for (const [st, ct] of specs) {
    const shape = parseShape(st), c = parseConstraints(ct)
    assert.deepEqual(missingRanges(shape, c), [], st)
    for (const p of presets(shape)) for (let seed = 1; seed <= 4; seed++) {
      const cases = readInput(shape, generate(shape, c, { ...p.opts, seed }))
      let sum = 0n
      for (const k of cases) {
        const env = Object.fromEntries(Object.entries(k).flatMap(([n, v]) => (v.k === 'num' ? [[n, v.v]] : [])))
        sum += env.n ?? 0n
        for (const [n, v] of Object.entries(k)) {
          if (v.k === 'num' || (v.k === 'array' && n === 'a')) {
            const r = rangeOf(c, n, env)!
            for (const x of v.k === 'num' ? [v.v] : v.v) if (x < r[0] || x > r[1]) assert.fail(`${st} ${p.id}: ${n}=${x}`)
          }
          if (v.k === 'graph') assert.equal(new Set(v.edges.map(e => (v.directed ? [e[0], e[1]] : [e[0], e[1]].sort((a, b) => a - b)).join())).size, v.edges.length)
          if (v.k === 'matrix' && v.fields) for (const row of v.v) assert.ok(row[0]! < row[1]!, `${p.id} ${row}`)
        }
        if (st.includes('grid')) assert.ok(env.n! * env.m! <= 100000n)
      }
      if (c.sums.length) assert.ok(sum <= 200000n, `${p.id} sum ${sum}`)
    }
  }
  const same = () => generate(parseShape('n\na[n]'), parseConstraints('1≤n≤9,1≤a_i≤9'), { size: 'small', seed: 3 })
  assert.equal(same(), same())
})

test('hints', () => {
  const a = analyze(parseConstraints('1≤n≤2*10^5\n1≤a_i≤10^9'), parseShape('n\na[n]'), 2000, 256, 'cpp')
  assert.equal(a.main?.max, 200000)
  assert.equal(a.target, 'O(n√n)')
  assert.ok(a.warnings.some(w => w.title === 'Sum of a needs long long'))
  assert.ok(a.warnings.some(w => w.title === 'No n×n table'))
})

test('calculator', () => {
  assert.equal(calc('inv 3 998244353')?.value, '332748118')
  assert.equal(calc('pow 2 10 1000')?.value, '24')
  assert.equal(calc('C 5 2')?.value, '10')
  assert.equal(quick('2^31 - 1')?.detail, 'fits 32-bit')
  assert.deepEqual(factor(1000000007n * 998244353n), [998244353n, 1000000007n])
  assert.equal(calc('run'), null)
})

test('names like s_x are their own, not elements of s', async () => {
  const { baseName } = await import('../shared/constraints.ts')
  const { describeShape } = await import('../shared/shape.ts')
  assert.equal(baseName('a_i'), 'a')
  assert.equal(baseName('b_{ij}'), 'b')
  assert.equal(baseName('x_1'), 'x')
  assert.equal(baseName('s_x'), 's_x')
  const c = 'The first line contains five integers t, s_x, s_y, e_x, e_y (1 ≤ t ≤ 10^5,  - 10^9 ≤ s_x, s_y, e_x, e_y ≤ 10^9).'
  const shape = inferShape(['5 0 0 1 1\nSESNW\n', '10 5 3 3 6\nNENSWESNEE\n'], c)
  assert.equal(shape, 't s_x s_y e_x e_y\nstr s[t] ENSW')
  assert.deepEqual(describeShape(parseShape(shape!)), ['t, s_x, s_y, e_x and e_y: numbers on one line', 's: a word of t characters, using E, N, S and W'])
})

test('even and odd in the constraints, and inputs that keep them', () => {
  assert.deepEqual(parseConstraints('2 ≤ n ≤ 2·10^5, n is even').parity, [{ name: 'n', odd: false }])
  assert.deepEqual(parseConstraints('Each line has an even positive integer n (2 ≤ n ≤ 2 × 105)').parity, [{ name: 'n', odd: false }])
  assert.deepEqual(parseConstraints('1 ≤ a_i ≤ 9, all a_i are odd').parity, [{ name: 'a', odd: true }])
  // A case to handle in the output, not a promise about the input.
  assert.deepEqual(parseConstraints('1 ≤ n ≤ 100. If n is odd, print -1.').parity, [])
  const basel = parseConstraints('1 ≤ T ≤ 10^5\nan even positive integer n (2 ≤ n ≤ 2 × 10^5)')
  for (let seed = 1; seed <= 200; seed++) for (const size of ['small', 'max', 'min'] as const) {
    const ns = generate(parseShape('tests T:\nn'), basel, { seed, size, cap: 7 }).trim().split('\n').slice(1).map(Number)
    assert.ok(ns.every(n => n % 2 === 0 && n >= 2 && n <= 200000), `seed ${seed} ${size}: ${ns}`)
  }
  const odd = parseConstraints('1 ≤ n ≤ 10\n1 ≤ a_i ≤ 9, all a_i are odd')
  for (let seed = 1; seed <= 100; seed++) for (const array of ['random', 'few', 'equal', 'zigzag', 'max', 'min'] as const) {
    const a = generate(parseShape('n\na[n]'), odd, { seed, size: 'small', cap: 8, array }).trim().split('\n')[1]!.split(' ').map(Number)
    assert.ok(a.every(v => v % 2 === 1), `seed ${seed} ${array}: ${a}`)
  }
})

test('letters of a string or grid, as lists, ranges or a class', () => {
  assert.equal(charSet('a-z'), 'abcdefghijklmnopqrstuvwxyz')
  assert.equal(charSet('[a-c]'), 'abc')
  assert.equal(charSet('a-cX-Z0-2'), 'abcXYZ012')
  assert.equal(charSet('.#'), '.#')
  assert.equal(charSet('-+'), '-+')
  assert.equal(charSet('z-a'), 'z-a')
  assert.deepEqual(describeShape(parseShape('n\nstr s[n] [a-c]')), ['n: a number on its own line', 's: a word of n characters, using a to c'])
  const s = generate(parseShape('n\nstr s[n] 0-1'), parseConstraints('1 ≤ n ≤ 20'), { seed: 3, size: 'small', cap: 20 }).split('\n')[1]!
  assert.match(s, /^[01]+$/)
})
