/** What the input format and the constraints understand. Mirrored in docs/input-format.md. */
const LINES: { line: string; reads: string }[] = [
  { line: 'tests t:', reads: 'The number of test cases, then each case as the lines below. It has to come first. Any name works, such as T.' },
  { line: 'n m', reads: 'Numbers on one line, each with its own name.' },
  { line: 'a[n]', reads: 'n numbers on one line. The size can be a number or a formula, such as a[n-1] or a[2*n].' },
  { line: 'perm p[n]', reads: 'An order of the numbers 1 to n.' },
  { line: 'a[n][m]', reads: 'n lines of m numbers.' },
  { line: 'rows q: l r', reads: 'q lines, each with l and r. Use it for queries, segments and points.' },
  { line: 'str s[n] a-z', reads: 'A word of n letters. Leave out [n] when its length is not given, and the letters for a to z.' },
  { line: 'grid g[n][m] .#', reads: 'n lines of m characters. Leave out the characters for . and #.' },
  { line: 'tree n', reads: 'n − 1 lines, each joining two nodes. Add w for a weight on each: tree n w.' },
  { line: 'graph n m', reads: 'm lines, each joining two of n nodes. Add connected, or w for weights: graph n m connected w.' },
  { line: 'digraph n m', reads: 'The same, with one-way edges.' },
  { line: 'parents p[n]', reads: 'The parent of each node from 2 to n, on one line.' },
]

const LETTERS: { write: string; means: string }[] = [
  { write: 'ab', means: 'only a and b' },
  { write: 'a-z', means: 'lowercase letters; A-Z for uppercase, 0-9 for digits' },
  { write: 'a-zA-Z0-9', means: 'ranges together' },
  { write: '[a-c]', means: 'a, b and c, written the way a regex would' },
  { write: '01', means: 'a binary string' },
  { write: '()', means: 'brackets; any characters can be listed' },
]

const RULES: { write: string; does: string }[] = [
  { write: '1 ≤ n ≤ 2·10^5', does: 'The range of n. 10^5, 2·10^5, 2e5, and 105 copied from a page that lost its superscript, all work.' },
  { write: '1 ≤ n, m ≤ 100', does: 'One range for several names.' },
  { write: '1 ≤ a_i ≤ 10^9', does: 'The range of each value in a. b_{ij} is each value in the grid b.' },
  { write: '1 ≤ |s| ≤ 100', does: 'The length of the string s, when the input doesn’t give it.' },
  { write: '1 ≤ l ≤ r ≤ n', does: 'Each l is at most its r, and both are at most n.' },
  { write: 'u ≠ v', does: 'The two values on a line differ.' },
  { write: 'n·m ≤ 10^6', does: 'A limit on a product. Inputs shrink their sizes to keep it.' },
  { write: 'the sum of n over all test cases does not exceed 2·10^5', does: 'The sizes of all cases share this limit, so the largest inputs split it.' },
  { write: 'n is even', does: 'Made inputs only use even n. Also: n is odd, all a_i are even, an even positive integer n.' },
]

export function FormatHelp() {
  return (
    <div className="drawn">
      <p>
        The input format tells Heapstr how to read a test, so it can draw it on the board, check that tests match, and make new ones.
        Write one line of the format for each part of the input. Line breaks in the input itself don’t matter: values are read in order.
        Anything after <code>//</code> is a comment.
      </p>
      <table>
        <thead><tr><th>Write</th><th>For</th></tr></thead>
        <tbody>{LINES.map(l => <tr key={l.line}><th scope="row"><code>{l.line}</code></th><td>{l.reads}</td></tr>)}</tbody>
      </table>
      <h3>Letters in a string or grid</h3>
      <table>
        <tbody>{LETTERS.map(l => <tr key={l.write}><th scope="row"><code>{l.write}</code></th><td>{l.means}</td></tr>)}</tbody>
      </table>
      <p className="drawn-also">Only the letters can be set. A pattern such as balanced brackets, or a word that is a palindrome, needs your own generator.</p>
      <h3>What the constraints say</h3>
      <p className="drawn-also">Paste them as the statement has them. Heapstr reads these, uses them to make inputs, and to estimate how fast a solution has to be.</p>
      <table>
        <tbody>{RULES.map(r => <tr key={r.write}><th scope="row"><code>{r.write}</code></th><td>{r.does}</td></tr>)}</tbody>
      </table>
      <h3>When this is not enough</h3>
      <ul>
        <li>Choose <strong>My generator</strong> under Constraints, and write a program that is given a seed and a size and prints one input.</li>
        <li>Pasting a statement fills in the format from its samples. When the guess is wrong, write it yourself; the line under the box reads it back in words.</li>
      </ul>
    </div>
  )
}
