import type { CompileSettings } from './types.ts'

// The C++ standard library as contests use it. Every example is compiled and run by test/stl.test.ts, and every form is
// compiled with the oldest standard it says it works with, so what is written here is what really happens.

export type Std = CompileSettings['std']
/** A container the code can hold, or `seq` for what has a begin() you can index from. */
export type Kind = 'vector' | 'string' | 'array' | 'deque' | 'set' | 'multiset' | 'map' | 'multimap' | 'unordered_set' | 'unordered_map' | 'priority_queue' | 'queue' | 'stack' | 'bitset' | 'list' | 'tree'
export type Member = [call: string, cost: string, about: string, std?: Std]
export type Entry = {
  name: string
  group: string
  cost: string
  about: string
  /** the ranges form, and the standard it needs when that isn't C++20 */
  r?: string; rs?: Std
  /** the form that works in C++17, unless `cs` says otherwise */
  c?: string; cs?: Std
  /** what to call instead on containers that have their own */
  own?: Partial<Record<Kind, string>>
  /** what the answer is called when it is put on a line of its own; `if` asks a question */
  res?: string
  ex: string
  out: string
  trap?: string
  /** other words people look for it by */
  find?: string
  /** headers <bits/stdc++.h> doesn't have */
  needs?: string[]
  /** only containers */
  kind?: Kind; members?: Member[]; /** what makes iterators and references to it useless */ breaks?: string; /** ways to declare it */ more?: [code: string, about: string][]
}

const TREE = ['set', 'multiset', 'map', 'multimap'] as const, HASH = ['unordered_set', 'unordered_map'] as const
const on = (kinds: readonly Kind[], code: (v: string) => string) => Object.fromEntries(kinds.map(k => [k, code(k.includes('map') ? 'm' : 's')])) as Partial<Record<Kind, string>>
const SORTED = 'The elements have to be sorted the same way you search them.'

const algorithms: Entry[] = [
  // ---- searching sorted data ----
  { name: 'lower_bound', group: 'Search sorted data', cost: 'O(log n)', about: 'The first element that is not less than x, so the first >= x. The end if there is none.', r: 'ranges::lower_bound(v, x)', c: 'lower_bound(v.begin(), v.end(), x)', own: on(TREE, s => `${s}.lower_bound(x)`), res: 'it', ex: 'vector v{1, 3, 5, 5, 8};\nranges::lower_bound(v, 5) - v.begin()', out: '2', trap: `${SORTED} On a set or map use its own lower_bound: this one takes O(n) steps there.`, find: 'first greater or equal at least >= binary search ceil index' },
  { name: 'upper_bound', group: 'Search sorted data', cost: 'O(log n)', about: 'The first element greater than x. One step back from it is the last element <= x.', r: 'ranges::upper_bound(v, x)', c: 'upper_bound(v.begin(), v.end(), x)', own: on(TREE, s => `${s}.upper_bound(x)`), res: 'it', ex: 'vector v{1, 3, 5, 5, 8};\nranges::upper_bound(v, 5) - v.begin()', out: '4', trap: `${SORTED} On a set or map use its own upper_bound: this one takes O(n) steps there.`, find: 'first greater than bigger > last less or equal <= floor binary search' },
  { name: 'equal_range', group: 'Search sorted data', cost: 'O(log n)', about: 'Every element equal to x, as a begin and an end. Its size is how many there are.', r: 'ranges::equal_range(v, x)', c: 'equal_range(v.begin(), v.end(), x)', own: on(TREE, s => `${s}.equal_range(x)`), res: 'range', ex: 'vector v{1, 3, 5, 5, 8};\nranges::equal_range(v, 5).size()', out: '2', trap: SORTED, find: 'count occurrences sorted' },
  { name: 'binary_search', group: 'Search sorted data', cost: 'O(log n)', about: 'Is x in there? It only says yes or no. Use lower_bound when you need the place.', r: 'ranges::binary_search(v, x)', c: 'binary_search(v.begin(), v.end(), x)', res: 'if', ex: 'vector v{1, 3, 5, 8};\nranges::binary_search(v, 5)', out: 'true', trap: SORTED, find: 'exists contains sorted' },
  { name: 'partition_point', group: 'Search sorted data', cost: 'O(log n)', about: 'Binary search on a condition: the first element for which it stops being true. With views::iota it searches the answer itself.', r: 'ranges::partition_point(v, pred)', c: 'partition_point(v.begin(), v.end(), pred)', res: 'it', ex: '// the largest k with k * k <= 50\nauto it = ranges::partition_point(views::iota(0, 1000), [](int k) { return k * k <= 50; });\n*it - 1', out: '7', trap: 'The condition has to be true for a first part and false for all the rest.', find: 'binary search the answer monotone predicate' },
  { name: 'includes', group: 'Search sorted data', cost: 'O(n + m)', about: 'Does v have everything in w? Repeated elements count.', r: 'ranges::includes(v, w)', c: 'includes(v.begin(), v.end(), w.begin(), w.end())', res: 'if', ex: 'vector v{1, 2, 3, 5}, w{2, 5};\nranges::includes(v, w)', out: 'true', trap: 'Both have to be sorted.', find: 'subset' },

  // ---- order ----
  { name: 'sort', group: 'Put in order', cost: 'O(n log n)', about: 'Smallest first. For largest first give greater{}, and to sort by a field give a projection: ranges::sort(v, {}, &P::y).', r: 'ranges::sort(v)', c: 'sort(v.begin(), v.end())', ex: 'vector v{5, 2, 8, 1};\nranges::sort(v, greater{});\nv', out: '[8, 5, 2, 1]', trap: 'A comparison of your own must say false for equal elements. With <= instead of < it can read outside the array and crash.', find: 'order ascending descending arrange by key comparator' },
  { name: 'stable_sort', group: 'Put in order', cost: 'O(n log n)', about: 'Like sort, and equal elements stay in the order they were in.', r: 'ranges::stable_sort(v, cmp)', c: 'stable_sort(v.begin(), v.end(), cmp)', ex: 'vector v{31, 21, 20, 10};\nranges::stable_sort(v, {}, [](int e) { return e / 10; });\nv', out: '[10, 21, 20, 31]', find: 'keep order ties' },
  { name: 'nth_element', group: 'Put in order', cost: 'O(n)', about: 'Puts the element that belongs at place k there, with nothing larger before it and nothing smaller after it. The fast way to a median or to the k smallest.', r: 'ranges::nth_element(v, v.begin() + k)', c: 'nth_element(v.begin(), v.begin() + k, v.end())', ex: 'vector v{5, 2, 8, 1, 9};\nranges::nth_element(v, v.begin() + 2);\nv[2]', out: '5', trap: 'The two sides are in no particular order.', find: 'kth smallest largest median quickselect' },
  { name: 'partial_sort', group: 'Put in order', cost: 'O(n log k)', about: 'Only the first k places are sorted, with the k smallest. The rest is in no particular order.', r: 'ranges::partial_sort(v, v.begin() + k)', c: 'partial_sort(v.begin(), v.begin() + k, v.end())', ex: 'vector v{5, 2, 8, 1, 9};\nranges::partial_sort(v, v.begin() + 2);\npair(v[0], v[1])', out: '(1, 2)', find: 'top k smallest' },
  { name: 'reverse', group: 'Put in order', cost: 'O(n)', about: 'Back to front.', r: 'ranges::reverse(v)', c: 'reverse(v.begin(), v.end())', ex: 'vector v{1, 2, 3};\nranges::reverse(v);\nv', out: '[3, 2, 1]', find: 'backwards flip' },
  { name: 'rotate', group: 'Put in order', cost: 'O(n)', about: 'Turns the elements around until the one at place k is first.', r: 'ranges::rotate(v, v.begin() + k)', c: 'rotate(v.begin(), v.begin() + k, v.end())', ex: 'vector v{1, 2, 3, 4, 5};\nranges::rotate(v, v.begin() + 2);\nv', out: '[3, 4, 5, 1, 2]', trap: 'To turn right by k, rotate at v.size() - k.', find: 'shift cyclic left right move' },
  { name: 'next_permutation', group: 'Put in order', cost: 'O(n)', about: 'The next arrangement in dictionary order. After the last one it goes back to the first and says false.', r: 'ranges::next_permutation(v)', c: 'next_permutation(v.begin(), v.end())', ex: 'vector v{1, 2, 4, 3};\nranges::next_permutation(v);\nv', out: '[1, 3, 2, 4]', trap: 'Start from sorted elements to see them all. The ranges form gives a struct, so a loop needs .found.', find: 'permutations all orders brute force' },
  { name: 'prev_permutation', group: 'Put in order', cost: 'O(n)', about: 'The arrangement before this one in dictionary order.', r: 'ranges::prev_permutation(v)', c: 'prev_permutation(v.begin(), v.end())', ex: 'vector v{1, 3, 2};\nranges::prev_permutation(v);\nv', out: '[1, 2, 3]', find: 'permutations' },
  { name: 'partition', group: 'Put in order', cost: 'O(n)', about: 'Elements that pass go first. The classic form gives where the others begin.', r: 'ranges::partition(v, pred)', c: 'partition(v.begin(), v.end(), pred)', ex: 'vector v{1, 2, 3, 4, 5};\npartition(v.begin(), v.end(), [](int e) { return e % 2 == 0; }) - v.begin()', out: '2', trap: 'Order is lost. stable_partition keeps it.', find: 'split separate group' },
  { name: 'stable_partition', group: 'Put in order', cost: 'O(n)', about: 'Elements that pass go first, and both parts keep their order.', r: 'ranges::stable_partition(v, pred)', c: 'stable_partition(v.begin(), v.end(), pred)', ex: 'vector v{1, 2, 3, 4, 5};\nranges::stable_partition(v, [](int e) { return e % 2 == 0; });\nv', out: '[2, 4, 1, 3, 5]', find: 'split separate group keep order' },
  { name: 'is_sorted', group: 'Put in order', cost: 'O(n)', about: 'Is it already in ascending order? Equal neighbours are fine.', r: 'ranges::is_sorted(v)', c: 'is_sorted(v.begin(), v.end())', res: 'if', ex: 'vector v{1, 2, 2, 5};\nranges::is_sorted(v)', out: 'true', find: 'check ascending increasing' },
  { name: 'shuffle', group: 'Put in order', cost: 'O(n)', about: 'A random order, from a random engine you give it.', r: 'ranges::shuffle(v, rng)', c: 'shuffle(v.begin(), v.end(), rng)', ex: 'mt19937 rng(7);\nvector v{1, 2, 3, 4};\nranges::shuffle(v, rng);\nranges::is_permutation(v, vector{4, 3, 2, 1})', out: 'true', trap: 'random_shuffle is gone since C++17. Declare the engine once: see mt19937_64.', find: 'random permutation' },

  // ---- find ----
  { name: 'find', group: 'Find and count', cost: 'O(n)', about: 'The first element equal to x, or the end.', r: 'ranges::find(v, x)', c: 'find(v.begin(), v.end(), x)', own: { ...on([...TREE, ...HASH], s => `${s}.find(x)`), string: 'str.find(x)' }, res: 'it', ex: 'vector v{4, 8, 15, 8};\nranges::find(v, 8) - v.begin()', out: '1', trap: "Compare with v.end() before you use it. A set's own find takes O(log n), and an unordered_set's O(1) on average.", find: 'search index of position' },
  { name: 'find_if', group: 'Find and count', cost: 'O(n)', about: 'The first element that passes, or the end.', r: 'ranges::find_if(v, pred)', c: 'find_if(v.begin(), v.end(), pred)', res: 'it', ex: 'vector v{1, 3, 6, 7};\nranges::find_if(v, [](int e) { return e % 2 == 0; }) - v.begin()', out: '2', find: 'search condition first' },
  { name: 'find_last', group: 'Find and count', cost: 'O(n)', about: 'The last element equal to x, together with everything after it.', r: 'ranges::find_last(v, x)', rs: '23', c: 'find(v.rbegin(), v.rend(), x)', res: 'last', ex: 'vector v{4, 8, 15, 8, 16};\nranges::find_last(v, 8).begin() - v.begin()', out: '3', trap: 'The classic form goes backwards, so it gives a reverse iterator.', find: 'rfind last index' },
  { name: 'adjacent_find', group: 'Find and count', cost: 'O(n)', about: 'The first of two equal neighbours. With a comparison, the first two neighbours that pass it.', r: 'ranges::adjacent_find(v)', c: 'adjacent_find(v.begin(), v.end())', res: 'it', ex: 'vector v{1, 4, 4, 6};\nranges::adjacent_find(v) - v.begin()', out: '1', find: 'duplicate neighbours equal consecutive' },
  { name: 'search', group: 'Find and count', cost: 'O(n m)', about: 'Where w appears inside v.', r: 'ranges::search(v, w)', c: 'search(v.begin(), v.end(), w.begin(), w.end())', res: 'it', ex: 'vector v{5, 1, 2, 3, 9}, w{1, 2, 3};\nranges::search(v, w).begin() - v.begin()', out: '1', trap: 'Long patterns need KMP or a Z function, which the Library has.', find: 'substring subarray pattern matching' },
  { name: 'contains', group: 'Find and count', cost: 'O(n)', about: 'Is x in there?', r: 'ranges::contains(v, x)', rs: '23', c: 'find(v.begin(), v.end(), x) != v.end()', own: on([...TREE, ...HASH], s => `${s}.count(x)`), res: 'if', ex: 'vector v{4, 8, 15};\nranges::contains(v, 15)', out: 'true', find: 'exists has in member' },
  { name: 'count', group: 'Find and count', cost: 'O(n)', about: 'How many elements equal x.', r: 'ranges::count(v, x)', c: 'count(v.begin(), v.end(), x)', own: on([...TREE, ...HASH], s => `${s}.count(x)`), res: 'cnt', ex: 'vector v{1, 2, 1, 3, 1};\nranges::count(v, 1)', out: '3', trap: "A multiset's own count takes O(log n + how many there are).", find: 'occurrences frequency how many' },
  { name: 'count_if', group: 'Find and count', cost: 'O(n)', about: 'How many elements pass.', r: 'ranges::count_if(v, pred)', c: 'count_if(v.begin(), v.end(), pred)', res: 'cnt', ex: 'vector v{1, 2, 4, 7};\nranges::count_if(v, [](int e) { return e % 2 == 0; })', out: '2', find: 'how many condition' },
  { name: 'all_of', group: 'Find and count', cost: 'O(n)', about: 'Do all elements pass? True when there are none.', r: 'ranges::all_of(v, pred)', c: 'all_of(v.begin(), v.end(), pred)', res: 'if', ex: 'vector v{2, 4, 6};\nranges::all_of(v, [](int e) { return e % 2 == 0; })', out: 'true', find: 'every' },
  { name: 'any_of', group: 'Find and count', cost: 'O(n)', about: 'Does at least one pass? It stops at the first.', r: 'ranges::any_of(v, pred)', c: 'any_of(v.begin(), v.end(), pred)', res: 'if', ex: 'vector v{1, 3, 4};\nranges::any_of(v, [](int e) { return e % 2 == 0; })', out: 'true', find: 'some exists' },
  { name: 'none_of', group: 'Find and count', cost: 'O(n)', about: 'Does no element pass?', r: 'ranges::none_of(v, pred)', c: 'none_of(v.begin(), v.end(), pred)', res: 'if', ex: 'vector v{1, 3, 5};\nranges::none_of(v, [](int e) { return e % 2 == 0; })', out: 'true', find: 'no' },
  { name: 'mismatch', group: 'Find and count', cost: 'O(n)', about: 'The first place where two ranges differ. For two strings, the length of their common start.', r: 'ranges::mismatch(v, w)', c: 'mismatch(v.begin(), v.end(), w.begin(), w.end())', res: 'diff', ex: 'string v = "contest", w = "content";\nranges::mismatch(v, w).in1 - v.begin()', out: '5', find: 'common prefix lcp differ' },
  { name: 'equal', group: 'Find and count', cost: 'O(n)', about: 'Same length and same elements. Two vectors can simply use ==.', r: 'ranges::equal(v, w)', c: 'equal(v.begin(), v.end(), w.begin(), w.end())', res: 'if', ex: 'string s = "level";\nranges::equal(s, s | views::reverse)', out: 'true', find: 'same palindrome compare' },
  { name: 'is_permutation', group: 'Find and count', cost: 'O(n²)', about: 'The same elements in any order?', r: 'ranges::is_permutation(v, w)', c: 'is_permutation(v.begin(), v.end(), w.begin(), w.end())', res: 'if', ex: 'vector v{1, 2, 3, 3}, w{3, 1, 3, 2};\nranges::is_permutation(v, w)', out: 'true', trap: 'Too slow for large n. Sort both and compare instead.', find: 'anagram same elements' },

  // ---- smallest, largest ----
  { name: 'min', group: 'Smallest and largest', cost: 'O(1), O(n) for a range', about: 'The smaller of two values, or the smallest of a list or range.', r: 'ranges::min(v)', c: 'min(a, b)', res: 'low', ex: 'long long a = 7;\nmin({a, 3LL, 9LL})', out: '3', trap: "Both need the same type: min(x, 0) doesn't compile when x is a long long. Write min(x, 0LL) or min<long long>(x, 0). A range must not be empty.", find: 'smallest minimum lowest' },
  { name: 'max', group: 'Smallest and largest', cost: 'O(1), O(n) for a range', about: 'The larger of two values, or the largest of a list or range.', r: 'ranges::max(v)', c: 'max(a, b)', res: 'high', ex: 'vector v{4, 9, 2};\nranges::max(v)', out: '9', trap: "Both need the same type: max(x, 0) doesn't compile when x is a long long, and max(ans, (int)v.size()) needs the cast. A range must not be empty.", find: 'largest maximum biggest greatest' },
  { name: 'min_element', group: 'Smallest and largest', cost: 'O(n)', about: 'Where the smallest element is. The first one, if there are several.', r: 'ranges::min_element(v)', c: 'min_element(v.begin(), v.end())', res: 'it', ex: 'vector v{7, 2, 9, 2};\nranges::min_element(v) - v.begin()', out: '1', trap: 'It gives a place, not a value: write *it. On an empty range that is the end.', find: 'argmin smallest index minimum' },
  { name: 'max_element', group: 'Smallest and largest', cost: 'O(n)', about: 'Where the largest element is. The first one, if there are several.', r: 'ranges::max_element(v)', c: 'max_element(v.begin(), v.end())', res: 'it', ex: 'vector v{7, 9, 2, 9};\nranges::max_element(v) - v.begin()', out: '1', trap: 'It gives a place, not a value: write *it. On an empty range that is the end.', find: 'argmax largest index maximum' },
  { name: 'minmax_element', group: 'Smallest and largest', cost: 'O(n)', about: 'Where the smallest and the largest are, in one pass.', r: 'ranges::minmax_element(v)', c: 'minmax_element(v.begin(), v.end())', res: '[lo, hi]', ex: 'vector v{7, 2, 9};\nauto [lo, hi] = ranges::minmax_element(v);\n*hi - *lo', out: '7', trap: 'Of several largest it gives the last, unlike max_element.', find: 'smallest largest both range spread' },
  { name: 'clamp', group: 'Smallest and largest', cost: 'O(1)', about: 'x, but never below l or above r.', c: 'clamp(x, l, r)', res: 'y', ex: 'clamp(42, 0, 10)', out: '10', trap: 'All three need the same type, and l must not be above r.', find: 'limit bound between' },

  // ---- change ----
  { name: 'unique', group: 'Change and copy', cost: 'O(n)', about: 'Drops repeated neighbours. It only moves elements, so erase what is left over at the end.', r: 'v.erase(ranges::unique(v).begin(), v.end())', c: 'v.erase(unique(v.begin(), v.end()), v.end())', ex: 'vector v{3, 1, 3, 1, 2};\nranges::sort(v);\nv.erase(ranges::unique(v).begin(), v.end());\nv', out: '[1, 2, 3]', trap: 'Only neighbours are compared: sort first to drop every duplicate.', find: 'remove duplicates distinct dedupe compress' },
  { name: 'erase_if', group: 'Change and copy', cost: 'O(n)', about: 'Deletes every element that passes, from any container. erase(v, x) deletes a value.', c: 'erase_if(v, pred)', cs: '20', ex: 'vector v{1, 2, 3, 4};\nerase_if(v, [](int e) { return e % 2 == 0; });\nv', out: '[1, 3]', find: 'remove delete filter condition' },
  { name: 'remove_if', group: 'Change and copy', cost: 'O(n)', about: "Moves the elements that stay to the front. It can't shrink the vector, so erase the rest.", r: 'v.erase(ranges::remove_if(v, pred).begin(), v.end())', c: 'v.erase(remove_if(v.begin(), v.end(), pred), v.end())', ex: 'vector v{1, 2, 3, 4};\nv.erase(ranges::remove_if(v, [](int e) { return e % 2 == 0; }).begin(), v.end());\nv', out: '[1, 3]', trap: 'Without the erase, the vector keeps its old size with leftovers at the end.', find: 'delete filter erase' },
  { name: 'fill', group: 'Change and copy', cost: 'O(n)', about: 'Every element becomes x.', r: 'ranges::fill(v, x)', c: 'fill(v.begin(), v.end(), x)', ex: 'int a[4];\nranges::fill(a, 7);\nvector(a, a + 4)', out: '[7, 7, 7, 7]', trap: 'Safer than memset, which sets bytes: that only works for 0 and -1, and 0x3f as a large number.', find: 'set all memset reset assign' },
  { name: 'iota', group: 'Change and copy', cost: 'O(n)', about: 'Counts up from x: x, x + 1, x + 2 and so on.', r: 'ranges::iota(v, x)', rs: '23', c: 'iota(v.begin(), v.end(), x)', ex: 'vector<int> p(4);\niota(p.begin(), p.end(), 0);\np', out: '[0, 1, 2, 3]', find: 'range 0 1 2 identity indices permutation dsu parent' },
  { name: 'transform', group: 'Change and copy', cost: 'O(n)', about: 'Puts the result of a function for every element somewhere, here back in place.', r: 'ranges::transform(v, v.begin(), fn)', c: 'transform(v.begin(), v.end(), v.begin(), fn)', ex: 'string s = "abc";\nranges::transform(s, s.begin(), ::toupper);\ns', out: 'ABC', find: 'map apply each uppercase lowercase' },
  { name: 'replace', group: 'Change and copy', cost: 'O(n)', about: 'Every a becomes b.', r: 'ranges::replace(v, a, b)', c: 'replace(v.begin(), v.end(), a, b)', ex: 'vector v{1, 0, 3, 0};\nranges::replace(v, 0, 9);\nv', out: '[1, 9, 3, 9]', find: 'substitute change' },
  { name: 'copy_if', group: 'Change and copy', cost: 'O(n)', about: 'Adds the elements that pass to another vector.', r: 'ranges::copy_if(v, back_inserter(out), pred)', c: 'copy_if(v.begin(), v.end(), back_inserter(out), pred)', ex: 'vector v{1, 2, 3, 4};\nvector<int> out;\nranges::copy_if(v, back_inserter(out), [](int e) { return e % 2 == 0; });\nout', out: '[2, 4]', find: 'filter select' },
  { name: 'swap', group: 'Change and copy', cost: 'O(1)', about: 'Exchanges two values. Whole containers swap in O(1) too, which makes small-to-large merging fast.', c: 'swap(a, b)', ex: 'vector a{1, 2, 3}, b{4};\nswap(a, b);\na', out: '[4]', trap: 'An array<T, N> and a plain array swap in O(N).', find: 'exchange small to large' },
  { name: 'exchange', group: 'Change and copy', cost: 'O(1)', about: 'Gives a new value to a and returns the old one.', c: 'exchange(a, b)', ex: 'int a = 1, b = 10;\nint old = exchange(a, b);\npair(old, a)', out: '(1, 10)', find: 'replace old value' },

  // ---- merge ----
  { name: 'merge', group: 'Combine sorted data', cost: 'O(n + m)', about: 'Two sorted ranges become one, with duplicates.', r: 'ranges::merge(v, w, back_inserter(out))', c: 'merge(v.begin(), v.end(), w.begin(), w.end(), back_inserter(out))', ex: 'vector v{1, 4, 6}, w{2, 4};\nvector<int> out;\nranges::merge(v, w, back_inserter(out));\nout', out: '[1, 2, 4, 4, 6]', trap: 'Both have to be sorted.', find: 'join combine' },
  { name: 'inplace_merge', group: 'Combine sorted data', cost: 'O(n)', about: 'Two sorted parts next to each other become one, where the second begins at k. The heart of merge sort and of many divide and conquer solutions.', r: 'ranges::inplace_merge(v, v.begin() + k)', c: 'inplace_merge(v.begin(), v.begin() + k, v.end())', ex: 'vector v{1, 4, 8, 2, 3};\nranges::inplace_merge(v, v.begin() + 3);\nv', out: '[1, 2, 3, 4, 8]', find: 'divide conquer cdq merge sort' },
  { name: 'set_intersection', group: 'Combine sorted data', cost: 'O(n + m)', about: 'What is in both.', r: 'ranges::set_intersection(v, w, back_inserter(out))', c: 'set_intersection(v.begin(), v.end(), w.begin(), w.end(), back_inserter(out))', ex: 'vector v{1, 4, 6, 9}, w{2, 4, 9};\nvector<int> out;\nranges::set_intersection(v, w, back_inserter(out));\nout', out: '[4, 9]', trap: 'Both have to be sorted. It works on sorted vectors, not only on sets.', find: 'common both and' },
  { name: 'set_union', group: 'Combine sorted data', cost: 'O(n + m)', about: 'What is in either, once.', r: 'ranges::set_union(v, w, back_inserter(out))', c: 'set_union(v.begin(), v.end(), w.begin(), w.end(), back_inserter(out))', ex: 'vector v{1, 4, 6}, w{2, 4};\nvector<int> out;\nranges::set_union(v, w, back_inserter(out));\nout', out: '[1, 2, 4, 6]', trap: 'Both have to be sorted.', find: 'either or' },
  { name: 'set_difference', group: 'Combine sorted data', cost: 'O(n + m)', about: 'What is in v and not in w.', r: 'ranges::set_difference(v, w, back_inserter(out))', c: 'set_difference(v.begin(), v.end(), w.begin(), w.end(), back_inserter(out))', ex: 'vector v{1, 4, 6, 9}, w{2, 4, 9};\nvector<int> out;\nranges::set_difference(v, w, back_inserter(out));\nout', out: '[1, 6]', trap: 'Both have to be sorted.', find: 'minus without except' },

  // ---- sums ----
  { name: 'accumulate', group: 'Sums and numbers', cost: 'O(n)', about: 'The sum, or any other combination from left to right.', r: 'ranges::fold_left(v, 0LL, plus{})', rs: '23', c: 'accumulate(v.begin(), v.end(), 0LL)', res: 'sum', ex: 'vector v{2000000000, 2000000000};\naccumulate(v.begin(), v.end(), 0LL)', out: '4000000000', trap: 'The start value decides the type. With 0 instead of 0LL the sum is an int, and it overflows.', find: 'sum total add fold reduce product' },
  { name: 'fold_left', group: 'Sums and numbers', cost: 'O(n)', about: 'Combines everything from left to right, starting from x.', r: 'ranges::fold_left(v, x, plus{})', rs: '23', res: 'all', ex: 'vector v{1, 2, 3, 4};\nranges::fold_left(v, 1, multiplies{})', out: '24', trap: 'The type is that of start + element, so start from 0LL to sum ints safely.', find: 'sum product reduce accumulate' },
  { name: 'partial_sum', group: 'Sums and numbers', cost: 'O(n)', about: 'Prefix sums: each place gets the total up to and including it.', c: 'partial_sum(v.begin(), v.end(), out.begin())', ex: 'vector<long long> v{1, 2, 3, 4};\npartial_sum(v.begin(), v.end(), v.begin());\nv', out: '[1, 3, 6, 10]', trap: 'The type of v decides the type of the total, even when out holds long long. The output needs room: resize it first.', find: 'prefix sums cumulative running total' },
  { name: 'exclusive_scan', group: 'Sums and numbers', cost: 'O(n)', about: 'The total before each place, starting from x.', c: 'exclusive_scan(v.begin(), v.end(), out.begin(), 0LL)', ex: 'vector v{3, 1, 4};\nvector<long long> out(3);\nexclusive_scan(v.begin(), v.end(), out.begin(), 0LL);\nout', out: '[0, 3, 4]', trap: 'The start value decides the type of the total.', find: 'prefix sums offsets before' },
  { name: 'adjacent_difference', group: 'Sums and numbers', cost: 'O(n)', about: 'Each element minus the one before it. partial_sum undoes it.', c: 'adjacent_difference(v.begin(), v.end(), out.begin())', ex: 'vector v{1, 4, 9, 16};\nadjacent_difference(v.begin(), v.end(), v.begin());\nv', out: '[1, 3, 5, 7]', find: 'difference array delta' },
  { name: 'inner_product', group: 'Sums and numbers', cost: 'O(n)', about: 'Multiplies pairs and adds them up.', c: 'inner_product(v.begin(), v.end(), w.begin(), 0LL)', res: 'dot', ex: 'vector v{1, 2, 3}, w{4, 5, 6};\ninner_product(v.begin(), v.end(), w.begin(), 0LL)', out: '32', trap: 'Two ints are multiplied as ints before they are added, so large ones overflow even with 0LL.', find: 'dot product' },
  { name: 'gcd', group: 'Sums and numbers', cost: 'O(log min(a, b))', about: 'The greatest common divisor, never negative. gcd(0, x) is x.', c: 'gcd(a, b)', res: 'g', ex: 'vector v{12, 18, 30};\naccumulate(v.begin(), v.end(), 0, [](int a, int b) { return gcd(a, b); })', out: '6', find: 'greatest common divisor hcf euclid' },
  { name: 'lcm', group: 'Sums and numbers', cost: 'O(log min(a, b))', about: 'The least common multiple.', c: 'lcm(a, b)', res: 'mult', ex: 'lcm(4LL, 6LL)', out: '12', trap: "It overflows without a warning. The type comes from the arguments, so pass long long, and check a / gcd(a, b) > limit / b first when it can get huge.", find: 'least common multiple' },
  { name: 'midpoint', group: 'Sums and numbers', cost: 'O(1)', about: 'Halfway between a and b, with no overflow. Rounds towards a.', c: 'midpoint(l, r)', cs: '20', res: 'mid', ex: 'midpoint(2000000000, 2100000000)', out: '2050000000', find: 'average middle binary search overflow' },
  { name: 'abs', group: 'Sums and numbers', cost: 'O(1)', about: 'Without its sign.', c: 'abs(x)', res: 'y', ex: 'abs(-5000000000LL)', out: '5000000000', trap: "std::abs works for long long. Without using namespace std, plain abs can be C's, which takes an int. abs(a - b) fails for unsigned values.", find: 'absolute value distance magnitude' },
  { name: 'numeric_limits', group: 'Sums and numbers', cost: 'O(1)', about: 'The largest and smallest value of a type. lowest() is the most negative one, also for double.', c: 'numeric_limits<long long>::max()', res: 'INF', ex: 'numeric_limits<long long>::max()', out: '9223372036854775807', trap: 'Adding anything to it overflows. As infinity for distances, 1e18 or LLONG_MAX / 4 is safer. For double, min() is the smallest positive number.', find: 'infinity INF int max min INT_MAX LLONG_MAX largest' },

  // ---- bits ----
  { name: 'popcount', group: 'Bits', cost: 'O(1)', about: 'How many bits are 1.', c: '__builtin_popcountll(x)', res: 'bits', ex: 'popcount(13u)', out: '3', trap: 'std::popcount needs an unsigned type, and __builtin_popcount only looks at 32 bits. The ll one takes anything.', find: 'count set bits ones hamming __builtin_popcount' },
  { name: 'countr_zero', group: 'Bits', cost: 'O(1)', about: 'How many zeros are at the end, which is the place of the lowest 1.', c: '__builtin_ctzll(x)', res: 'low', ex: 'countr_zero(40u)', out: '3', trap: 'std::countr_zero needs an unsigned type. The builtin is undefined for 0.', find: 'trailing zeros lowest set bit ctz __builtin_ctz power of two' },
  { name: 'countl_zero', group: 'Bits', cost: 'O(1)', about: 'How many zeros are in front of the highest 1.', c: '__builtin_clzll(x)', res: 'zeros', ex: 'countl_zero(1u)', out: '31', trap: 'It depends on the size of the type: 63 for 1 as a long long. The builtin is undefined for 0.', find: 'leading zeros clz __builtin_clz' },
  { name: '__lg', group: 'Bits', cost: 'O(1)', about: 'The place of the highest 1: log2 rounded down. For sparse tables and binary lifting.', c: '__lg(x)', res: 'lg', ex: '__lg(1000)', out: '9', trap: 'Undefined for 0. log2() on a double can be off by one for large numbers.', find: 'log2 logarithm highest bit floor msb' },
  { name: 'bit_width', group: 'Bits', cost: 'O(1)', about: 'How many bits it takes to write x. 0 for 0.', c: 'bit_width((unsigned long long)x)', cs: '20', res: 'bits', ex: 'bit_width(8u)', out: '4', trap: 'Needs an unsigned type.', find: 'length log2 number of bits' },
  { name: 'bit_ceil', group: 'Bits', cost: 'O(1)', about: 'The smallest power of two that is at least x. For the size of a segment tree.', c: 'bit_ceil((unsigned)x)', cs: '20', res: 'size', ex: 'bit_ceil(5u)', out: '8', trap: 'Needs an unsigned type.', find: 'next power of two round up' },
  { name: 'has_single_bit', group: 'Bits', cost: 'O(1)', about: 'Is it a power of two?', c: 'has_single_bit((unsigned long long)x)', cs: '20', res: 'if', ex: 'has_single_bit(64u)', out: 'true', trap: 'Needs an unsigned type.', find: 'power of two check' },

  // ---- views ----
  { name: 'views::iota', group: 'Lazy views', cost: 'O(1) to make', about: 'The numbers from l up to, but not including, r.', r: 'views::iota(l, r)', res: 'range', ex: 'views::iota(1, 6)', out: '[1, 2, 3, 4, 5]', trap: 'Both ends need the same type: views::iota(0, (int)v.size()).', find: 'range numbers loop count' },
  { name: 'views::reverse', group: 'Lazy views', cost: 'O(1) to make', about: 'Back to front, with nothing moved.', r: 'v | views::reverse', res: 'view', ex: 'vector v{1, 2, 3};\nv | views::reverse', out: '[3, 2, 1]', find: 'backwards loop' },
  { name: 'views::filter', group: 'Lazy views', cost: 'O(1) to make', about: 'Only the elements that pass, tested as you read.', r: 'v | views::filter(pred)', res: 'view', ex: 'vector v{1, 2, 3, 4};\nv | views::filter([](int e) { return e % 2 == 0; })', out: '[2, 4]', find: 'select condition' },
  { name: 'views::transform', group: 'Lazy views', cost: 'O(1) to make', about: 'A function applied as you read.', r: 'v | views::transform(fn)', res: 'view', ex: 'vector v{1, 2, 3};\nv | views::transform([](int e) { return e * e; })', out: '[1, 4, 9]', trap: 'The function runs again every time you read an element.', find: 'map apply' },
  { name: 'views::take', group: 'Lazy views', cost: 'O(1) to make', about: 'The first k, or fewer if there are not enough.', r: 'v | views::take(k)', res: 'view', ex: 'vector v{1, 2, 3, 4};\nv | views::take(2)', out: '[1, 2]', find: 'first prefix' },
  { name: 'views::drop', group: 'Lazy views', cost: 'O(1) to make', about: 'All but the first k.', r: 'v | views::drop(k)', res: 'view', ex: 'vector v{1, 2, 3, 4};\nv | views::drop(1)', out: '[2, 3, 4]', find: 'skip suffix' },
  { name: 'views::enumerate', group: 'Lazy views', cost: 'O(1) to make', about: 'Each element with its index: for (auto [i, e] : v | views::enumerate).', r: 'v | views::enumerate', rs: '23', res: 'view', ex: 'vector v{7, 8};\nv | views::enumerate', out: '[(0, 7), (1, 8)]', trap: 'The index is a long long, not a size_t.', find: 'index loop' },
  { name: 'views::zip', group: 'Lazy views', cost: 'O(1) to make', about: 'Walks through several ranges in step, and stops with the shortest. Sorting a zip sorts them together.', r: 'views::zip(v, w)', rs: '23', res: 'view', ex: 'vector v{3, 1, 2}, w{30, 10, 20};\nranges::sort(views::zip(v, w));\nw', out: '[10, 20, 30]', find: 'together parallel pairs sort two arrays' },
  { name: 'views::adjacent', group: 'Lazy views', cost: 'O(1) to make', about: 'Every element with its next: for (auto [p, q] : v | views::adjacent<2>).', r: 'v | views::adjacent<2>', rs: '23', res: 'view', ex: 'vector v{1, 2, 3};\nv | views::adjacent<2>', out: '[(1, 2), (2, 3)]', find: 'pairwise neighbours consecutive' },
  { name: 'views::slide', group: 'Lazy views', cost: 'O(1) to make', about: 'Windows of k elements, one step at a time.', r: 'v | views::slide(k)', rs: '23', res: 'view', ex: 'vector v{1, 2, 3, 4};\nv | views::slide(3)', out: '[[1, 2, 3], [2, 3, 4]]', find: 'sliding window subarrays' },
  { name: 'views::chunk', group: 'Lazy views', cost: 'O(1) to make', about: 'Groups of k elements. The last one can be shorter.', r: 'v | views::chunk(k)', rs: '23', res: 'view', ex: 'vector v{1, 2, 3, 4, 5};\nv | views::chunk(2)', out: '[[1, 2], [3, 4], [5]]', find: 'blocks groups split' },
  { name: 'views::chunk_by', group: 'Lazy views', cost: 'O(1) to make', about: 'A new group wherever two neighbours fail the test. With equal_to{} it is run-length encoding.', r: 'v | views::chunk_by(equal_to{})', rs: '23', res: 'view', ex: 'string s = "aaabcc";\ns | views::chunk_by(equal_to{}) | views::transform([](auto run) { return pair(run[0], ranges::ssize(run)); })', out: '[(a, 3), (b, 1), (c, 2)]', find: 'run length encoding runs groups rle consecutive equal' },
  { name: 'views::cartesian_product', group: 'Lazy views', cost: 'O(1) to make', about: 'Every combination, as one loop instead of two.', r: 'views::cartesian_product(v, w)', rs: '23', res: 'view', ex: 'vector v{1, 2}, w{7, 8};\nviews::cartesian_product(v, w)', out: '[(1, 7), (1, 8), (2, 7), (2, 8)]', find: 'nested loops pairs grid' },
  { name: 'ranges::to', group: 'Lazy views', cost: 'O(n)', about: 'Ends a pipeline: puts the elements in a container.', r: 'v | ranges::to<vector>()', rs: '23', res: 'made', ex: 'views::iota(0, 5) | views::transform([](int e) { return e * e; }) | ranges::to<vector>()', out: '[0, 1, 4, 9, 16]', trap: 'Needs GCC 14. Older judges can say C++23 and still not have it.', find: 'collect convert vector' },

  // ---- text, input, output, luck ----
  { name: 'to_string', group: 'Text, input and output', cost: 'O(length)', about: 'A number as text.', c: 'to_string(x)', res: 'str', ex: 'to_string(120) + "!"', out: '120!', trap: 'A double always gets six decimals.', find: 'number convert digits int to string' },
  { name: 'stoll', group: 'Text, input and output', cost: 'O(length)', about: 'Text as a long long. stoi gives an int, stod a double.', c: 'stoll(str)', res: 'num', ex: 'stoll("101", nullptr, 2)', out: '5', trap: "It throws when the text isn't a number or doesn't fit, which a judge shows as a runtime error.", find: 'parse string to int convert stoi number binary base' },
  { name: 'getline', group: 'Text, input and output', cost: 'O(length)', about: 'A whole line, spaces included.', c: 'getline(cin >> ws, str)', ex: 'istringstream cin("3\\nhello world\\n");\nint n; string s;\ncin >> n;\ngetline(cin >> ws, s);\ns', out: 'hello world', trap: 'After cin >> n the end of that line is still waiting, and a plain getline reads just that. ws skips it, along with spaces in front and empty lines.', find: 'read line spaces input' },
  { name: 'setprecision', group: 'Text, input and output', cost: 'O(1)', about: 'With fixed, that many digits after the point, for everything printed from then on.', c: 'cout << fixed << setprecision(10) << x', ex: 'ostringstream cout;\ncout << fixed << setprecision(3) << 2.0 / 3;\ncout.str()', out: '0.667', trap: 'Without fixed it counts all digits, and large numbers come out like 1e+09.', find: 'decimals print double digits precision fixed' },
  { name: 'mt19937_64', group: 'Text, input and output', cost: 'O(1) a number', about: "Good random numbers, 64 bits each. Seeded with the clock, so nobody can prepare a test against it. Declare it once, outside your functions.", c: 'mt19937_64 rng(chrono::steady_clock::now().time_since_epoch().count())', ex: 'mt19937_64 rng(7);\nlong long roll = uniform_int_distribution<long long>(1, 6)(rng);\n1 <= roll && roll <= 6', out: 'true', trap: 'rand() stops at 32767 on Windows judges.', find: 'random rand rng generator' },
  { name: 'uniform_int_distribution', group: 'Text, input and output', cost: 'O(1)', about: 'A random whole number from l to r, both included.', c: 'uniform_int_distribution<long long>(l, r)(rng)', res: 'num', ex: 'mt19937 rng(7);\nset<int> seen;\nfor (int i = 0; i < 100; i++) seen.insert(uniform_int_distribution(1, 3)(rng));\nseen', out: '[1, 2, 3]', find: 'random between rand' },
]

// ---- what each container can do ----

const SIZE: Member[] = [['v.size()', 'O(1)', 'How many elements. It is unsigned, so subtracting from it can wrap around.'], ['v.empty()', 'O(1)', 'Is there nothing in it?'], ['v.clear()', 'O(n)', 'Removes everything.']]
const sized = (v: string): Member[] => SIZE.map(([c, ...rest]) => [c.replace('v.', `${v}.`), ...rest] as Member)
const NOCLEAR = (v: string) => sized(v).slice(0, 2)
const LOOK = (v: string, cost: string): Member[] => [[`${v}.count(x)`, cost, 'How many there are. Used as a yes or no: if (s.count(x)).'], [`${v}.contains(x)`, cost, 'Is it in there?', '20'], [`${v}.find(x)`, cost, 'Where it is, or the end.']]
const BOUNDS = (v: string): Member[] => [[`${v}.lower_bound(x)`, 'O(log n)', 'The first element >= x, or the end.'], [`${v}.upper_bound(x)`, 'O(log n)', 'The first element > x, or the end.'], [`*${v}.begin()`, 'O(1)', 'The smallest.'], [`*${v}.rbegin()`, 'O(1)', 'The largest.']]
const SEQ = (v: string): Member[] => [[`${v}[i]`, 'O(1)', "The element at i. Nothing checks that it exists."], [`${v}.front()`, 'O(1)', 'The first.'], [`${v}.back()`, 'O(1)', 'The last.'], [`${v}.push_back(x)`, 'O(1)*', 'Adds x at the end.'], [`${v}.emplace_back(x)`, 'O(1)*', 'Adds an element made from the arguments: v.emplace_back(a, b) for a vector of pairs.'], [`${v}.pop_back()`, 'O(1)', 'Removes the last. It returns nothing, so read back() first.']]
const NODES = 'Only iterators to what you erase.'
const REHASH = 'Iterators, when it grows. References and pointers stay good.'

const containers: Entry[] = [
  { name: 'vector', kind: 'vector', group: 'Containers', cost: 'index O(1), add at the end O(1)*', about: 'Elements next to each other in memory. The default choice.', c: 'vector<int> v(n)', more: [['vector<int> v(n, x)', 'n copies of x'], ['vector<vector<int>> v(n, vector<int>(k))', 'a grid of n rows and k columns'], ['vector<vector<int>> v(n)', 'an adjacency list']],
    members: [...SEQ('v'), ...sized('v'), ['v.resize(n)', 'O(n)', 'Makes it n long. New elements are 0, and the old ones stay.'], ['v.assign(n, x)', 'O(n)', 'Forgets everything: n copies of x.'], ['v.reserve(n)', 'O(n)', 'Makes room for n without adding any.'], ['v.insert(v.begin() + i, x)', 'O(n)', 'Puts x at i and moves the rest.'], ['v.erase(v.begin() + i)', 'O(n)', 'Removes the element at i and moves the rest.'], ['v.insert(v.end(), w.begin(), w.end())', 'O(m)', 'Adds all of w at the end.']],
    breaks: 'All of them when it grows past its capacity. Otherwise those from the change onwards.', ex: 'vector<int> v{3, 1};\nv.push_back(2);\nv.insert(v.begin(), 9);\nv', out: '[9, 3, 1, 2]', trap: 'v.size() - 1 on an empty vector is a huge number, not -1: write (int)v.size() - 1. vector<bool> packs bits, so auto& e doesn\'t work on it.', find: 'dynamic array list grid matrix' },
  { name: 'string', kind: 'string', group: 'Containers', cost: 'index O(1), add at the end O(1)*', about: 'A vector of characters, with more to do.', c: 'string s', more: [['string s(n, x)', 'n copies of a character']],
    members: [...SEQ('s').filter(m => !m[0].includes('emplace')), ...sized('s'), ['s.substr(i, n)', 'O(n)', 'A copy of n characters from i. The second number is a length, not an end.'], ['s.find(str)', 'O(n m)', 'Where str first appears, or string::npos.'], ['s.find(str, i)', 'O(n m)', 'The same, starting at i.'], ['s.rfind(str)', 'O(n m)', 'Where str last appears, or string::npos.'], ['s.starts_with(str)', 'O(m)', 'Does it begin with str?', '20'], ['s.ends_with(str)', 'O(m)', 'Does it end with str?', '20'], ['s.erase(i, n)', 'O(n)', 'Removes n characters from i.'], ['s.insert(i, str)', 'O(n)', 'Puts str in at i.'], ['s.compare(str)', 'O(n)', 'Below 0, 0 or above 0, like a dictionary.']],
    breaks: 'All of them when it grows, as with vector.', ex: 'string s = "codeforces";\ns.substr(4, 6)', out: 'forces', trap: "s = s + c copies the whole string every time, which is O(n²) in a loop. Use s += c. '0' + d is an int: write char('0' + d).", find: 'text characters substring' },
  { name: 'array', kind: 'array', group: 'Containers', cost: 'index O(1)', about: "A fixed number of elements. Unlike int a[3], it can be copied, compared, returned and used in a set or as a map's key.", c: 'array<int, 3> v{}', members: [['v[i]', 'O(1)', 'The element at i. Nothing checks that it exists.'], ['v.fill(x)', 'O(n)', 'Every element becomes x.'], ...NOCLEAR('v')], breaks: "Never. It can't change its size.", ex: 'array<int, 3> a{2, 1}, b{2, 0, 5};\nmax(a, b)', out: '[2, 1, 0]', trap: 'Without the {} a local array starts with garbage.', find: 'fixed tuple triple state' },
  { name: 'pair', group: 'Containers', cost: 'O(1)', about: 'Two values, first and second. Compared by first, then by second.', c: 'pair<int, int> x', more: [['auto [a, b] = x', 'takes it apart']], ex: 'vector<pair<int, char>> v{{2, \'a\'}, {1, \'z\'}, {1, \'b\'}};\nranges::sort(v);\nv', out: "[(1, b), (1, z), (2, a)]", trap: "There is no hash for it, so it can't be the key of an unordered_map as it is.", find: 'two values tuple struct' },
  { name: 'tuple', group: 'Containers', cost: 'O(1)', about: 'Any number of values, compared from left to right. tie makes one out of variables, for comparing a struct by several fields.', c: 'tuple<int, int, int> x', more: [['auto [a, b, c] = x', 'takes it apart']], ex: 'struct P { int x, y; };\nP p{1, 5}, q{1, 7};\ntie(p.x, p.y) < tie(q.x, q.y)', out: 'true', find: 'three values tie compare struct' },
  { name: 'deque', kind: 'deque', group: 'Containers', cost: 'both ends O(1), index O(1)', about: 'Like a vector that grows at both ends. For sliding window minimum and 0-1 BFS.', c: 'deque<int> v', members: [...SEQ('v'), ['v.push_front(x)', 'O(1)', 'Adds x at the front.'], ['v.pop_front()', 'O(1)', 'Removes the first. It returns nothing.'], ...sized('v')], breaks: 'Iterators, when you add. References stay good if you only add at the ends.', ex: 'deque<int> d{2, 3};\nd.push_front(1);\nd.pop_back();\nd', out: '[1, 2]', trap: 'Even an empty one takes over 500 bytes with GCC, so a million of them run out of memory. queue and stack are made of one.', find: 'double ended queue sliding window monotonic 0-1 bfs' },
  { name: 'stack', kind: 'stack', group: 'Containers', cost: 'O(1)', about: 'Last in, first out. A vector does the same, and lets you look inside.', c: 'stack<int> s', members: [['s.push(x)', 'O(1)', 'Puts x on top.'], ['s.top()', 'O(1)', 'What is on top.'], ['s.pop()', 'O(1)', 'Takes the top off. It returns nothing.'], ...NOCLEAR('s')], ex: 'stack<int> s;\ns.push(1);\ns.push(2);\ns.top()', out: '2', trap: 'top() and pop() on an empty one are undefined. Check empty() first.', find: 'lifo brackets monotonic' },
  { name: 'queue', kind: 'queue', group: 'Containers', cost: 'O(1)', about: 'First in, first out. For BFS.', c: 'queue<int> q', members: [['q.push(x)', 'O(1)', 'Adds x at the back.'], ['q.front()', 'O(1)', 'The one that has waited longest.'], ['q.back()', 'O(1)', 'The one that came last.'], ['q.pop()', 'O(1)', 'Removes the front. It returns nothing.'], ...NOCLEAR('q')], ex: 'queue<int> q;\nq.push(1);\nq.push(2);\nq.pop();\nq.front()', out: '2', trap: 'There is no clear(). Write q = {}.', find: 'fifo bfs' },
  { name: 'priority_queue', kind: 'priority_queue', group: 'Containers', cost: 'top O(1), push and pop O(log n)', about: 'The largest is always on top. With greater, the smallest.', c: 'priority_queue<int> q', more: [['priority_queue<int, vector<int>, greater<int>> q', 'the smallest on top'], ['priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> q', 'for Dijkstra: distance, then vertex']], members: [['q.push(x)', 'O(log n)', 'Adds x.'], ['q.emplace(x)', 'O(log n)', 'Adds an element made from the arguments: q.emplace(dist, v) for pairs.'], ['q.top()', 'O(1)', 'The largest, or with greater the smallest.'], ['q.pop()', 'O(log n)', 'Removes the top. It returns nothing.'], ...NOCLEAR('q')], ex: 'priority_queue<int, vector<int>, greater<int>> q;\nfor (int x : {5, 1, 4}) q.push(x);\nq.top()', out: '1', trap: "A comparison of your own is the other way round from sort's: < gives the largest on top. You can't change an element inside: push a new one and skip the old when it comes up.", find: 'heap min heap max heap dijkstra' },
  { name: 'set', kind: 'set', group: 'Containers', cost: 'O(log n)', about: 'Every value once, always sorted.', c: 'set<int> s', more: [['set<int, greater<int>> s', 'largest first']], members: [['s.insert(x)', 'O(log n)', 'Adds x. .second of what it returns says if it was new.'], ['s.erase(x)', 'O(log n)', 'Removes x if it is there, and returns how many it removed.'], ['s.erase(s.find(x))', 'O(log n)', 'Removes one place. x has to be there.'], ...LOOK('s', 'O(log n)'), ...BOUNDS('s'), ...sized('s')], breaks: NODES, ex: 'set<int> s{5, 1, 3, 1};\nauto it = s.lower_bound(2);\npair(*it, *prev(it))', out: '(3, 1)', trap: 'It has no index: it - s.begin() doesn\'t compile and distance takes O(n). Use a PBDS tree for the k-th. Check for end() before *it and for begin() before prev(it).', find: 'ordered unique tree sorted balanced' },
  { name: 'multiset', kind: 'multiset', group: 'Containers', cost: 'O(log n)', about: 'Always sorted, and equal values can be in it many times.', c: 'multiset<int> s', members: [['s.insert(x)', 'O(log n)', 'Adds x.'], ['s.erase(s.find(x))', 'O(log n)', 'Removes one x. It has to be there.'], ['s.erase(x)', 'O(log n + how many)', 'Removes every x, not only one.'], ['s.count(x)', 'O(log n + how many)', 'How many x there are.'], ...LOOK('s', 'O(log n)').slice(1), ...BOUNDS('s'), ...sized('s')], breaks: NODES, ex: 'multiset<int> s{2, 2, 2, 7};\ns.erase(s.find(2));\ns', out: '[2, 2, 7]', trap: 's.erase(x) removes every x. For just one, write s.erase(s.find(x)).', find: 'duplicates sorted ordered sliding window median' },
  { name: 'map', kind: 'map', group: 'Containers', cost: 'O(log n)', about: 'A value for each key, sorted by key.', c: 'map<int, int> m', members: [['m[x]', 'O(log n)', "The value of x. If x isn't there yet, it is added with 0."], ['m.erase(x)', 'O(log n)', 'Removes x if it is there.'], ['m.emplace(x, k)', 'O(log n)', 'Adds x with value k, unless x is already there.'], ['m.at(x)', 'O(log n)', "The value of x. Throws if it isn't there."], ...LOOK('m', 'O(log n)'), ['m.lower_bound(x)', 'O(log n)', 'The first key >= x, or the end.'], ['m.upper_bound(x)', 'O(log n)', 'The first key > x, or the end.'], ...sized('m')], breaks: NODES, ex: 'map<char, int> m;\nfor (char c : string("banana")) m[c]++;\nm', out: '[(a, 3), (b, 1), (n, 2)]', trap: 'Even reading m[x] adds x. To only look, use contains or find, above all while you loop over it.', find: 'dictionary key value ordered count frequency' },
  { name: 'unordered_set', kind: 'unordered_set', group: 'Containers', cost: 'O(1) on average, O(n) at worst', about: 'Every value once, in no order.', c: 'unordered_set<int> s', members: [['s.insert(x)', 'O(1)*', 'Adds x.'], ['s.erase(x)', 'O(1)*', 'Removes x if it is there.'], ...LOOK('s', 'O(1)*'), ['s.reserve(n)', 'O(n)', 'Makes room for n, so it never has to grow.'], ...sized('s')], breaks: REHASH, ex: 'unordered_set<int> s{1, 2, 2};\ns.size()', out: '2', trap: 'Anyone can prepare numbers that all land in one place and make it O(n). On Codeforces give it a hash of your own, or sort instead.', find: 'hash set seen visited' },
  { name: 'unordered_map', kind: 'unordered_map', group: 'Containers', cost: 'O(1) on average, O(n) at worst', about: 'A value for each key, in no order.', c: 'unordered_map<int, int> m', members: [['m[x]', 'O(1)*', "The value of x. If x isn't there yet, it is added with 0."], ['m.erase(x)', 'O(1)*', 'Removes x if it is there.'], ...LOOK('m', 'O(1)*'), ['m.reserve(n)', 'O(n)', 'Makes room for n, so it never has to grow.'], ...sized('m')], breaks: REHASH, ex: 'unordered_map<string, int> m;\nm["a"] += 2;\nm["a"]', out: '2', trap: 'Anyone can prepare keys that all land in one place and make it O(n). On Codeforces give it a hash of your own. It also uses far more memory than an array.', find: 'hash map dictionary count frequency' },
  { name: 'bitset', kind: 'bitset', group: 'Containers', cost: 'O(N / 64) for all bits at once', about: 'N bits, with &, |, ^ and shifts on 64 of them at a time. Makes subset sum and reachability up to 64 times faster.', c: 'bitset<1000> s', members: [['s[i]', 'O(1)', 'The bit at i.'], ['s.count()', 'O(N / 64)', 'How many are 1.'], ['s.any()', 'O(N / 64)', 'Is any bit 1?'], ['s.none()', 'O(N / 64)', 'Are all bits 0?'], ['s.set(i)', 'O(1)', 'Makes bit i 1. Without i, all of them.'], ['s.reset(i)', 'O(1)', 'Makes bit i 0. Without i, all of them.'], ['s.flip(i)', 'O(1)', 'Turns bit i around. Without i, all of them.'], ['s |= s << k', 'O(N / 64)', 'Subset sum: everything reachable after adding a weight k.'], ['s._Find_first()', 'O(N / 64)', 'The place of the first 1, or N. Only in GCC.'], ['s._Find_next(i)', 'O(N / 64)', 'The next 1 after i, or N. Only in GCC.']], breaks: "Never. It can't change its size.", ex: 'bitset<20> s;\ns[0] = 1;\nfor (int w : {3, 5, 5}) s |= s << w;\ns._Find_next(5)', out: '8', trap: 'N has to be known when you compile. Printing it starts with the highest bit.', find: 'bits subset sum knapsack fast mask' },
  { name: 'list', kind: 'list', group: 'Containers', cost: 'insert and erase at a place O(1)', about: 'Every element is a node of its own that knows its neighbours, so places stay good forever.', c: 'list<int> v', members: [['v.push_back(x)', 'O(1)', 'Adds x at the end.'], ['v.push_front(x)', 'O(1)', 'Adds x at the front.'], ['v.insert(v.begin(), x)', 'O(1)', 'Puts x in front of a place.'], ['v.erase(v.begin())', 'O(1)', 'Removes what is at a place, and gives the next one.'], ['v.splice(v.end(), w)', 'O(1)', 'Moves all of w in, without copying.'], ...sized('v')], breaks: NODES, ex: 'list<int> v{1, 2}, w{8, 9};\nv.splice(next(v.begin()), w);\nv', out: '[1, 8, 9, 2]', trap: 'It has no index, and going to the k-th takes k slow steps. A vector is nearly always faster.', find: 'linked list splice' },
  { name: 'tree', kind: 'tree', group: 'Containers', cost: 'O(log n)', about: "GCC's ordered set: a set that also knows the k-th element, and how many are smaller than x.", c: '__gnu_pbds::tree<int, __gnu_pbds::null_type, less<int>, __gnu_pbds::rb_tree_tag, __gnu_pbds::tree_order_statistics_node_update> s', needs: ['ext/pb_ds/assoc_container.hpp', 'ext/pb_ds/tree_policy.hpp'], members: [['s.insert(x)', 'O(log n)', 'Adds x.'], ['s.erase(x)', 'O(log n)', 'Removes x if it is there.'], ['s.order_of_key(x)', 'O(log n)', 'How many are smaller than x.'], ['*s.find_by_order(k)', 'O(log n)', 'The k-th smallest, counting from 0.'], ['s.lower_bound(x)', 'O(log n)', 'The first element >= x, or the end.'], ...sized('s')], breaks: NODES, ex: '__gnu_pbds::tree<int, __gnu_pbds::null_type, less<int>, __gnu_pbds::rb_tree_tag, __gnu_pbds::tree_order_statistics_node_update> s;\nfor (int x : {10, 30, 20}) s.insert(x);\npair(*s.find_by_order(1), s.order_of_key(25))', out: '(20, 2)', trap: 'Every value once. For repeated ones store pair(value, number). less_equal seems to work, but it breaks erase and swaps lower_bound with upper_bound. Only in GCC.', find: 'ordered set pbds order statistics kth rank policy indexed' },
  { name: 'gp_hash_table', group: 'Containers', cost: 'O(1) on average', about: "GCC's faster hash map, often several times quicker than unordered_map.", c: '__gnu_pbds::gp_hash_table<int, int> m', needs: ['ext/pb_ds/assoc_container.hpp'], ex: '__gnu_pbds::gp_hash_table<int, int> m;\nm[5] = 2;\nm[5]++;\nm[5]', out: '3', trap: 'It has no count: write m.find(x) != m.end(). It can be hacked like unordered_map, so give it a hash of your own. Only in GCC.', find: 'fast hash map pbds unordered' },
]

const recipes: Entry[] = [
  { name: 'all permutations', group: 'Ready to use', cost: 'O(n! n)', about: 'Every order of v, once each.', c: 'sort(v.begin(), v.end());\ndo {\n    \n} while (next_permutation(v.begin(), v.end()))', ex: 'vector v{3, 1, 2};\nint count = 0;\nsort(v.begin(), v.end());\ndo count++; while (next_permutation(v.begin(), v.end()));\ncount', out: '6', find: 'brute force orders next_permutation loop' },
  { name: 'compress coordinates', group: 'Ready to use', cost: 'O(n log n)', about: 'Replaces every value with its rank: 0 for the smallest, equal values alike.', c: 'auto w = v;\nsort(w.begin(), w.end());\nw.erase(unique(w.begin(), w.end()), w.end());\nfor (auto& e : v) e = lower_bound(w.begin(), w.end(), e) - w.begin()', ex: 'vector v{100, 5, 100, 70};\nauto w = v;\nranges::sort(w);\nw.erase(ranges::unique(w).begin(), w.end());\nfor (auto& e : v) e = ranges::lower_bound(w, e) - w.begin();\nv', out: '[2, 0, 2, 1]', find: 'coordinate compression rank discretize' },
  { name: 'sort indices', group: 'Ready to use', cost: 'O(n log n)', about: 'The places of v in the order of their values, with v left as it is.', r: 'vector<int> out(v.size());\niota(out.begin(), out.end(), 0);\nranges::sort(out, {}, [&](int i) { return v[i]; })', c: 'vector<int> out(v.size());\niota(out.begin(), out.end(), 0);\nsort(out.begin(), out.end(), [&](int i, int j) { return v[i] < v[j]; })', ex: 'vector v{30, 10, 20};\nvector<int> out(v.size());\niota(out.begin(), out.end(), 0);\nranges::sort(out, {}, [&](int i) { return v[i]; });\nout', out: '[1, 2, 0]', trap: 'Ties come out in any order. Use stable_sort, or compare pair(v[i], i).', find: 'argsort order by value index' },
  { name: 'fast input', group: 'Ready to use', cost: 'O(1)', about: 'Makes cin and cout as fast as scanf and printf. First thing in main.', c: 'cin.tie(nullptr)->sync_with_stdio(false)', ex: 'cin.tie(nullptr) == nullptr || true', out: 'true', trap: "Don't mix it with scanf or printf after that. And endl still flushes every time: print '\\n'.", find: 'ios sync cin speed slow tle io' },
  { name: 'round up a division', group: 'Ready to use', cost: 'O(1)', about: 'a / b rounded up, for a >= 0 and b > 0.', c: '(a + b - 1) / b', res: 'up', ex: 'int a = 7, b = 2;\n(a + b - 1) / b', out: '4', trap: 'Plain / rounds towards 0, so negative numbers need care. ceil((double)a / b) is wrong for large numbers.', find: 'ceil ceiling division' },
  { name: 'read a vector', group: 'Ready to use', cost: 'O(n)', about: 'n numbers from the input.', c: 'vector<int> v(n);\nfor (auto& e : v) cin >> e', ex: 'istringstream cin("4 5 6");\nvector<int> v(3);\nfor (auto& e : v) cin >> e;\nv', out: '[4, 5, 6]', find: 'input array scan cin' },
  { name: 'hash that can\'t be hacked', group: 'Ready to use', cost: 'O(1)', about: 'Goes above main. Use it as unordered_map<long long, int, Hash>, or with gp_hash_table.', c: 'struct Hash {\n    size_t operator()(unsigned long long e) const {\n        static const unsigned long long seed = chrono::steady_clock::now().time_since_epoch().count();\n        e += seed + 0x9e3779b97f4a7c15;\n        e = (e ^ (e >> 30)) * 0xbf58476d1ce4e5b9;\n        e = (e ^ (e >> 27)) * 0x94d049bb133111eb;\n        return e ^ (e >> 31);\n    }\n}', ex: 'struct Hash {\n    size_t operator()(unsigned long long e) const { return (e ^ (e >> 31)) * 0x9e3779b97f4a7c15; }\n};\nunordered_map<long long, int, Hash> m;\nm[1LL << 40]++;\nm[1LL << 40]', out: '1', find: 'custom hash splitmix anti hack unordered_map codeforces' },
]

export const STL: Entry[] = [...algorithms, ...containers, ...recipes]
/** Contest order: what is looked up most comes first. */
export const STL_GROUPS = ['Containers', 'Search sorted data', 'Put in order', 'Find and count', 'Smallest and largest', 'Change and copy', 'Sums and numbers', 'Bits', 'Ready to use', 'Combine sorted data', 'Lazy views', 'Text, input and output']
const BY = new Map(STL.map(e => [e.name, e]))
export const entryOf = (name: string) => BY.get(name)

// ---- searching ----

const plain = (s: string) => s.toLowerCase().replace(/_/g, ' ')
/** What someone means, best first: the name itself, then how it starts, then its other words, then what is said about it. */
export function searchStl(q: string): Entry[] {
  const whole = plain(q.trim()).replace(/^(std|ranges|views) ?:: ?/, ''), words = whole.split(/\s+/).filter(Boolean)
  if (!words.length) return STL_GROUPS.flatMap(g => STL.filter(e => e.group === g))
  const small = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'is', 'x', 'than', 'with', 'by', 'and', 'for', 'how'])
  const asked = words.filter(w => !small.has(w)), use = asked.length ? asked : words
  return STL.flatMap((e, i) => {
    const name = plain(e.name).replace(/^(ranges|views)::/, ''), finds = plain(e.find ?? ''), about = plain(`${e.about} ${e.group}`), members = plain(e.members?.map(m => m[0]).join(' ') ?? '')
    let score = name === whole ? 100 : name.startsWith(whole) ? 60 : finds.includes(whole) ? 30 : 0
    for (const w of use) {
      const s = name.split(' ').some(p => p.startsWith(w)) ? 12 : finds.split(' ').some(p => p.startsWith(w)) ? 9 : name.includes(w) ? 8 : about.split(/[^a-z0-9<>=]+/).some(p => p.startsWith(w)) ? 4 : members.includes(w) ? 3 : 0
      if (!s) return score >= 30 ? [{ e, i, score }] : []
      score += s
    }
    return [{ e, i, score }]
  }).sort((a, b) => b.score - a.score || a.i - b.i).map(x => x.e)
}

// ---- the form that fits ----

export type Form = { code: string; label: string; std: Std; res?: string }
const KINDS: Record<string, Kind> = { basic_string: 'string' }
/** The forms of an entry, the one for this standard and this code first. Those too new are left out. */
export function formsOf(e: Entry, std: Std, vars: Vars = {}): Form[] {
  const fits = (s: Std) => Number(s) <= Number(std)
  const all: Form[] = [
    ...(e.r && fits(e.rs ?? '20') ? [{ code: e.r, label: e.c ? 'Ranges' : '', std: e.rs ?? '20', res: e.res } as Form] : []),
    ...(e.c && fits(e.cs ?? '17') ? [{ code: e.c, label: e.r ? 'Iterators' : '', std: e.cs ?? '17', res: e.res } as Form] : []),
  ]
  const by = new Map<string, Kind[]>()
  for (const [k, code] of Object.entries(e.own ?? {})) by.set(code, [...by.get(code) ?? [], k as Kind])
  const own = [...by].map(([code, kinds]) => ({ code, label: `On a ${kinds.map(k => k.replace('unordered_', 'unordered ')).join(', ')}`, std: '17' as const, res: e.res, here: kinds.some(k => vars[k]?.length) }))
  const seq = SEQS.some(k => vars[k]?.length)
  // Only sets and maps in sight: their own version is the one to use.
  const first = seq ? [] : own.filter(f => f.here)
  return [...first, ...all, ...own.filter(f => !first.includes(f))].map(({ code, label, std, res }) => ({ code, label, std, ...(res ? { res } : {}) }))
}

// ---- what the code already has ----

/** Names of variables by kind, the nearest one before the cursor first. */
export type Vars = Partial<Record<Kind, string[]>>
const SEQS: Kind[] = ['vector', 'string', 'array', 'deque']
const NAMES = 'unordered_set|unordered_map|priority_queue|multiset|multimap|vector|string|array|deque|queue|stack|bitset|list|set|map|tree'
/** Comments and text blanked out, everything else at its place. */
const bare = (code: string) => code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, m => m.replace(/[^\n]/g, ' '))
const closing = (s: string, i: number) => { let d = 0; for (; i < s.length && i >= 0; i++) { if (s[i] === '<') d++; else if (s[i] === '>' && --d === 0) return i + 1; else if (s[i] === ';' || s[i] === '{') return -1 } return -1 }

export function varsIn(code: string, at = code.length): Vars {
  const s = bare(code), out: Vars = {}
  // Short names for containers count as well: using vi = vector<int>, typedef, and #define.
  const short = new Map<string, Kind>()
  for (const m of s.matchAll(new RegExp(`\\busing\\s+(\\w+)\\s*=\\s*(?:std::|__gnu_pbds::)?(${NAMES})\\b|\\btypedef\\s+(?:std::)?(${NAMES})\\b[^;]*?(\\w+)\\s*;|#define\\s+(\\w+)\\s+(?:std::)?(${NAMES})\\b`, 'g'))) short.set((m[1] ?? m[4] ?? m[5])!, (m[2] ?? m[3] ?? m[6]) as Kind)
  const found: [name: string, kind: Kind, at: number][] = []
  const names = [NAMES, ...[...short.keys()].map(k => k.replace(/\W/g, ''))].join('|')
  for (const m of s.matchAll(new RegExp(`(?<![\\w.<])(?:std::|__gnu_pbds::)?(${names})\\b`, 'g'))) {
    let i = m.index + m[0].length
    const kind = short.get(m[1]!) ?? KINDS[m[1]!] ?? m[1] as Kind
    const angle = /^\s*</.exec(s.slice(i, i + 4))
    if (angle) { i = closing(s, i + angle[0].length - 1); if (i < 0) continue }
    // The names after it, over initial values in brackets: vector<int> a(n), b{1, 2};
    for (let first = true; ;) {
      const n = /^\s*(?:const\s*)?[&*]*\s*([A-Za-z_]\w*)/.exec(s.slice(i, i + 200))
      if (!n || (!first && /^\s*(?:const|int|auto|long|string|vector|set|map|bool|char|double)\b/.test(s.slice(i, i + 40)))) break
      i += n[0].length
      const next = /^\s*(.)/.exec(s.slice(i, i + 40))?.[1] ?? ';'
      if (!',;=({[):'.includes(next)) break
      found.push([n[1]!, kind, m.index])
      let depth = 0, over = false
      for (; i < s.length; i++) { const c = s[i]!; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (--depth < 0) { over = true; break } } else if (!depth && c === ';') { over = true; break } else if (!depth && c === ',') { i++; break } }
      if (over || i >= s.length) break
      first = false
    }
  }
  // The nearest above the cursor, then the ones below.
  found.sort((a, b) => Number(a[2] > at) - Number(b[2] > at) || (a[2] > at ? a[2] - b[2] : b[2] - a[2]))
  for (const [n, k] of found) if (!Object.values(out).some(l => l.includes(n))) (out[k] ??= []).push(n)
  return out
}
export const kindOf = (vars: Vars, name: string) => (Object.keys(vars) as Kind[]).find(k => vars[k]!.includes(name))

// ---- turning a form into something to fill in ----

const HOLES = /(?<![\w.'"]|::)(v|w|s|m|q|x|k|n|i|l|r|a|b|c|str|out|rng)(?![\w'"])/g
const LAMBDAS: [RegExp, string][] = [[/\bpred\b/g, '[&](const auto& e) { return ${true}; }'], [/\bcmp\b/g, '[&](const auto& p, const auto& o) { return ${p < o}; }'], [/\bfn\b/g, '[&](const auto& e) { return ${e}; }']]
const STD_NAMES = new Set([...STL.filter(e => /^[a-z]\w*$/.test(e.name) && e.name !== 'tree' && e.name !== 'gp_hash_table').map(e => e.name), 'ranges', 'views', 'greater', 'less', 'plus', 'equal_to', 'back_inserter', 'cin', 'cout', 'ws', 'fixed', 'chrono', 'size_t'])

/** Writes std:: in front of what needs it, for code without using namespace std. */
export const qualify = (code: string) => code.replace(/(?<![\w.:$]|\$\{)([a-z]\w*)\b(?!\})/g, (m, name: string) => (STD_NAMES.has(name) ? `std::${m}` : m))

/**
 * What to insert: places to fill in are written ${name}, with variables from the code where some fit. On a line of its own
 * (`alone`) it becomes a whole statement.
 */
export function fillIn(form: { code: string; res?: string }, code: string, at: number, alone: boolean): string {
  const vars = varsIn(code, at), seqs = SEQS.flatMap(k => (vars[k] ?? []).map(n => [n, k] as const))
  const order = Object.values(vars).flat(), near = (kinds: Kind[]) => kinds.flatMap(k => vars[k] ?? []).sort((a, b) => order.indexOf(a) - order.indexOf(b))
  // A declaration makes a new name, so it doesn't take one that is there.
  const makes = /^(?:__gnu_pbds::)?[a-z_]+(?:<.*>)?\s+[a-z]\w*(?:\(.*\)|\{\})?$|^auto\b/.test(form.code.split('\n')[0]!) && !form.code.startsWith('return')
  const own = /^(\*?)([a-z]+)(?=[.[ ])/.exec(form.code)?.[2]
  const used = new Set<string>(), given = new Map<string, string>()
  const guess = (hole: string): string => {
    if (given.has(hole)) return given.get(hole)!
    let from: string[] = []
    if (!makes) {
      if (hole === 'v' || hole === 'w') from = pickNear(code, at, seqs.map(x => x[0]))
      else if (hole === 'str') from = vars.string ?? []
      else if (hole === 'm') from = near(['map', 'unordered_map', 'multimap'])
      else if (hole === 'q') from = near(['priority_queue', 'queue'])
      else if (hole === 's' && own === 's') from = near(['set', 'multiset', 'unordered_set', 'tree', 'bitset', 'stack', 'string'])
    }
    const name = from.find(n => !used.has(n)) ?? hole
    used.add(name); given.set(hole, name)
    return name
  }
  let text = form.code
  // for (auto& e : v) and the like keep their own names; only the holes change.
  text = text.replace(HOLES, (_, h: string) => `\${${guess(h)}}`)
  for (const [re, by] of LAMBDAS) text = text.replace(re, () => by)
  if (alone) {
    if (form.res === 'if') text = `if (${text}) \${}`
    else if (form.res) {
      const free = (n: string) => { let k = n, i = 2; while (new RegExp(`\\b${k}\\b`).test(bare(code))) k = `${n}${i++}`; return k }
      text = `auto ${form.res.startsWith('[') ? form.res : `\${${free(form.res)}}`} = ${text};`
    } else text = `${text.replace('{\n    \n}', '{\n    ${}\n}')};`
  }
  if (/#define\s+all\s*\(\s*\w+\s*\)/.test(code)) text = text.replace(/(\$\{\w+\})\.begin\(\), \1\.end\(\)/g, 'all($1)')
  return /\busing\s+namespace\s+std\b/.test(bare(code)) ? text : qualify(text)
}
/** Names already sorted by distance within each kind, now over all kinds. */
function pickNear(code: string, at: number, names: string[]): string[] {
  const s = bare(code), place = (n: string) => { let last = -1; for (const m of s.slice(0, at).matchAll(new RegExp(`\\b${n}\\b`, 'g'))) last = m.index; return last }
  return [...names].sort((a, b) => place(b) - place(a))
}

const HEADER: Record<string, string> = { popcount: 'bit', countr_zero: 'bit', countl_zero: 'bit', bit_width: 'bit', bit_ceil: 'bit', has_single_bit: 'bit', gcd: 'numeric', lcm: 'numeric', midpoint: 'numeric', iota: 'numeric', accumulate: 'numeric', partial_sum: 'numeric', exclusive_scan: 'numeric', adjacent_difference: 'numeric', inner_product: 'numeric', to_string: 'string', stoll: 'string', getline: 'string', setprecision: 'iomanip', mt19937_64: 'random', uniform_int_distribution: 'random', numeric_limits: 'limits', pair: 'utility', exchange: 'utility', swap: 'utility', abs: 'cstdlib', multiset: 'set', priority_queue: 'queue' }
/** The headers the code still needs for this entry. */
export function headersFor(e: Entry, code: string): string[] {
  const s = code.replace(/\/\/[^\n]*/g, ''), has = (h: string) => new RegExp(`#\\s*include\\s*<${h.replace(/[.+/]/g, '\\$&')}>`).test(s)
  const usual = has('bits/stdc++.h') || e.group === 'Ready to use' ? [] : [HEADER[e.name] ?? (e.kind ? e.name : /^(views|ranges)::/.test(e.name) ? 'ranges' : e.name === '__lg' ? 'algorithm' : e.name === 'tuple' ? 'tuple' : 'algorithm')]
  return [...(e.needs ? [] : usual), ...(e.needs ?? [])].filter(h => !has(h))
}

// ---- what a word in the code is ----

export type Known = { entry: Entry; member?: Member }
const memberName = (m: Member) => /(?:\.)(\w+)\(/.exec(m[0].replace(/^\*/, ''))?.[1]
/** What the sheet has on the name at a place in the code, knowing which container it is called on. */
export function knownAt(code: string, at: number): (Known & { from: number; to: number }) | null {
  let from = at, to = at
  while (from > 0 && /\w/.test(code[from - 1]!)) from--
  while (to < code.length && /\w/.test(code[to]!)) to++
  const word = code.slice(from, to), line = code.lastIndexOf('\n', from - 1) + 1, before = code.slice(line, from)
  if (!word || /\/\//.test(before) || bare(code.slice(line, code.indexOf('\n', to) < 0 ? undefined : code.indexOf('\n', to))).slice(from - line, to - line) !== word) return null
  if (/^\s*#/.test(before)) return null
  const called = /(?:([A-Za-z_]\w*)(?:\[[^\]]*\])*)?\s*(?:\.|->)\s*$/.exec(before)
  if (called) {
    const vars = varsIn(code, from), kind = called[1] && !/\]\s*(?:\.|->)\s*$/.test(before) ? kindOf(vars, called[1]) : undefined
    const having = STL.filter(e => e.members?.some(m => memberName(m) === word))
    const entry = kind ? having.find(e => e.kind === kind || (kind === 'multimap' && e.kind === 'map')) : having.length === 1 ? having[0] : undefined
    const member = entry?.members!.find(m => memberName(m) === word)
    return entry && member ? { entry, member, from, to } : null
  }
  const space = /(ranges|views)\s*::\s*$/.exec(before)?.[1]
  // A name of your own hides the library's: a variable called count, or a function called find.
  if (!/::\s*$/.test(before)) {
    const s = bare(code)
    if (Object.values(varsIn(code)).some(l => l.includes(word)) || new RegExp(`\\b(?:int|long|auto|double|bool|char|void|ll|size_t|string|using|struct|class|#define)\\s*[&*]?\\s*${word}\\b(?!\\s*::)`).test(s)) return null
  }
  const entry = (space && entryOf(`${space}::${word}`)) || (space !== 'views' && entryOf(word)) || ALSO[word] && entryOf(ALSO[word]!)
  return entry && !entry.name.includes(' ') ? { entry, from, to } : null
}
const ALSO: Record<string, string> = { __builtin_popcount: 'popcount', __builtin_popcountll: 'popcount', __builtin_ctz: 'countr_zero', __builtin_ctzll: 'countr_zero', __builtin_clz: 'countl_zero', __builtin_clzll: 'countl_zero', __gcd: 'gcd', stoi: 'stoll', stoull: 'stoll', mt19937: 'mt19937_64', remove: 'remove_if', erase: 'erase_if', tie: 'tuple', reduce: 'accumulate', INT_MAX: 'numeric_limits', LLONG_MAX: 'numeric_limits', INT_MIN: 'numeric_limits', LLONG_MIN: 'numeric_limits' }
