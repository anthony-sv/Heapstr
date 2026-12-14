import type { Meta, RunEvent, RunResult, ScratchResult, Slot, StressEvent, Test, Verdict } from '../shared/types.ts'
import { parseConstraints } from '../shared/constraints.ts'
import { generate, Rng } from '../shared/generate.ts'
import type { ArrayStyle, TreeStyle } from '../shared/generate.ts'
import { parseShape } from '../shared/shape.ts'
import { build, langOf } from './toolchains.ts'
import type { Program } from './toolchains.ts'
import type { ExecResult } from './exec.ts'
import { readCode } from './store.ts'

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

const verdictOf = (r: ExecResult, limit: number, expected: string | null, checker: Meta['checker']): Verdict =>
  r.timedOut || r.ms > limit ? 'TLE' : r.exit !== 0 || r.truncated ? 'RE' : expected === null ? 'RAN' : same(r.stdout, expected, checker) ? 'AC' : 'WA'

const explain = (r: ExecResult) => {
  const code = r.exit === null ? 0 : r.exit >>> 0
  const why = r.truncated ? 'Stopped: printed more than 16 MB.' : r.timedOut ? '' :
    code === 139 || code === 0xc0000005 ? 'Segmentation fault (exit 139): an index out of bounds, or a null pointer.' :
      code === 0xc00000fd ? 'Stack overflow.' : code === 134 ? 'Aborted: an assertion, an uncaught exception, or out of memory.' :
        code === 136 || code === 0xc0000094 ? 'Arithmetic error: probably division by zero.' : code ? `Exited with code ${code}.` : ''
  return [why, r.stderr.trim()].filter(Boolean).join('\n')
}

async function prepare(meta: Meta, slot: Slot, emit: (e: RunEvent & StressEvent) => void): Promise<Program | null> {
  const tc = meta.toolchain[slot]
  const lang = await langOf(tc)
  const source = lang && readCode(meta.id, slot, lang)
  if (!source?.trim()) {
    emit({ type: 'error', message: slot === 'brute' ? 'Write a brute force first. It can be slow, as long as it is right.' : 'Write a solution first.' })
    return null
  }
  emit({ type: 'compiling', slot })
  const b = await build(tc, source)
  if (b.ok) return b.program
  emit({ type: 'compile-error', slot, log: b.log })
  return null
}

export async function runTests(meta: Meta, slot: Slot, tests: Test[], emit: (e: RunEvent) => void, stopped: () => boolean) {
  const program = await prepare(meta, slot, emit)
  if (!program) return
  for (const t of tests) {
    if (stopped()) return
    // Run a little past the limit so a near miss shows its real time.
    const r = await program.run({ input: t.input, timeout: meta.timeLimit * 1.5 + 200, memoryMb: meta.memoryLimit })
    const result: RunResult = {
      testId: t.id, ms: Math.round(r.ms), exit: r.exit, stderr: explain(r).slice(0, 20_000),
      verdict: verdictOf(r, meta.timeLimit, t.output.trim() ? t.output : null, meta.checker),
      output: r.stdout.length > PREVIEW ? r.stdout.slice(0, PREVIEW) + '\n… (cut)' : r.stdout,
    }
    emit({ type: 'result', result })
  }
  emit({ type: 'done' })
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

/**
 * Inputs start tiny and grow, so the first failure is already close to minimal.
 * After a failure it keeps trying inputs no larger than the best one to shrink it further.
 */
export async function stress(meta: Meta, total: number, emit: (e: StressEvent) => void, stopped: () => boolean) {
  const shape = parseShape(meta.shape)
  if (!shape.items.length) return emit({ type: 'error', message: 'Describe the input format first, so tests can be generated.' })
  const c = parseConstraints(meta.constraints)
  const solution = await prepare(meta, 'solution', emit)
  if (!solution) return
  const brute = await prepare(meta, 'brute', emit)
  if (!brute) return

  type Failure = Extract<StressEvent, { type: 'failure' }>
  const seed0 = (Date.now() & 0x7fffffff) >>> 0
  // Brute forces often depend on the values themselves, so back off from sizes they can't handle.
  let valueCaps = [2, 5, 10, 100, 1e9]
  const attempt = async (i: number, cap: number): Promise<Failure | 'ok' | 'stop'> => {
    const rng = new Rng(seed0 + i * 7919)
    const valueCap = valueCaps[rng.int(0, valueCaps.length - 1)]!
    const input = generate(shape, c, {
      seed: rng.next(), size: 'small', cap, valueCap,
      array: ARR[rng.int(0, ARR.length - 1)]!, tree: TREE[rng.int(0, TREE.length - 1)]!,
    })
    const runBrute = () => brute.run({ input, timeout: 3000, memoryMb: Math.max(512, meta.memoryLimit) })
    let want = await runBrute()
    // A busy computer can make one run slow, so time limits only count when they're missed twice.
    if (want.timedOut && valueCap === valueCaps[0]) want = await runBrute()
    if (want.timedOut || want.exit !== 0 || want.truncated) {
      if (valueCap > valueCaps[0]!) { valueCaps = valueCaps.filter(v => v < valueCap); return 'ok' }
      emit({ type: 'error', message: `The brute force ${want.timedOut ? 'took over 3 s' : 'crashed'} on this input:\n${input.slice(0, 1000)}\n${explain(want)}` })
      return 'stop'
    }
    const runSolution = () => solution.run({ input, timeout: meta.timeLimit * 1.5 + 200, memoryMb: meta.memoryLimit })
    let got = await runSolution()
    if (got.timedOut || got.ms > meta.timeLimit) got = await runSolution()
    const verdict = verdictOf(got, meta.timeLimit, want.stdout, meta.checker)
    return verdict === 'AC' ? 'ok' : { type: 'failure', input, expected: want.stdout, actual: got.stdout.slice(0, PREVIEW), verdict, stderr: explain(got), foundAt: i + 1 }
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
