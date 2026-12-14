import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readCppTrace } from '../shared/cpptrace.ts'
import { instrument } from '../shared/instrument.ts'
import type { Trace } from '../shared/lesson.ts'
import { readReport } from './debug.ts'
import { build, listToolchains, prepareRecorder } from './toolchains.ts'

const HEADER = readFileSync(join(import.meta.dirname, 'recorder.h'), 'utf8')
/** Makes the first recording as quick as the rest. */
export const warmUp = () => prepareRecorder(HEADER)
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
  for (let round = 0; round < 4; round++) {
    const made = instrument(code, skip)
    const b = await build(tc.id, made.code, HEADER)
    if (b.ok) {
      const r = await b.program.run({ input, timeout: RUN_MS, memoryMb: 1024 })
      const t = readCppTrace(r.stdout, made, input)
      if (!t) throw new Error(r.timedOut ? `This ran for over ${RUN_MS / 1000} seconds. Try a smaller input, or check for an endless loop.` : r.stderr.trim().split('\n').at(-1) || 'The recording failed.')
      if (r.timedOut && !t.error) t.error = { line: t.steps.at(-1)?.line || null, text: `Stopped after ${RUN_MS / 1000} seconds. Is there an endless loop?` }
      // The checks say more about a crash than the crash itself.
      const why = t.error && readReport(r.stderr)
      if (why) t.error = { line: why.line ?? t.error!.line, text: why.title }
      return t
    }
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
  throw new Error("This program uses something the C++ recorder can't follow yet. Running it still works.")
}
