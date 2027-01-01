import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { DOMParser } from 'linkedom'
import { evalExpr, parseConstraints, rangeOf } from '../shared/constraints.ts'
import { inferShape } from '../shared/shape.ts'
import { renderNote } from '../web/markdown.ts'
import { readStatement } from '../web/statement.ts'

// The markup below copies the structure of each judge; the problems themselves are made up.
const parse = (s: string) => new DOMParser().parseFromString(`<!doctype html><html><body>${s}</body></html>`, 'text/html') as unknown as Document
const read = (html: string, text = '') => readStatement(html, text, parse)
const R = (c: string, n: string, env = {}) => rangeOf(parseConstraints(c), n, env)
const copy = '<div title="Copy" class="input-output-copier">Copy</div>'
const header = '<div class="header"><div class="title">A. Long Walk</div><div class="time-limit"><div class="property-title">time limit per test</div>2 seconds</div><div class="memory-limit"><div class="property-title">memory limit per test</div>256 megabytes</div></div>'

test('older Codeforces markup', () => {
  const s = read(`<div class="problem-statement">${header}<div><p>On day <span class="tex-span"><i>i</i></span> (<span class="tex-span">1 ≤ <i>i</i> ≤ <i>n</i></span>) walk.</p></div>
    <div class="input-specification"><div class="section-title">Input</div><p>One integer <span class="tex-span"><i>n</i></span> (<span class="tex-span">1 ≤ <i>n</i> ≤ 10<sup class="upper-index">5</sup></span>).</p>
    <p>Then <span class="tex-span"><i>a</i><sub class="lower-index">1</sub></span> (<span class="tex-span">1 ≤ <i>a</i><sub class="lower-index"><i>i</i></sub> ≤ 10<sup class="upper-index">18</sup></span>).</p></div>
    <div class="output-specification"><div class="section-title">Output</div><p>One integer.</p></div>
    <div class="sample-tests"><div class="section-title">Examples</div><div class="sample-test"><div class="input"><div class="title">Input${copy}</div><pre>3<br>1 2 3<br></pre></div><div class="output"><div class="title">Output${copy}</div><pre>3</pre></div>
    <div class="input"><div class="title">Input${copy}</div><pre><div class="test-example-line">2</div><div class="test-example-line">5 1</div></pre></div><div class="output"><div class="title">Output${copy}</div><pre>1</pre></div></div></div></div>`)
  assert.equal(s.name, 'A. Long Walk')
  assert.equal(s.timeLimit, 2000)
  assert.equal(s.memoryLimit, 256)
  assert.deepEqual(s.tests, [{ input: '3\n1 2 3\n', output: '3\n' }, { input: '2\n5 1\n', output: '1\n' }])
  assert.deepEqual(R(s.constraints, 'n'), [1n, 100000n])
  assert.deepEqual(R(s.constraints, 'a'), [1n, 10n ** 18n])
  assert.equal(R(s.constraints, 'i'), null, 'story text is not a constraint')
  assert.equal(inferShape(s.tests.map(t => t.input), s.constraints), 'n\na[n]')
  assert.match(s.body, /\$1 ≤ n ≤ 10\^5\$/)
  assert.doesNotMatch(s.body, /Copy/)
})

test('Codeforces with MathJax', () => {
  const mj = (m: string) => `<span class="MathJax_Preview" style=""></span><span class="MathJax" data-mathml="x"><nobr aria-hidden="true"><span>junk</span></nobr><span class="MJX_Assistive_MathML"><math>${m}</math></span></span>`
  const n = mj('<mi>n</mi>')
  const big = '<mn>2</mn><mo>⋅</mo><msup><mn>10</mn><mn>5</mn></msup>'
  const s = read(`${header}<div class="input-specification"><div class="section-title">Input</div><p>Tests ${mj('<mi>t</mi>')} (${mj('<mn>1</mn><mo>≤</mo><mi>t</mi><mo>≤</mo><mn>1000</mn>')}).</p>
    <p>Then ${n} (${mj(`<mn>1</mn><mo>≤</mo><mi>n</mi><mo>≤</mo>${big}`)}).</p><p>The sum of ${n} over all test cases doesn't exceed ${mj(big)}.</p></div>`)
  assert.deepEqual(R(s.constraints, 'n'), [1n, 200000n])
  assert.deepEqual(R(s.constraints, 't'), [1n, 1000n])
  assert.equal(evalExpr(parseConstraints(s.constraints).sums[0]!.hi), 200000n)
  assert.doesNotMatch(s.body, /junk/)
  assert.match(renderNote(s.body), /class="katex"/)
  assert.doesNotMatch(renderNote(s.body), /katex-error/)
})

test('bold inside a formula stays bold', () => {
  // Codeforces 1325B marks a subsequence this way in its note.
  const m = '<math><mo>[</mo><mn>3</mn><mo>,</mo><mrow class="MJX-TeXAtom-ORD"><mtext mathvariant="bold">1</mtext></mrow><mo>,</mo><mn mathvariant="bold">20</mn><mo>]</mo></math>'
  const s = read(`<p>It is <span class="MathJax">${m}</span>.</p>`)
  assert.equal(s.body, 'It is $[3,\\textbf{1},\\mathbf{20}]$.')
  assert.match(renderNote(s.body), /class="[^"]*textbf[^"]*">1</)
  const drawn = (t: string) => katex.renderToString(t).replace(/<math[\s\S]*<\/math>/, '<math></math>')
  assert.equal(read(`<p>${drawn('[3,\\textbf{1},\\mathbf{2}]')}</p>`).body, '$[3, \\textbf{1}, \\mathbf{2}]$')
  const c = read(`<h3>Constraints</h3><ul><li><math><mn>1</mn><mo>≤</mo><mi mathvariant="bold">n</mi><mo>≤</mo><mn mathvariant="bold">50</mn></math></li></ul>`)
  assert.deepEqual(R(c.constraints, 'n'), [1n, 50n])
})

test('CSES and AtCoder with KaTeX', () => {
  // Browsers leave the hidden <annotation> out of a copy, so it must not be needed.
  const k = (t: string) => katex.renderToString(t).replace(/<annotation[\s\S]*?<\/annotation>/, '')
  const cses = read(`<ul class="task-constraints"><li><b>Time limit:</b> 1.00 s</li><li><b>Memory limit:</b> 512 MB</li></ul><p>Count ${k('x_1,x_2,\\ldots,x_n')}.</p>
    <h1 id="input">Input</h1><p>An integer ${k('n')}.</p><h1>Output</h1><p>One integer.</p><h1 id="constraints">Constraints</h1><ul><li>${k('1 \\le n \\le 2 \\cdot 10^5')}</li><li>${k('1 \\le x_i \\le 10^9')}</li></ul>
    <h1>Example</h1><p>Input:</p><pre>5\n2 3 2 2 3</pre><p>Output:</p><pre>2</pre>`)
  assert.equal(cses.timeLimit, 1000)
  assert.equal(cses.memoryLimit, 512)
  assert.deepEqual(cses.tests, [{ input: '5\n2 3 2 2 3\n', output: '2\n' }])
  assert.deepEqual(R(cses.constraints, 'n'), [1n, 200000n])
  assert.deepEqual(R(cses.constraints, 'x'), [1n, 10n ** 9n])

  const v = (t: string) => `<var>${k(t)}</var>`
  const at = read(`<span class="h2">B - Grid Walk</span><p>Time Limit: 2 sec / Memory Limit: 1024 MiB</p><section><h3>Constraints</h3><ul><li>${v('2 \\leq H, W \\leq 30')}</li></ul></section>
    <section><h3>Input</h3><p>The input is given from Standard Input in the following format:</p><pre>${v('H')} ${v('W')}\n${v('A_1')}</pre></section>
    <section><h3>Sample Input 1<span class="btn btn-copy">Copy</span></h3><div class="div-btn-copy"><span>Copy</span></div><pre>2 3\n..#\n#..\n</pre></section><section><h3>Sample Output 1</h3><pre>Yes\n</pre><p>Because.</p></section>`)
  assert.equal(at.name, 'B - Grid Walk')
  assert.equal(at.memoryLimit, 1024)
  assert.deepEqual(at.tests, [{ input: '2 3\n..#\n#..\n', output: 'Yes\n' }])
  assert.deepEqual(R(at.constraints, 'W'), [2n, 30n])
  assert.equal(inferShape([at.tests[0]!.input], at.constraints), 'H W\ngrid g[H][W] #.')
})

test('KaTeX copied by Chrome, with the MathML left empty', () => {
  // Chrome copies <math><semantics></semantics></math>, so only the drawn HTML is left to read.
  const k = (t: string) => `<var>${katex.renderToString(t).replace(/<semantics>[\s\S]*?<\/semantics>/, '<semantics></semantics>')}</var>`
  const s = read(`<span class="h2">C - Near Pairs</span><p><img src="https://img.atcoder.jp/assets/top/img/flag-lang/ja.png"> / <img src="https://img.atcoder.jp/assets/top/img/flag-lang/en.png"></p><p>Time Limit: 2 sec / Memory Limit: 1024 MiB</p><p>Score : ${k('300')} points</p>
    <section><h3>Problem Statement</h3><p>Find ${k('\\min_{1\\leq i\\leq N}|A_i-B_i|')} for ${k('A=(A_1,\\ldots,A_N)')}, or ${k('\\frac{N}{2}')}, ${k('\\sqrt{N}')}, ${k('\\overline{X}')}, ${k('x^{2}_{i}')}.</p></section>
    <section><h3>Constraints</h3><ul><li>${k('1 \\leq N, M \\leq 2 \\times 10^5')}</li><li>${k('1 \\leq A_i \\leq 10^9')}</li></ul></section>
    <section><h3>Input</h3><p>Input is given from Standard Input in the following format:</p><pre>${k('N')} ${k('M')}\n${k('A_1')} ${k('\\ldots')} ${k('A_N')}</pre></section>
    <section><h3>Sample Input 1</h3><pre>1 1\n5\n</pre></section><section><h3>Sample Output 1</h3><pre>0\n</pre></section>`)
  assert.equal(s.name, 'C - Near Pairs')
  assert.doesNotMatch(s.body, /Open image|^\/$/m)
  assert.match(s.body, /Score : \$300\$ points/)
  assert.match(s.body, /\$\\min _\{1≤i≤N\}\s*\|A_i - B_i\|\$/)
  assert.match(s.body, /\$A = \(A_1, \\ldots\s*, A_N\)\$/)
  assert.match(s.body, /\$\\frac\{N\}\{2\}\$, \$\\sqrt\{N\}\$, \$\\overline\{X\}\$, \$x_i\^2\$/)
  assert.match(s.body, /\$N\$ \$M\$\n\$A_1\$/)
  assert.deepEqual(R(s.constraints, 'N'), [1n, 200000n])
  assert.deepEqual(R(s.constraints, 'M'), [1n, 200000n])
  assert.deepEqual(R(s.constraints, 'A'), [1n, 10n ** 9n])
  // What comes out has to render again.
  assert.doesNotMatch(renderNote(s.body), /katex-error/)
})

test('plain text only', () => {
  const s = read('', 'A. Long Walk\ntime limit per test2 seconds\nmemory limit per test256 megabytes\nWalk.\n\nInput\nOne integer n (1 ≤ n ≤ 105).\n\nOutput\nOne integer.\n\nExamples\ninputCopy\n6\noutputCopy\n3\ninputCopy\n3\noutputCopy\n1\nNote\nDone.')
  assert.equal(s.name, 'A. Long Walk')
  assert.equal(s.timeLimit, 2000)
  assert.deepEqual(s.tests, [{ input: '6\n', output: '3\n' }, { input: '3\n', output: '1\n' }])
  assert.deepEqual(R(s.constraints, 'n'), [1n, 100000n])
  assert.deepEqual(R('1≤𝑛≤2⋅105', 'n'), [1n, 200000n])
})

test('a hostile page cannot get markup through', () => {
  const s = read('<p>&lt;img src=x onerror=alert(1)&gt; [a](javascript:alert(1))</p><img src="javascript:alert(1)"><img src="https://x.test/a.png" onerror="alert(1)"><script>alert(1)</script>')
  assert.doesNotMatch(renderNote(s.body), /<img|<script|href="javascript/)
})

test('nested lists stay nested', () => {
  const html = renderNote(read('<p>Moves:</p><ul><li>Pay a. For example:<ul><li>one;</li><li>two.</li></ul></li><li>Pay b.</li></ul><p>End.</p>').body)
  assert.match(html.replace(/\s+/g, ''), /Paya\.Forexample:(<\/p>)?<ul><li>(<p>)?one;(<\/p>)?<\/li><li>(<p>)?two\.(<\/p>)?<\/li><\/ul><\/li><li>(<p>)?Payb\./)
})

test('numbered lists keep their numbers and their nested bullets', () => {
  const s = read(`<p>Two operations:</p><ol> <li> Pay a. For example: <ul> <li> x, 6; </li><li> x, 8. </li></ul> </li><li> Pay b. For example: <ul> <li> y, 6. </li></ul> </li></ol><p>Goal.</p><ol start="3"><li>Third</li></ol>`)
  const doc = parse(renderNote(s.body))
  const tops = [...doc.querySelectorAll('body > ol')]
  assert.equal(tops.length, 2)
  const items = [...tops[0]!.children]
  assert.deepEqual(items.map(i => i.querySelectorAll('ul > li').length), [2, 1])
  assert.match(items[1]!.textContent!, /Pay b/)
  assert.equal(doc.querySelectorAll('body > ul').length, 0)
  assert.equal(tops[1]!.getAttribute('start'), '3')
  assert.match(s.body, /\n\nGoal\./)
})

test('a statement copied from a PDF: "Problem B" over its name, and samples without an Examples heading', () => {
  const s = read('', 'Problem B\nBasel Problem\nTime limit: 1 second\nFind the sum.\n\nInput\nOne integer n (1 ≤ n ≤ 105).\n\nOutput\nOne number.\n\nInput example 1\n2\nOutput example 1\n1.25\nInput example 2\n1\nOutput example 2\n1\n')
  assert.equal(s.name, 'B. Basel Problem')
  assert.equal(s.timeLimit, 1000)
  assert.deepEqual(s.tests, [{ input: '2\n', output: '1.25\n' }, { input: '1\n', output: '1\n' }])
  assert.deepEqual(R(s.constraints, 'n'), [1n, 100000n])
  const es = read('', 'Problema C\nCaminos\nEntrada\nUn entero n.\nSalida\nUn entero.\nEjemplo de entrada 1\n4\nEjemplo de salida 1\n10\n')
  assert.equal(es.name, 'C. Caminos')
  assert.deepEqual(es.tests, [{ input: '4\n', output: '10\n' }])
})
