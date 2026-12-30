import type { Lesson } from './lesson.ts'
import type { Preview } from './preview.ts'

export type Lang = 'cpp' | 'python' | 'csharp' | 'java'
/** Where code goes. A problem can have more solutions than the first: solution-2, solution-3 and so on. */
export type Slot = 'solution' | 'brute' | 'checker' | 'generator' | `solution-${number}`
export const isSlot = (s: unknown): s is Slot => typeof s === 'string' && /^(solution(-([2-9]|[1-9]\d))?|brute|checker|generator)$/.test(s)
export const isSolution = (s: Slot) => s === 'solution' || s.startsWith('solution-')
/** A solution as it is listed: its slot and the name it was given. */
export type Solution = { slot: Slot; name: string }
/** Time spent on a problem: what is counted so far, and since when it has been running, if it is. */
export type Timer = { ms: number; since?: number }
export type Toolchain = { id: string; lang: Lang; label: string }
/** How C++ is compiled. Extra flags are for GCC only. */
export type CompileSettings = { std: '17' | '20' | '23'; /** define LOCAL, for debug output that only shows on your own computer */ local: boolean; warnings: boolean; /** run each test again with the sanitizers and the checked standard library */ checks: boolean; extra: string }
export const COMPILE_DEFAULTS: CompileSettings = { std: '23', local: true, warnings: true, checks: true, extra: '' }
export type Test = { id: string; input: string; output: string; note?: string }
export type Meta = {
  id: string
  /** a board is only a whiteboard; it can become a problem later */
  kind: 'problem' | 'board' | 'lesson'
  name: string
  group: string
  url: string
  timeLimit: number // ms
  memoryLimit: number // MB
  constraints: string
  shape: string
  /** how answers are compared; custom runs the program in the checker slot */
  checker: 'tokens' | 'float' | 'custom'
  /** where stress testing gets its inputs; custom runs the program in the generator slot */
  inputs: 'format' | 'custom'
  toolchain: Record<Slot, string>
  /** the solutions in the order shown; just the first one when absent */
  solutions?: Solution[]
  timer?: Timer
  /** the folder it is shown in on the home screen; at the top when absent */
  place?: string
  /** how it is going: still trying, solved, or to come back to after a contest */
  status?: Status
  /** when it was marked solved, for the stats */
  solvedAt?: string
  /** topics, such as dp or graphs, in lower case */
  tags?: string[]
  /** a Codeforces-style difficulty, such as 1600 */
  rating?: number
  created: string
  /** false for a lesson from someone else's file, until you allow its code to run */
  trusted?: boolean
}
export type Status = 'trying' | 'solved' | 'upsolve'
export const STATUSES: Status[] = ['trying', 'solved', 'upsolve']
/** A folder on the home screen. Only a way of showing things: their files stay where they are. */
export type Folder = { id: string; name: string; /** the folder it is in; at the top when absent */ parent?: string }
/** An entry on the home screen. */
export type Item = Meta & { updated: number; preview: Preview }
export type Problem = Meta & { tests: Test[]; code: Record<Slot, Partial<Record<Lang, string>>>; board: unknown; statement: string; lesson: Lesson | null }
export type Verdict = 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'RAN' | /** the checker itself failed */ 'JE'
export type RunResult = { testId: string; verdict: Verdict; ms: number; /** the most memory it used, when that could be measured */ kb?: number; output: string; /** the full size of the output in bytes, when `output` holds only its start */ bytes?: number; stderr: string; exit: number | null; /** what a custom checker had to say */ note?: string; /** what the run with checks found */ check?: Check }
/** A run of a test with the sanitizers on. `found` is false when it was stopped before it could finish. */
export type Check = { found: boolean; line: number | null; title: string; log: string }
/** One run of a code block on the board. `error` can be a warning when ok is true. */
export type ScratchResult = { ok: boolean; output: string; error: string; ms: number | null }
/** What a C++ run with every check switched on had to say. */
export type DebugResult = { found: boolean; line: number | null; title: string; log: string }
export type RunEvent =
  | { type: 'compiling'; slot: Slot }
  | { type: 'compile-error'; slot: Slot; log: string }
  | { type: 'result'; result: RunResult }
  | { type: 'warnings'; slot: Slot; log: string }
  | { type: 'running'; testId: string }
  | { type: 'checking'; /** absent while the checked build compiles */ testId?: string }
  | { type: 'check'; testId: string; check: Check }
  | { type: 'error'; message: string }
  | { type: 'done' }
export type StressEvent =
  | Exclude<RunEvent, { type: 'result' | 'running' | 'checking' | 'check' }>
  | { type: 'progress'; done: number; total: number; shrinking: boolean }
  | { type: 'failure'; input: string; expected: string; actual: string; /** the full size of the actual output, when only its start is kept */ bytes?: number; verdict: Verdict; stderr: string; note?: string; foundAt: number }
  | { type: 'clean'; total: number }

export type FormatStyle = { /** spaces for each level */ tab: number; /** where an opening brace goes: at the end of the line, or on the next */ braces: 'same' | 'next' }
export type Formatted = { code: string } | { error: string; line?: number } | { /** what has to be installed first */ missing: string }
