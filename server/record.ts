import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readCppTrace } from '../shared/cpptrace.ts'
import { readHints } from '../shared/hints.ts'
import { instrument } from '../shared/instrument.ts'
import { cutRounds, FOLD, FOLD_MS } from '../shared/lesson.ts'
import type { Trace } from '../shared/lesson.ts'
import { readReport } from './debug.ts'
import { exec } from './exec.ts'
import { build, csharpRecorder, listToolchains, prepareRecorder } from './toolchains.ts'

const HEADER = readFileSync(join(import.meta.dirname, 'recorder.h'), 'utf8')
const RECORDER_CS = readFileSync(join(import.meta.dirname, 'cstrace', 'Recorder.cs'), 'utf8')
/** Makes the first recording as quick as the rest. */
export const warmUp = () => { void prepareRecorder(HEADER); csharpRecorder().catch(() => {}) }
const RUN_MS = 15_000
const failed = (line: number | null, text: string): Trace => ({ pointers: [], steps: [], out: '', error: { line, text }, cut: false, reads: [] })

/** Records a run of a C++ program by compiling a copy that writes down its own variables. See recorder.h. */
export async function traceCpp(code: string, input: string, toolchain?: string): Promise<Trace> {
  const cpp = (await listToolchains()).filter(t => t.lang === 'cpp')
  const tc = cpp.find(t => t.id === toolchain) ?? cpp[0]
  if (!tc) throw new Error('Stepping through C++ needs a C++ compiler, and none was found on this computer.')
  if (!/\bmain\s*\(/.test(code)) return failed(null, 'There is no main function to run.')

  // Where the compiler objects to something that was added, that line goes without.
  const skip = new Set<number>()
  let log = '', fold = 0, whole: Trace | null = null
  for (let round = 0; round < 5; round++) {
    const made = instrument(code, skip, fold)
    const b = await build(tc.id, made.code, HEADER)
    if (b.ok) {
      /** One run. A recording that cuts loops short reads a first line of its own: the rounds each cut ran before, if known. */
      const once = async (lasts: (number | null)[] | null) => {
        const r = await b.program.run({ input: lasts ? `${lasts.map(n => n ?? -1).join(' ')}\n${input}` : input, timeout: fold ? FOLD_MS : RUN_MS, memoryMb: 1024 })
        if (whole && r.timedOut) return null
        const t = readCppTrace(r.stdout, made, input)
        if (!t) throw new Error(r.timedOut ? `This ran for over ${RUN_MS / 1000} seconds. Try a smaller input, or check for an endless loop.` : r.stderr.trim().split('\n').at(-1) || 'The recording failed.')
        if (r.timedOut && !t.error) t.error = { line: t.steps.at(-1)?.line || null, text: `Stopped after ${RUN_MS / 1000} seconds. Is there an endless loop?` }
        // The checks say more about a crash than the crash itself.
        const why = t.error && readReport(r.stderr)
        if (why) t.error = { line: why.line ?? t.error!.line, text: why.title }
        return { t, timedOut: r.timedOut }
      }
      const first = await once(fold ? [] : null)
      if (!first) return whole!
      const { t, timedOut } = first
      if (t.cut && !fold && !timedOut) { whole = t; fold = FOLD; continue }
      if (!fold) return t
      t.folded = fold
      // Now that each cut's rounds are known, once more, with the last round of each recorded in full.
      const ran = cutRounds(t)
      if (!ran.some(n => n !== null && n > 0)) return t
      const again = await once(ran).catch(() => null)
      if (!again || again.timedOut) return t
      again.t.folded = fold
      return again.t
    }
    log = b.log
    const bad = [...b.log.matchAll(/main\.cpp(?::|\()(\d+)(?::\d+)?\)?:? (?:fatal )?error/g)].map(m => Number(m[1])).filter(l => !skip.has(l))
    if (!round) {
      // Is it the program itself that doesn't compile?
      const own = await build(tc.id, code)
      if (!own.ok) {
        const m = /main\.cpp(?::(\d+):\d+|\((\d+)\)): (?:fatal )?error(?: C\d+)?: (.+)/.exec(own.log)
        return failed(m ? Number(m[1] ?? m[2]) : null, m ? `It doesn't compile: ${m[3]}` : `It doesn't compile.\n${own.log.slice(0, 600)}`)
      }
    }
    if (!bad.length) break
    for (const l of bad) skip.add(l)
  }
  // The compiler's own words go to the server's output, where they help find what the recorder got wrong.
  console.error(`The C++ recorder could not compile its copy of the program:\n${log.trim().slice(-3000)}`)
  throw new Error("This program uses something the C++ recorder can't follow yet. Running it still works.")
}

/**
 * Records a run of a C# program. cstrace/Instrument.cs makes a copy that writes down its own variables and compiles
 * it; cstrace/Recorder.cs, compiled in with it, writes the same steps as recorder.h does for C++.
 */
export async function traceCsharp(code: string, input: string, fold = 0, whole: Trace | null = null): Promise<Trace> {
  const cs = await csharpRecorder()
  if (!cs) throw new Error('Stepping through C# needs the .NET SDK, and none was found on this computer.')
  const dir = cs.scratch(), { skip, quiet } = readHints(code)
  try {
    const job = { code, usings: cs.usings, recorder: RECORDER_CS, refs: cs.refs, out: join(dir, 'main.dll'), skip, quiet, fold }
    const m = await exec(cs.dotnet, [cs.tool], { input: JSON.stringify(job), timeout: 60_000 })
    let made: { ok: true; pointers: Trace['pointers']; reads: number[] } | { ok: false; line?: number | null; text?: string; internal?: string }
    try { made = JSON.parse(m.stdout) } catch { throw new Error(m.timedOut ? 'Getting the C# program ready took too long.' : m.stderr.trim().split('\n')[0] || 'The C# recorder failed.') }
    if (!made.ok) {
      if (made.text) return failed(made.line ?? null, made.text)
      console.error('C# recorder:', made.internal)
      throw new Error("This program uses something the C# recorder can't follow yet. Running it still works.")
    }
    writeFileSync(join(dir, 'main.runtimeconfig.json'), cs.config)
    const once = async () => {
      const r = await exec(cs.dotnet, ['main.dll'], { cwd: dir, input, timeout: fold ? FOLD_MS : RUN_MS })
      if (whole && r.timedOut) return null
      const file = join(dir, 'heapstr-trace.jsonl')
      const from = { pointers: made.pointers, reads: made.reads, quiet }
      const t = readCppTrace(existsSync(file) ? readFileSync(file, 'utf8') : '', from, input)
        ?? (r.exit === 0 ? { ...from, steps: [], out: '', error: null, cut: false } : null)
      if (!t) throw new Error(r.timedOut ? `This ran for over ${RUN_MS / 1000} seconds. Try a smaller input, or check for an endless loop.` : r.stderr.trim().split('\n')[0] || 'The recording failed.')
      t.out = r.stdout.slice(0, 20000)
      if (r.timedOut && !t.error) t.error = { line: t.steps.at(-1)?.line || null, text: `Stopped after ${RUN_MS / 1000} seconds. Is there an endless loop?` }
      else if (!t.error && /stack overflow/i.test(r.stderr)) t.error = { line: t.steps.at(-1)?.line || null, text: 'Stack overflow: the recursion went too deep.' }
      return { t, timedOut: r.timedOut }
    }
    const first = await once()
    if (!first) return whole!
    const { t, timedOut } = first
    if (t.cut && !fold && !timedOut) return traceCsharp(code, input, FOLD, t)
    if (!fold) return t
    t.folded = fold
    // Now that each cut's rounds are known, once more, with the last round of each recorded in full.
    const ran = cutRounds(t)
    if (!ran.some(n => n !== null && n > 0)) return t
    writeFileSync(join(dir, 'heapstr-lasts.txt'), ran.map(n => n ?? -1).join(' '))
    const again = await once().catch(() => null)
    if (!again || again.timedOut) return t
    again.t.folded = fold
    return again.t
  } finally {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* still in use */ }
  }
}
