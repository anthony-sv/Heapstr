import type { Trace } from './lesson.ts'

// Comments that say how to draw a variable, for when a name doesn't give it away:
//   // heapstr: p union-find        # heapstr: mask bits 12
//   // heapstr: l r window over a   // heapstr: i j into a      // heapstr: s tree
//   // heapstr: skip power          runs power without stepping inside it

export type HintKind = 'forest' | 'bits' | 'graph' | 'tree' | 'heap' | 'min-heap' | 'max-heap' | 'plain'
export type Hints = {
  /** how each named variable is drawn */ as: Record<string, HintKind>
  /** how many bits a mask shows */ bits: Record<string, number>
  /** a left and a right pointer, and the list they make a window in */ windows: [string, string, string][]
  /** pointers and the list each points into */ into: [string, string][]
  /** each hint understood, in plain words */ read: string[]
  /** hints that weren't understood, as written */ bad: string[]
  /** functions that run without being stepped through */ skip: string[]
}

const KINDS: Record<string, HintKind | 'window' | 'into'> = {
  'union-find': 'forest', unionfind: 'forest', dsu: 'forest', uf: 'forest', forest: 'forest',
  bits: 'bits', mask: 'bits', bitmask: 'bits',
  graph: 'graph',
  tree: 'tree', rbtree: 'tree', 'red-black': 'tree',
  heap: 'heap', 'min-heap': 'min-heap', minheap: 'min-heap', 'max-heap': 'max-heap', maxheap: 'max-heap',
  plain: 'plain', array: 'plain', row: 'plain', none: 'plain', off: 'plain',
  window: 'window', range: 'window',
  into: 'into', points: 'into', pointer: 'into', pointers: 'into', index: 'into', indexes: 'into', indices: 'into',
}
const WORDS: Record<HintKind, string> = { forest: 'union-find', bits: 'bits', graph: 'graph', tree: 'red-black tree', heap: 'heap', 'min-heap': 'min-heap', 'max-heap': 'max-heap', plain: 'plain, no guesses' }
/** Words that read naturally around a hint and mean nothing; "a" and "the" too, right after one of them ("p is a union-find"), since elsewhere `a` is a name. */
const FILLER = new Set(['is', 'are', 'as', 'over', 'into', 'in', 'of', 'has', 'with', 'uses', 'use', 'point', 'to'])
const ARTICLE = new Set(['a', 'an', 'the'])
const NAME = /^[A-Za-z_]\w*$/
const COMMENT = /(?:\/\/|#|\/\*)\s*heapstr\s*:\s*(.*?)\s*(?:\*\/\s*)?$/gim

export const noHints = (): Hints => ({ as: {}, bits: {}, windows: [], into: [], read: [], bad: [], skip: [] })

export function readHints(code: string): Hints {
  const h = noHints()
  for (const m of code.matchAll(COMMENT)) for (const said of m[1]!.split(';').map(s => s.trim()).filter(Boolean)) {
    const words = said.split(/[\s,]+/).filter(Boolean)
    // "skip f g" names the functions after the word, unlike the others.
    if (/^(skip|over)$/i.test(words[0] ?? '')) {
      const names = words.slice(1).filter(w => NAME.test(w) && !FILLER.has(w.toLowerCase()))
      if (!names.length) { h.bad.push(said); continue }
      for (const n of names) if (!h.skip.includes(n)) h.skip.push(n)
      h.read.push(`${names.join(', ')}: ${names.length > 1 ? 'run' : 'runs'} without stepping inside`)
      continue
    }
    // The names come first, so a variable called mask or tree is a name there.
    const k = words.findIndex((w, i) => i > 0 && KINDS[w.toLowerCase()])
    const kind = k < 0 ? undefined : KINDS[words[k]!.toLowerCase()]
    const before = words.slice(0, Math.max(0, k)), after = words.slice(k + 1)
    const names = before.filter((w, i) => NAME.test(w) && !FILLER.has(w.toLowerCase()) && !(ARTICLE.has(w.toLowerCase()) && i > 0 && FILLER.has(before[i - 1]!.toLowerCase())))
    const width = [...before, ...after].map(w => (/^\d{1,2}$/.test(w) ? +w : 0)).find(n => n > 0)
    // The list is the last name after the kind: "window over the a" is a window over a.
    const list = after.filter(w => NAME.test(w) && !FILLER.has(w.toLowerCase())).at(-1)
    if (!kind || !names.length) { h.bad.push(said); continue }
    if (kind === 'window') {
      if (names.length !== 2 || !list) { h.bad.push(said); continue }
      h.windows.push([names[0]!, names[1]!, list])
      for (const n of names) h.into.push([n, list])
      h.read.push(`${names.join(' and ')}: a window over ${list}`)
    } else if (kind === 'into') {
      if (!list) { h.bad.push(said); continue }
      for (const n of names) h.into.push([n, list])
      h.read.push(`${names.join(', ')}: ${names.length > 1 ? 'pointers' : 'a pointer'} into ${list}`)
    } else {
      for (const n of names) {
        h.as[n] = kind
        if (kind === 'bits' && width && width <= 30) h.bits[n] = width
      }
      h.read.push(`${names.join(', ')}: ${WORDS[kind]}${kind === 'bits' && width ? `, ${width} of them` : ''}`)
    }
  }
  return h
}

/** Reads the code's hints into its recording: pointers it names join the ones that were found. */
export function withHints(t: Trace, code: string): Trace {
  const hints = readHints(code)
  const pointers = [...t.pointers]
  for (const [ptr, list] of hints.into) if (!pointers.some(p => p[0] === list && p[1] === ptr && p[2] === 0)) pointers.push([list, ptr, 0])
  return { ...t, pointers, hints }
}

/** How a variable is to be drawn, if a hint says. */
export const hinted = (t: Trace, name: string): HintKind | undefined => t.hints?.as[name]
