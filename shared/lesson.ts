import { cleanObjs } from './preview.ts'
import type { Hints } from './hints.ts'

export type Val =
  | { t: 'scalar'; v: string; chars?: string[]; /** where an iterator points in its container */ iter?: boolean }
  | { t: 'list' | 'queue'; v: string[] }
  | { t: 'set'; v: string[]; /** a std::set or multiset, kept in order */ sorted?: boolean; /** the red-black tree it is kept in, with GCC */ rb?: RbShape }
  | { t: 'heap'; v: string[]; /** the smallest on top */ min?: boolean; /** children each place has: 2 unless said, 4 for .NET */ ary?: number }
  | { t: 'rows'; v: string[][] }
  | { t: 'dict'; v: [string, string][] }
  | { t: 'big'; n: number }
/** A binary search tree over values in order: by position, each one's children (-1 for none), and which are red ('1'). */
export type RbShape = { root: number; l: number[]; r: number[]; red: string }
export type Vars = Record<string, Val>
/** What every variable held just before a line ran. Line 0 marks the end of the program. */
export type TraceStep = {
  line: number; vars: Vars; stack: string[]; out: number
  /** the loop on this line runs on from here without being recorded */ fold?: boolean
  /** that loop is over: how many rounds ran unrecorded, null for a loop on one line. The variables are as it left them. */ ran?: number | null
  /** ...or its last round is about to begin, and is recorded */ last?: boolean
}
export type Trace = {
  pointers: [list: string, index: string, axis: number][]
  steps: TraceStep[]
  out: string
  error: { line: number | null; text: string } | null
  cut: boolean
  /** lines that read input */
  reads: number[]
  /** what the code's heapstr: comments say */
  hints?: Hints
  /** recorded again with each loop cut short after this many rounds, as the whole run didn't fit */
  folded?: number
}

/** Words for one step, kept by line and visit ("7#2") so they survive a change of input. */
export type Note = { say?: string; ask?: string }
export type BoardPage = { id: string; type: 'board'; title: string; board: unknown }
export type RunLang = 'python' | 'cpp' | 'csharp'
export type RunPage = {
  id: string; type: 'run'; title: string; code: string; input: string; notes: Record<string, Note>
  /** 'changes' leaves out steps where nothing happens, unless they have a note */
  show: 'all' | 'changes'
  /** Python when it isn't given */ lang?: RunLang
}
export type Page = BoardPage | RunPage
export type Lesson = { pages: Page[]; about?: string }

/** One step to show: a line, with the variables before and after it ran. */
export type Frame = {
  key: string; line: number; before: Vars; after: Vars; changed: Record<string, number[] | true>; stack: string[]; out: number
  /** how much had been printed before this step: what lies between is what it printed */ outBefore: number
  /** the rest of a long loop, run in one go: how many rounds, when that is known */ ran?: number | null
  /** the loop's last round follows, recorded */ last?: boolean
}

/** When a whole run doesn't fit in a recording, it is recorded again with each loop shown for this many rounds, and the rest of it run in one go. */
export const FOLD = 10
/** How long that second recording may run. An endless loop never ends cut short either: the first recording shows it. */
export const FOLD_MS = 6000

/** How many rounds each loop that was cut short ran unrecorded, in the order they came: what the recorders need to record the last round of each. */
export const cutRounds = (t: Trace): (number | null)[] => t.steps.filter(s => s.ran !== undefined).map(s => s.ran!)

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * When a container grows or shrinks, the places that hold something new: the end after a push,
 * nothing after a pop, and only the new value after an insert into a set, so the others stay calm.
 */
function arrived(was: unknown[], now: unknown[]): number[] {
  const key = (x: unknown) => JSON.stringify(x)
  const left = new Map<string, number>()
  for (const x of was) left.set(key(x), (left.get(key(x)) ?? 0) + 1)
  return now.flatMap((x, i) => { const n = left.get(key(x)) ?? 0; if (n) { left.set(key(x), n - 1); return [] } return [i] })
}

/** Names that changed, with the positions that did where that makes sense. */
export function diff(a: Vars, b: Vars): Frame['changed'] {
  const out: Frame['changed'] = {}
  for (const [k, v] of Object.entries(b)) {
    const was = a[k]
    if (same(was, v)) continue
    if (was && v.t !== 'big' && v.t !== 'scalar' && was.t === v.t && was.v.length === v.v.length)
      out[k] = v.v.flatMap((x, i) => (same(x, (was.v as unknown[])[i]) ? [] : [i]))
    else if (was && v.t !== 'big' && v.t !== 'scalar' && was.t === v.t) out[k] = arrived(was.v as unknown[], v.v as unknown[])
    else out[k] = true
  }
  return out
}

/**
 * Where the interesting part starts: reading the input is rarely the point. Reading ends where
 * something is printed, or more than four other lines run, between two reads, so a program
 * that reads inside its main loop (queries, test cases) still shows that loop.
 */
export function startOf(t: Trace): number {
  let first = 0, out = 0, gap: Set<number> | null = null
  for (let i = 0; i < t.steps.length; i++) {
    const s = t.steps[i]!
    if (!t.reads.includes(s.line)) { gap?.add(s.line); continue }
    if (gap && (gap.size > 4 || s.out > out)) break
    first = i + 1; gap = new Set(); out = s.out
  }
  return first >= t.steps.length - 1 ? 0 : first
}

/** Drops index variables left over from reading the input, which would point at things for no reason. */
export function settle(t: Trace): Trace {
  const from = startOf(t)
  if (!from) return t
  const start = t.steps[from]!.vars
  const idle = new Set(t.pointers.map(p => p[1]).filter(k => start[k] && t.steps.slice(from).every(s => same(s.vars[k], start[k]))))
  if (!idle.size) return t
  return {
    ...t, pointers: t.pointers.filter(p => !idle.has(p[1])),
    steps: t.steps.map((s, i) => (i < from ? s : { ...s, vars: Object.fromEntries(Object.entries(s.vars).filter(([k]) => !idle.has(k))) })),
  }
}

export function toFrames(t: Trace, show: RunPage['show'], notes: Record<string, Note> = {}): Frame[] {
  const first = startOf(t)
  const visits = new Map<number, number>()
  const out: Frame[] = []
  // The last round of a loop that was cut short is shown whole, up to the loop's check: it is there to be looked at.
  let whole: number | null = null
  t.steps.forEach((s, i) => {
    // The end of a loop that was cut short belongs to the step where that began.
    if (s.ran !== undefined) { whole = s.last ? s.line : null; return }
    if (!s.line) return
    const n = (visits.get(s.line) ?? 0) + 1
    visits.set(s.line, n)
    const next = t.steps[i + 1]
    if (i < first) return
    const after = next?.vars ?? s.vars
    const f: Frame = { key: `${s.line}#${n}`, line: s.line, before: s.vars, after, changed: diff(s.vars, after), stack: next?.stack ?? s.stack, out: next?.out ?? t.out.length, outBefore: s.out }
    if (s.fold) { f.ran = next?.ran ?? null; if (next?.last) f.last = true }
    const note = notes[f.key]
    const last = whole !== null
    if (s.line === whole) whole = null
    if (show === 'all' || s.fold || last || Object.keys(f.changed).length || f.out > s.out || note?.say || note?.ask || f.stack.length !== s.stack.length) out.push(f)
  })
  return out
}

export const emptyLesson = (id: string): Lesson => ({ pages: [{ id, type: 'board', title: '', board: null }] })
/** Accepts only what this app writes, since lessons are meant to be shared. */
export function checkLesson(x: unknown): Lesson | null {
  const pages = (x as Lesson | null)?.pages
  if (!Array.isArray(pages) || !pages.length) return null
  const ok = pages.every(p => typeof p?.id === 'string' && typeof p.title === 'string' && (p.type === 'board' ||
    (p.type === 'run' && typeof p.code === 'string' && typeof p.input === 'string' && typeof p.notes === 'object' && p.notes && ['all', 'changes'].includes(p.show) && [undefined, 'python', 'cpp', 'csharp'].includes(p.lang))))
  if (!ok) return null
  const about = (x as Lesson).about
  return {
    ...(typeof about === 'string' && about.trim() ? { about } : {}),
    pages: pages.map((p: Page) => (p.type === 'board' && p.board ? { ...p, board: { view: { x: 90, y: 110, z: 1 }, ...p.board, objs: cleanObjs(p.board) } } : p)),
  }
}

/** A lesson as one file, to send to someone or add to Heapstr. The files in lessons/ look the same. */
export const lessonToFile = (name: string, l: Lesson) => JSON.stringify({ name, about: l.about ?? '', pages: l.pages }, null, 1)
export function lessonFromFile(x: unknown): { name: string; lesson: Lesson } | null {
  const lesson = checkLesson(x), name = (x as { name?: unknown } | null)?.name
  return lesson && { name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : 'Untitled lesson', lesson }
}
