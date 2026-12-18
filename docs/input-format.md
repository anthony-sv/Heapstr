# The input format and constraints

The input format tells Heapstr how to read a test. With it, a test can be drawn on the board, tests are checked against it, and new inputs are made for test generation and stress testing. Heapstr guesses the format from the samples, and you can change it under **Constraints**. The same reference is in the app: **Help → Input format**, or **Reference** next to the format box.

Write one line of the format for each part of the input. Line breaks in the input don't matter, since values are read in order. Anything after `//` is a comment.

| Write | For |
| --- | --- |
| `tests t:` | The number of test cases, then each case as the lines below. It has to come first. Any name works, such as `T`. |
| `n m` | Numbers on one line, each with its own name. |
| `a[n]` | n numbers on one line. The size can be a number or a formula, such as `a[n-1]` or `a[2*n]`. |
| `perm p[n]` | An order of the numbers 1 to n. |
| `a[n][m]` | n lines of m numbers. |
| `rows q: l r` | q lines, each with l and r. Use it for queries, segments and points. |
| `str s[n] a-z` | A word of n letters. Leave out `[n]` when its length is not given, and the letters for a to z. |
| `grid g[n][m] .#` | n lines of m characters. Leave out the characters for `.` and `#`. |
| `tree n` | n − 1 lines, each joining two nodes. Add `w` for a weight on each: `tree n w`. |
| `graph n m` | m lines, each joining two of n nodes. Add `connected`, or `w` for weights: `graph n m connected w`. |
| `digraph n m` | The same, with one-way edges. |
| `parents p[n]` | The parent of each node from 2 to n, on one line. |

For example, a problem with test cases, each giving n, m and k, then n numbers, then a weighted graph:

```
tests t:
n m k
a[n]
graph n m w
```

## Letters in a string or grid

| Write | Means |
| --- | --- |
| `ab` | only a and b |
| `a-z` | lowercase letters; `A-Z` for uppercase, `0-9` for digits |
| `a-zA-Z0-9` | ranges together |
| `[a-c]` | a, b and c, written the way a regex would |
| `01` | a binary string |
| `()` | brackets; any characters can be listed |

Only the letters can be set. A pattern such as balanced brackets, or a word that is a palindrome, needs your own generator.

## What the constraints say

Paste them as the statement has them. Heapstr uses them to make inputs and to estimate how fast a solution has to be.

| Write | What it does |
| --- | --- |
| `1 ≤ n ≤ 2·10^5` | The range of n. `10^5`, `2·10^5`, `2e5`, and `105` copied from a page that lost its superscript, all work. |
| `1 ≤ n, m ≤ 100` | One range for several names. |
| `1 ≤ a_i ≤ 10^9` | The range of each value in a. `b_{ij}` is each value in the grid b. |
| `1 ≤ \|s\| ≤ 100` | The length of the string s, when the input doesn't give it. |
| `1 ≤ l ≤ r ≤ n` | Each l is at most its r, and both are at most n. |
| `u ≠ v` | The two values on a line differ. |
| `n·m ≤ 10^6` | A limit on a product. Inputs shrink their sizes to keep it. |
| `the sum of n over all test cases does not exceed 2·10^5` | The sizes of all cases share this limit, so the largest inputs split it. |
| `n is even` | Made inputs only use even n. Also: `n is odd`, `all a_i are even`, `an even positive integer n`. |

## When this is not enough

Choose **My generator** under Constraints and write a program that is given a seed and a size and prints one input. It is used for **Generate** and for stress testing.
