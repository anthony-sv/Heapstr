import type { Trace } from './lesson.ts'

// Comments that say how to draw a variable, for when a name doesn't give it away:
//   // heapstr: p union-find        # heapstr: mask bits 12
//   // heapstr: l r window over a   // heapstr: i j into a      // heapstr: s tree
//   // heapstr: skip power          runs power without stepping inside it
//   sieve(n);  // heapstr: skip     runs that statement in one step, however long; so does a skip on the line above
//   // heapstr: skip  ...  // heapstr: end      runs every line in between in one step

export type HintKind = 'forest' | 'bits' | 'graph' | 'tree' | 'heap' | 'min-heap' | 'max-heap' | 'plain'
export type Hints = {
  /** how each named variable is drawn */ as: Record<string, HintKind>
  /** how many bits a mask shows */ bits: Record<string, number>
  /** a left and a right pointer, and the list they make a window in */ windows: [string, string, string][]
  /** pointers and the list each points into */ into: [string, string][]
  /** each hint understood, in plain words */ read: string[]
  /** hints that weren't understood, as written */ bad: string[]
  /** functions that run without being stepped through */ skip: string[]
  /** first and last lines of code that runs in one step */ quiet: [from: number, to: number][]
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

export const noHints = (): Hints => ({ as: {}, bits: {}, windows: [], into: [], read: [], bad: [], skip: [], quiet: [] })

/**
 * The last line of the statement that starts on `line`: a loop with its body, an if with its else, or a single line.
 * Lines count from 1. Brackets decide in C++ and C#, indentation in Python.
 */
export function statementEnd(code: string, line: number, python: boolean): number {
  const blank = (s: string) => s.replace(/[^\n]/g, ' ')
  const src = python
    ? code.replace(/'''[\s\S]*?'''|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, s => (s[0] === '#' ? blank(s) : s.replace(/[^\n]/g, '_')))
    : code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|(?<![0-9a-fA-F])'(?:\\.|[^'\\\n])*'/g, s => (s[0] === '/' ? blank(s) : s.replace(/[^\n]/g, '_')))
  const lines = src.split('\n')
  if (python) {
    const indent = (l: string) => l.length - l.trimStart().length
    const at = indent(lines[line - 1] ?? '')
    let end = line, depth = 0
    for (let i = line; i <= lines.length; i++) {
      const l = lines[i - 1]!
      const more = depth > 0 || i === line || indent(l) > at || (indent(l) === at && /^\s*(else|elif|except|finally)\b/.test(l))
      if (!l.trim()) continue
      if (!more) break
      end = i
      for (const c of l) depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0
      if (l.trimEnd().endsWith('\\')) depth = Math.max(depth, 0), lines[i] = lines[i] === undefined ? '' : `${' '.repeat(at + 1)}${lines[i]!.trimStart()}`
    }
    return end
  }
  let from = 0
  for (let i = 1; i < line; i++) from += lines[i - 1]!.length + 1
  // `} else {` starts with the end of something else.
  from += /^[\s})\]]*/.exec(src.slice(from))![0].length
  const lineAt = (pos: number) => src.slice(0, pos).split('\n').length
  if (lineAt(from) > line) return line
  const loop = /^do\b/.test(src.slice(from))
  let depth = 0
  for (let i = from; i < src.length; i++) {
    const c = src[i]!
    if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) depth--
    if (depth < 0) return lineAt(i) > line ? lineAt(src.slice(0, i).trimEnd().length) : line
    if (depth || (c !== ';' && c !== '}')) continue
    const next = /^\s*(else\b|catch\b|finally\b|while\b|[;,.)\]=?:<>&|({[])?/.exec(src.slice(i + 1))![1]
    if (c === ';' ? next !== 'else' : !next || (next === 'while' && !loop)) return lineAt(i)
  }
  return line
}

export function readHints(code: string): Hints {
  const h = noHints()
  const all = code.split('\n')
  /** The line of a skip on a line of its own, which waits for an end. */
  let open: { line: number; python: boolean } | null = null
  const quiet = (from: number, to: number) => {
    while (from < to && !all[from - 1]!.trim()) from++
    while (to > from && !all[to - 1]!.trim()) to--
    h.quiet.push([from, to])
    h.read.push(from === to ? `line ${from}: runs in one step` : `lines ${from} to ${to}: run in one step`)
  }
  /** A skip that never got its end is about the statement below it. */
  const close = () => {
    if (!open) return
    let next = open.line + 1
    while (next <= all.length && !all[next - 1]!.trim()) next++
    if (next > all.length) h.bad.push('skip')
    else quiet(next, statementEnd(code, next, open.python))
    open = null
  }
  for (const m of code.matchAll(COMMENT)) for (const said of m[1]!.split(';').map(s => s.trim()).filter(Boolean)) {
    const words = said.split(/[\s,]+/).filter(Boolean)
    // This one is for the editor: a copy that is wanted.
    if (/^copy$/i.test(said)) continue
    if (/^(skip|over|end|end skip)$/i.test(said)) {
      const line = code.slice(0, m.index).split('\n').length, python = m[0].startsWith('#')
      if (/^end/i.test(said)) {
        if (open && line > open.line + 1) { quiet(open.line + 1, line - 1); open = null } else { h.bad.push(said); open = null }
        continue
      }
      close()
      if (code.slice(0, m.index).split('\n').at(-1)!.trim()) quiet(line, statementEnd(code, line, python))
      else open = { line, python }
      continue
    }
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
  close()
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

/** The lines that ran in one step from this one, when a comment skips them. */
export const quietAt = (quiet: Hints['quiet'] | undefined, line: number): [number, number] | undefined => quiet?.find(([a, b]) => line >= a && line <= b)
