import type { Lesson } from './lesson.ts'
import type { Preview } from './preview.ts'

export type Lang = 'cpp' | 'python' | 'csharp' | 'java'
export type Slot = 'solution' | 'brute'
export type Toolchain = { id: string; lang: Lang; label: string }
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
  checker: 'tokens' | 'float'
  toolchain: Record<Slot, string>
  created: string
  /** false for a lesson from someone else's file, until you allow its code to run */
  trusted?: boolean
}
/** An entry on the home screen. */
export type Item = Meta & { updated: number; preview: Preview }
export type Problem = Meta & { tests: Test[]; code: Record<Slot, Partial<Record<Lang, string>>>; board: unknown; statement: string; lesson: Lesson | null }
export type Verdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'RAN'
export type RunResult = { testId: string; verdict: Verdict; ms: number; output: string; stderr: string; exit: number | null }
/** One run of a code block on the board. `error` can be a warning when ok is true. */
export type ScratchResult = { ok: boolean; output: string; error: string; ms: number | null }
export type RunEvent =
  | { type: 'compiling'; slot: Slot }
  | { type: 'compile-error'; slot: Slot; log: string }
  | { type: 'result'; result: RunResult }
  | { type: 'error'; message: string }
  | { type: 'done' }
export type StressEvent =
  | Exclude<RunEvent, { type: 'result' }>
  | { type: 'progress'; done: number; total: number; shrinking: boolean }
  | { type: 'failure'; input: string; expected: string; actual: string; verdict: Verdict; stderr: string; foundAt: number }
  | { type: 'clean'; total: number }
