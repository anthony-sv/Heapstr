# What step-through draws

**Step through** records a C++, Python or C# program on a small input and draws its variables after every line. It goes by each variable's type, and for some drawings by its name too. This page lists every rule. The same list is in the app under Help → **What step-through draws**. The **?** button next to **Put on board** opens it, together with what the hints in your code say.

## Hints

When a guess is wrong, or a name gives nothing away, a comment anywhere in the code settles it:

```cpp
vector<int> boss(n);   // heapstr: boss union-find
int flags = 0;         // heapstr: flags bits 10
// heapstr: x y window over a; k into b
```

```python
heap = []  # heapstr: heap min-heap
```

C# takes the same `//` comments as C++.

Write the names first, then what they are. Words like *is*, *a*, *has* and *over* can go in between, so `heapstr: p is a union-find` reads as well as `heapstr: p union-find`. Put several hints in one comment with `;` between them. `plain` stops every guess for a variable: `// heapstr: g plain`. Help shows any hint it couldn't read.

## Skipping code

`skip` on its own runs code in one step, with everything it calls:

```cpp
build(n);                      // heapstr: skip
for (int i = 2; i < N; i++) {  // heapstr: skip
    ...
}

// heapstr: skip
sort(a.begin(), a.end());
fact[0] = 1;
for (int i = 1; i < N; i++) fact[i] = fact[i - 1] * i % MOD;
// heapstr: end
```

- At the end of a line, it skips the statement that starts there: a loop with its whole body, or an `if` with its `else`.
- On a line of its own, it skips the statement below.
- Closed with `// heapstr: end`, it skips everything in between.

In Python write `# heapstr: skip` and `# heapstr: end`. The skipped lines light up together as one step, which shows the values they left. When `main` only prepares things in skipped lines and then calls `solve`, the recording starts at `solve`.

With function names after it, `skip` is about those functions: `// heapstr: skip power` runs `power`, and whatever it calls, without stepping inside it. The line that calls it is one step, with its result. Operators you write yourself, such as `operator+` for a modular number or `operator<` for sorting, always run this way, like the standard library's, and so do `constexpr` functions.

## The drawings

| Drawn as | When | Hint that forces it |
| --- | --- | --- |
| Array | `vector`, array, `deque`, Python list, C# array or `List`; a string once an index points into it | always |
| Pointer into an array | an `int` used as its index (`a[i]`, `a[l++]`), an iterator, or what `lower_bound`, `upper_bound` or `bisect` returns | `i j into a` |
| Window, with size and sum | two pointers into one array named `l`/`r`, `lo`/`hi`, `left`/`right`, `i`/`j`, `L`/`R`, `s`/`e`, `start`/`end` or `from`/`to`; a right end one past the last value is a half-open window | `x y window over a` |
| Grid | a vector of vectors, a 2D array, a list of lists, a C# `int[,]` or `int[][]` | always |
| Graph | neighbour lists named `g`, `adj`, `graph`, `tree`, `children` or `nei`, or rows of different lengths | `e graph` |
| Sorted set, with iterators | `set` and `multiset` in C++, `SortedSet` in C#; iterators into a C++ set point at their value, `end()` included | always |
| Red-black tree | the same sets, as GCC or .NET keeps them: press **As a tree** above the set | `s tree` |
| Heap, as a tree | `priority_queue`; a Python list given to `heapq`; a C# `PriorityQueue`, with four children to a place as .NET keeps it | `h min-heap`, `h max-heap` or `h heap` |
| Union-find, as its forest | a list named `p`, `par`, `parent`, `fa`, `link`, `leader`, `root`, `uf`, `dsu` or `rep` that held `p[i] = i` at some step, as union-find starts | `p union-find` |
| Bitmask, as bits | a whole number named `mask`, `msk`, `bits`, `subset`, `sub`, `state`, `used`, `vis`, `taken` or `chosen`, or ending in `mask`; as many bits as its largest value needs, or `n` | `mask bits 12` |
| Map | `map`, `unordered_map`, Python `dict`, C# `Dictionary` and `SortedDictionary`: keys above their values | always |
| Value | anything else that prints as a value: numbers, strings, pairs and tuples, structs; a C# record, struct or class shows each of its fields | always |

The red-black tree is read from the program itself, so its shape and colours are exactly GCC's, or for C# exactly .NET's. A board set's **Tree** replays its inserts and erases through the same algorithm as GCC's `std::set`, checked against GCC 14, so a C# set put on the board can come out in a different shape: .NET balances its tree another way.

A union-find array that never joins anything to 0, and has one more place than `n`, is taken to count from 1, and place 0 is left out.

When `main` only reads the input and calls another function, such as `solve` for each test, the recording is about that function. A `main` that computes things itself is shown too. The steps that only read the input are skipped. Reading stops counting as reading once something is printed, or more than four other lines run, between two reads, so a loop that reads a query and answers it is shown from the first query.

## What it prints

What the program has printed so far stays below the code, with the part this step printed highlighted. When `main` is left out of the recording and prints what `solve` returns, the print belongs to the last step of `solve`.

## Long runs

A recording holds 3,000 steps. When a run needs more, such as a factorial table or a sieve up to 10⁶ before the real work, Heapstr records it again with each loop shown for its first 10 rounds and its last round, which is often where the answer is decided. The rounds in between run in one step that says how many there were. To know which round is the last, the program runs once more. A loop written on one line gets no count and no last round, since its steps don't show where each round begins, and a loop inside the last round of another one that was cut short shows no last round of its own. Small inputs are recorded in full, every round.

The calls in progress show the values each call was made with, so `power(2, 1000000000)` stays that way while `b` is halved inside it. Every argument keeps its place, written as the language writes it: text in quotes, and a list or an object as `…`.

## Not drawn

- `unordered_set`, Python sets and C# `HashSet` are plain rows, in the order they go through their values.
- A C# `Stack` and `Queue` are rows, the bottom of the stack first.
- Iterators into a `map` are not drawn.
- Raw pointers, functions and lambdas are left out, and so are C# `Span` and LINQ queries, which are only worked out when used.
- A container too big to draw shows only how many values it holds.
