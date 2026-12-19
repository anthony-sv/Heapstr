import type { Check, Meta, RunEvent, RunResult, ScratchResult, Slot, StressEvent, Test, Verdict } from '../shared/types.ts'
import { parseConstraints } from '../shared/constraints.ts'
import { generate, Rng } from '../shared/generate.ts'
import type { ArrayStyle, TreeStyle } from '../shared/generate.ts'
import { parseShape } from '../shared/shape.ts'
import { build, canDebug, checkedCpp, langOf } from './toolchains.ts'
import { readReport } from './debug.ts'
import { readCompile } from './library.ts'
import type { Program } from './toolchains.ts'
import type { ExecResult } from './exec.ts'
import { readCode, ROOT, toolOf } from './store.ts'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PREVIEW = 200_000

export function same(a: string, b: string, checker: Meta['checker']): boolean {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean)
  if (x.length !== y.length) return false
  return x.every((v, i) => {
    const w = y[i]!
    if (v === w) return true
    if (checker !== 'float') return false
    const p = Number(v), q = Number(w)
    return Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(q))
  })
}

type Judged = { verdict: Verdict; note?: string }
type Judge = (r: ExecResult, input: string, expected: string | null) => Promise<Judged>
const CHECK_MS = 10_000
/** An uncaught exception also ends Python and Java with code 1, which would look like "wrong answer". */
const CRASH = /^Traceback \(most recent call last\)|^Exception in thread/m

/**
 * A custom checker gets three file names: the input, the program's output and the expected answer.
 * It ends with 0 to accept and 1 (or 2) to reject, the same convention as testlib.
 */
async function custom(checker: Program, input: string, output: string, answer: string): Promise<Judged> {
  const c = await checker.run({ input: '', timeout: CHECK_MS, memoryMb: 1024, files: [['input.txt', input], ['output.txt', output], ['answer.txt', answer]] })
  const note = [c.stdout, c.stderr].map(s => s.trim()).filter(Boolean).join('\n').slice(0, 4000) || undefined
  if (c.timedOut) return { verdict: 'JE', note: `The checker took over ${CHECK_MS / 1000} seconds.` }
  if (c.exit === 0) return { verdict: 'AC', note }
  if ((c.exit === 1 || c.exit === 2) && !CRASH.test(c.stderr)) return { verdict: 'WA', note }
  return { verdict: 'JE', note: explain(c) || 'The checker crashed.' }
}

async function judgeFor(meta: Meta, emit: (e: RunEvent & StressEvent) => void): Promise<Judge | null> {
  const checker = meta.checker === 'custom' ? await prepare(meta, 'checker', emit) : undefined
  if (checker === null) return null
  return async (r, input, expected) => {
    if (r.timedOut || r.ms > meta.timeLimit) return { verdict: 'TLE' }
    if (overMemory(r, meta.memoryLimit)) return { verdict: 'MLE' }
    if (r.exit !== 0 || r.truncated) return { verdict: 'RE' }
    if (expected === null) return { verdict: 'RAN' }
    if (checker) return custom(checker, input, r.stdout, expected)
    return { verdict: same(r.stdout, expected, meta.checker) ? 'AC' : 'WA' }
  }
}

/** Used more than the limit, or crashed asking for more than it was allowed. */
const NO_MEMORY = /std::bad_alloc|MemoryError|OutOfMemoryError|OutOfMemoryException/
export const overMemory = (r: ExecResult, limitMb: number) => (r.kb !== undefined && r.kb > limitMb * 1024) || (r.exit !== 0 && NO_MEMORY.test(r.stderr))

const explain = (r: ExecResult) => {
  const code = r.exit === null ? 0 : r.exit >>> 0
  const why = r.truncated ? 'Stopped: printed more than 16 MB.' : r.timedOut ? '' :
    code === 139 || code === 0xc0000005 ? 'Segmentation fault (exit 139): an index out of bounds, or a null pointer.' :
      code === 0xc00000fd ? 'Stack overflow.' : code === 134 ? 'Aborted: an assertion, an uncaught exception, or out of memory.' :
        code === 136 || code === 0xc0000094 ? 'Arithmetic error: probably division by zero.' : code ? `Exited with code ${code}.` : ''
  return [why, r.stderr.trim()].filter(Boolean).join('\n')
}

/** Checkers written for Codeforces include testlib.h. Put a copy in the workspace folder and they work here. */
function withTestlib(source: string): string {
  const path = join(ROOT, 'testlib.h')
  return /^\s*#\s*include\s*["<]testlib\.h[">]/m.test(source) && existsSync(path)
    ? source.replace(/^\s*#\s*include\s*["<]testlib\.h[">].*$/m, () => `#line 1 "testlib.h"\n${readFileSync(path, 'utf8')}\n#line 2 "checker"`) : source
}

async function prepare(meta: Meta, slot: Slot, emit: (e: RunEvent & StressEvent) => void): Promise<Program | null> {
  const tc = toolOf(meta, slot)
  const lang = await langOf(tc)
  const source = lang && readCode(meta.id, slot, lang)
  if (!source?.trim()) {
    emit({ type: 'error', message: slot === 'generator' ? 'Write the generator first, or let Heapstr make the inputs from the input format.' : slot === 'brute' ? 'Write a brute force first. It can be slow, as long as it is right.' : slot === 'checker' ? 'Write the checker first, or compare answers another way under Constraints.' : 'Write a solution first.' })
    return null
  }
  emit({ type: 'compiling', slot })
  const b = await build(tc, slot === 'checker' || slot === 'generator' ? withTestlib(source) : source)
  if (b.ok) {
    if (b.warnings) emit({ type: 'warnings', slot, log: b.warnings })
    return b.program
  }
  emit({ type: 'compile-error', slot, log: b.log })
  return null
}

export async function runTests(meta: Meta, slot: Slot, tests: Test[], emit: (e: RunEvent) => void, stopped: () => boolean) {
  const program = await prepare(meta, slot, emit)
  if (!program) return
  const judge = await judgeFor(meta, emit)
  if (!judge) return
  const ran: [Test, Verdict][] = []
  for (const t of tests) {
    if (stopped()) return
    emit({ type: 'running', testId: t.id })
    // Run a little past the limit so a near miss shows its real time.
    const r = await program.run({ input: t.input, timeout: meta.timeLimit * 1.5 + 200, memoryMb: meta.memoryLimit })
    const result: RunResult = {
      testId: t.id, ms: Math.round(r.ms), ...(r.kb !== undefined ? { kb: r.kb } : {}), exit: r.exit, stderr: explain(r).slice(0, 20_000),
      ...await judge(r, t.input, t.output.trim() ? t.output : null),
      output: r.stdout.slice(0, PREVIEW), ...(r.stdout.length > PREVIEW ? { bytes: Buffer.byteLength(r.stdout) } : {}),
    }
    emit({ type: 'result', result })
    ran.push([t, result.verdict])
  }
  // After every test has its verdict, so the checks never slow down the times you see.
  if (readCompile().checks && await langOf(toolOf(meta, slot)) === 'cpp' && await canDebug()) await check(meta, slot, ran, emit, stopped)
  emit({ type: 'done' })
}

/** The checked build is several times slower, and the checked standard library more on some calls. */
export const checkMs = (timeLimit: number) => Math.min(10_000, Math.max(3_000, timeLimit * 5))

/** Reads what a run with checks says. Null when it found nothing and finished. */
export function readCheck(r: ExecResult, ms: number): Check | null {
  const log = r.stderr.trim().replace(/\/\S*\/(?=main\b)/g, '').slice(0, 20_000)
  const found = readReport(r.stderr)
  if (found) return { found: true, ...found, log }
  if (r.timedOut) return { found: false, line: null, title: `Checks stopped after ${ms / 1000} s`, log }
  return null
}

/** Runs each test again with the sanitizers and the checked standard library, and says what they found. */
async function check(meta: Meta, slot: Slot, ran: [Test, Verdict][], emit: (e: RunEvent) => void, stopped: () => boolean) {
  // Too slow already: with checks it would only run out of time.
  const todo = ran.filter(([, v]) => v !== 'TLE' && v !== 'MLE')
  const source = readCode(meta.id, slot, 'cpp')
  if (!todo.length || !source) return
  emit({ type: 'checking' })
  const c = await checkedCpp(source).catch(() => null)
  if (!c) return
  if (!c.ok) return emit({ type: 'error', message: "The checks for overflow and bad memory didn't run: this code doesn't compile with -D_GLIBCXX_DEBUG and the sanitizers. You can turn them off in Settings, under C++ compiler." })
  const ms = checkMs(meta.timeLimit)
  try {
    for (const [t] of todo) {
      if (stopped()) return
      emit({ type: 'checking', testId: t.id })
      const found = readCheck(await c.run(t.input, ms), ms)
      if (found) emit({ type: 'check', testId: t.id, check: found })
    }
  } finally { c.close() }
}

const SCRATCH_MS = 10_000

/** Compiles and runs loose code from the board, without a problem around it. */
export async function runScratch(toolchain: string, code: string, input: string): Promise<ScratchResult> {
  if (!code.trim()) return { ok: false, output: '', error: 'Write some code first.', ms: null }
  const b = await build(toolchain, code)
  if (!b.ok) return { ok: false, output: '', error: b.log, ms: null }
  const r = await b.program.run({ input, timeout: SCRATCH_MS, memoryMb: 1024 })
  const why = r.timedOut ? `Stopped after ${SCRATCH_MS / 1000} seconds.` : ''
  return { ok: !r.timedOut && !r.truncated && r.exit === 0, output: r.stdout.slice(0, PREVIEW), error: [why, explain(r)].filter(Boolean).join('\n').slice(0, 20_000), ms: Math.round(r.ms) }
}

const ARR: ArrayStyle[] = ['random', 'random', 'random', 'few', 'equal', 'inc', 'dec', 'zigzag']
const TREE: TreeStyle[] = ['random', 'random', 'path', 'star', 'binary', 'caterpillar']

const GENERATE_MS = 10_000
type Made = { input: string } | { error: string }

/** Your generator is given a seed and a size, and prints one input. */
async function runGenerator(g: Program, seed: number, size: number): Promise<Made> {
  const r = await g.run({ input: '', timeout: GENERATE_MS, memoryMb: 1024, args: [seed, size] })
  if (r.timedOut) return { error: `The generator took over ${GENERATE_MS / 1000} s with seed ${seed} and size ${size}.` }
  if (r.exit !== 0 || r.truncated) return { error: `The generator crashed with seed ${seed} and size ${size}.\n${explain(r)}` }
  if (!r.stdout.trim()) return { error: `The generator printed nothing with seed ${seed} and size ${size}.` }
  return { input: r.stdout.replace(/\r\n/g, '\n') }
}

/** One input from your generator, to save as a test. */
export async function generateOne(meta: Meta, seed: number, size: number): Promise<{ input: string } | { error: string; log?: string }> {
  let error = '', log: string | undefined
  const g = await prepare(meta, 'generator', e => { if (e.type === 'compile-error') { error = "The generator doesn't compile"; log = e.log } else if (e.type === 'error') error = e.message })
  return g ? runGenerator(g, seed, size) : { error, log }
}

/** Where stress testing gets its inputs: your generator, or the input format. */
async function inputsFor(meta: Meta, emit: (e: StressEvent) => void): Promise<((rng: Rng, cap: number, valueCap: number) => Promise<Made>) | null> {
  if (meta.inputs === 'custom') {
    const g = await prepare(meta, 'generator', emit as (e: RunEvent & StressEvent) => void)
    return g && ((rng, cap) => runGenerator(g, rng.int(1, 1e9), cap))
  }
  const shape = parseShape(meta.shape)
  if (!shape.items.length) { emit({ type: 'error', message: 'Describe the input format first, so tests can be generated.' }); return null }
  const c = parseConstraints(meta.constraints)
  return async (rng, cap, valueCap) => ({ input: generate(shape, c, {
    seed: rng.next(), size: 'small', cap, valueCap,
    array: ARR[rng.int(0, ARR.length - 1)]!, tree: TREE[rng.int(0, TREE.length - 1)]!,
  }) })
}

/**
 * Inputs start tiny and grow, so the first failure is already close to minimal.
 * After a failure it keeps trying inputs no larger than the best one to shrink it further.
 */
export async function stress(meta: Meta, total: number, emit: (e: StressEvent) => void, stopped: () => boolean, which: Slot = 'solution') {
  const inputs = await inputsFor(meta, emit)
  if (!inputs) return
  const solution = await prepare(meta, which, emit)
  if (!solution) return
  const brute = await prepare(meta, 'brute', emit)
  if (!brute) return

  const judge = await judgeFor(meta, emit)
  if (!judge) return

  type Failure = Extract<StressEvent, { type: 'failure' }>
  const seed0 = (Date.now() & 0x7fffffff) >>> 0
  // Brute forces often depend on the values themselves, so back off from sizes they can't handle.
  let valueCaps = [2, 5, 10, 100, 1e9]
  const attempt = async (i: number, cap: number): Promise<Failure | 'ok' | 'stop'> => {
    const rng = new Rng(seed0 + i * 7919)
    const valueCap = valueCaps[rng.int(0, valueCaps.length - 1)]!
    const made = await inputs(rng, cap, valueCap)
    if ('error' in made) { emit({ type: 'error', message: made.error }); return 'stop' }
    const { input } = made
    const runBrute = () => brute.run({ input, timeout: 3000, memoryMb: Math.max(512, meta.memoryLimit) })
    let want = await runBrute()
    // A busy computer can make one run slow, so time limits only count when they're missed twice.
    if (want.timedOut && (meta.inputs === 'custom' || valueCap === valueCaps[0])) want = await runBrute()
    if (want.timedOut || want.exit !== 0 || want.truncated) {
      if (meta.inputs !== 'custom' && valueCap > valueCaps[0]!) { valueCaps = valueCaps.filter(v => v < valueCap); return 'ok' }
      emit({ type: 'error', message: `The brute force ${want.timedOut ? 'took over 3 s' : 'crashed'} on this input:\n${input.slice(0, 1000)}\n${explain(want)}` })
      return 'stop'
    }
    const runSolution = () => solution.run({ input, timeout: meta.timeLimit * 1.5 + 200, memoryMb: meta.memoryLimit })
    let got = await runSolution()
    if (got.timedOut || got.ms > meta.timeLimit) got = await runSolution()
    const { verdict, note } = await judge(got, input, want.stdout)
    if (verdict === 'JE') {
      emit({ type: 'error', message: `The checker failed on this input:\n${input.slice(0, 1000)}\n${note ?? ''}` })
      return 'stop'
    }
    return verdict === 'AC' ? 'ok' : { type: 'failure', input, expected: want.stdout, actual: got.stdout.slice(0, PREVIEW), ...(got.stdout.length > PREVIEW ? { bytes: Buffer.byteLength(got.stdout) } : {}), verdict, note, stderr: explain(got), foundAt: i + 1 }
  }

  for (let i = 0; i < total; i++) {
    if (stopped()) return
    const cap = 1 + Math.floor((i / total) * 10)
    const r = await attempt(i, cap)
    if (r === 'stop') return
    if (r !== 'ok') {
      let best = r
      const tries = 60
      for (let k = 0; k < tries && !stopped(); k++) {
        emit({ type: 'progress', done: k, total: tries, shrinking: true })
        const s = await attempt(total + k, 1 + Math.floor((k / tries) * cap))
        if (s === 'stop') break
        if (s !== 'ok' && s.input.length < best.input.length) best = { ...s, foundAt: r.foundAt }
      }
      emit(best)
      return emit({ type: 'done' })
    }
    emit({ type: 'progress', done: i + 1, total, shrinking: false })
  }
  emit({ type: 'clean', total })
  emit({ type: 'done' })
}
