import { readHints } from '../../shared/hints.ts'

/** What step-through draws, when, and the comment that makes it draw that. Mirrored in docs/step-through.md. */
const DRAWN: { what: string; when: string; hint?: string }[] = [
  { what: 'Array', when: 'vector, array, deque, Python list, C# array or List; a string once an index points into it.' },
  { what: 'Pointer into an array', when: 'An int used as its index, as in a[i] or a[l++]; an iterator; the result of lower_bound, upper_bound or bisect.', hint: 'i j into a' },
  { what: 'Window, with size and sum', when: 'Two pointers into one array named l and r, lo and hi, left and right, i and j, L and R, s and e, start and end, or from and to. A right end one past the last value is a half-open window.', hint: 'x y window over a' },
  { what: 'Grid', when: 'A vector of vectors, a 2D array, a list of lists, a C# int[,] or int[][].' },
  { what: 'Graph', when: 'Neighbour lists named g, adj, graph, tree, children or nei, or rows of different lengths.', hint: 'e graph' },
  { what: 'Sorted set, with iterators', when: 'set and multiset in C++, SortedSet in C#. Iterators into a C++ set point at their value, end() included.' },
  { what: 'Red-black tree', when: 'The same sets, as GCC or .NET keeps them. Press As a tree above the set.', hint: 's tree' },
  { what: 'Heap, as a tree', when: 'priority_queue; a Python list given to heapq; a C# PriorityQueue, with four children to a place as .NET keeps it.', hint: 'h min-heap' },
  { what: 'Union-find, as its forest', when: 'A list named p, par, parent, fa, link, leader, root, uf, dsu or rep that held p[i] = i at some step, as union-find starts.', hint: 'p union-find' },
  { what: 'Bitmask, as bits', when: 'A whole number named mask, msk, bits, subset, sub, state, used, vis, taken or chosen, or ending in mask. It gets as many bits as its largest value needs, or n.', hint: 'mask bits 12' },
  { what: 'Map', when: 'map, unordered_map, Python dict, C# Dictionary and SortedDictionary: keys above their values.' },
  { what: 'Value', when: 'Anything else that prints as a value: numbers, strings, pairs and tuples, structs. A C# record, struct or class shows each of its fields.' },
]
const NOT = [
  'unordered_set, Python sets and C# HashSet are plain rows, in the order they go through their values.',
  'A C# Stack and Queue are rows, the bottom of the stack first.',
  'Iterators into a map are not drawn.',
  'Raw pointers, functions and lambdas are left out, and so are C# Span and LINQ queries, which are only worked out when used.',
  'A container too big to draw shows only how many values it holds.',
]

/** The reference, and what the hints in `code` say, when there is code. */
export function DrawnHelp({ code }: { code?: string }) {
  const h = code === undefined ? null : readHints(code)
  return (
    <div className="drawn">
      <p>
        Step-through draws each variable by its type, and some by their name too. When a guess is wrong, or a name gives nothing away,
        a comment anywhere in the code settles it: <code>// heapstr: p union-find</code> in C++ and C#, <code># heapstr: p union-find</code> in Python.
        Put several in one comment with <code>;</code> between them, and use <code>plain</code> to stop every guess for a variable: <code>// heapstr: g plain</code>.
      </p>
      {h && (h.read.length > 0 || h.bad.length > 0) && (
        <section className="drawn-now">
          <h3>In this code</h3>
          <ul>
            {h.read.map(r => <li key={r}>{r}</li>)}
            {h.bad.map(b => <li key={b} className="bad">Not understood: <code>heapstr: {b}</code>. {/^end/i.test(b) ? 'It needs a skip on a line of its own above it, with code in between.' : /^(skip|over)$/i.test(b) ? 'There is no code below it to skip.' : 'Write the names first, then what they are.'}</li>)}
          </ul>
        </section>
      )}
      <table>
        <thead><tr><th>Drawn as</th><th>When</th><th>Comment that forces it</th></tr></thead>
        <tbody>{DRAWN.map(d => <tr key={d.what}><th scope="row">{d.what}</th><td>{d.when}</td><td>{d.hint ? <code>heapstr: {d.hint}</code> : <span className="quiet">always</span>}</td></tr>)}</tbody>
      </table>
      <p className="drawn-also">Heaps also take <code>heap</code> and <code>max-heap</code>. Bits take a count or none.</p>
      <p className="drawn-also">A union-find array that never joins anything to 0, and has one more place than <code>n</code>, is taken to count from 1, and place 0 is left out.</p>
      <p className="drawn-also">When <code>main</code> only reads the input and calls a function such as <code>solve</code>, the recording is about that function. The steps that only read the input are skipped. A loop that reads a query and answers it is shown from the first query.</p>
      <h3>Long runs</h3>
      <p className="drawn-also">
        A recording holds 3,000 steps. When a run needs more, such as a factorial table up to 10⁶ before the real work, it is recorded again with
        each loop shown for its first 10 rounds and its last round. The rounds in between run in one step that says how many there were.
        A loop written on one line gets no count and no last round, since its steps don't show where each round begins. A loop inside the last round
        of another can be cut short too, and then shows no last round of its own.
      </p>
      <h3>Skipping code</h3>
      <p className="drawn-also">
        <code>// heapstr: skip</code> at the end of a line runs that statement in one step, with everything it calls: on a <code>for</code> line, the whole loop.
        On a line of its own it does the same for the statement below. To skip more than one, close it with <code>// heapstr: end</code>, and everything in between is one step.
        In Python write <code># heapstr: skip</code>. When <code>main</code> only prepares things in skipped lines and then calls <code>solve</code>, the recording starts at <code>solve</code>.
      </p>
      <p className="drawn-also">
        <code>// heapstr: skip power</code> runs <code>power</code>, and whatever it calls, without stepping inside: the line that calls it is one step, with its result.
        Name several functions after <code>skip</code> to skip them all. Operators you write, such as <code>operator+</code> or <code>operator&lt;</code>, always run this way, and so do <code>constexpr</code> functions.
      </p>
      <p className="drawn-also">The calls in progress show the values each call was made with, every argument in its place. A list or an object shows as <code>…</code>.</p>
      <h3>Not drawn</h3>
      <ul>{NOT.map(n => <li key={n}>{n}</li>)}</ul>
    </div>
  )
}
