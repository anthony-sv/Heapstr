import type { DebugResult } from '../shared/types.ts'
import type { ExecResult } from './exec.ts'

/** Plain words for what AddressSanitizer found. */
const ADDRESS: [RegExp, string][] = [
  [/stack-overflow/, 'Recursion that goes too deep'],
  [/(heap|stack|global|container)\S*-overflow|underflow|index-out-of-bounds/, 'Reading or writing past the end of an array'],
  [/heap-use-after-free/, 'Using memory that was already freed'],
  [/stack-use-after/, 'Using a local variable that no longer exists'],
  [/double-free|not malloc/, 'Freeing memory twice'],
  [/SEGV/, 'Using a null or invalid pointer'],
  [/FPE/, 'Division by zero'],
  [/out of memory|allocation-size|requested allocation/, 'Asking for too much memory'],
]
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Finds the line and the reason in a report from the sanitizers or the checked standard library. */
export function readReport(text: string): { line: number | null; title: string } | null {
  // The innermost call that is in the program itself, not in the library it called.
  const frame = /^\s*#\d+ .*\bmain\.cpp:(\d+)/m.exec(text)
  const line = (n?: string) => (n ? Number(n) : frame ? Number(frame[1]) : null)
  const checked = /^Error: ([\s\S]*?)\.?[ \t]*(?:\r?\n[ \t]*\r?\n|$(?![\s\S]))/m.exec(text)
  if (checked && /debug\/|In function:/.test(text)) return { line: line(), title: upper(checked[1]!.replace(/\s+/g, ' ')) }
  const undefined_ = /main\.cpp:(\d+):\d+: runtime error: (.+)/.exec(text) ?? /^[^\n:]*:\d+:\d+: runtime error: (.+)/m.exec(text)
  if (undefined_) {
    const [n, why] = undefined_.length > 2 ? [undefined_[1], undefined_[2]!] : [undefined, undefined_[1]!]
    return { line: line(n), title: /insufficient space/.test(why) ? 'Reading or writing past the end of an array' : /null pointer/.test(why) ? 'Using a null pointer' : upper(why.trim()) }
  }
  const standard = /\/([\w.]+):\d+: .*Assertion '(.+)' failed/.exec(text)
  if (standard) return { line: line(), title: /size\(\)/.test(standard[2]!) ? 'Reading or writing past the end of a container' : /empty\(\)/.test(standard[2]!) ? 'Taking something from an empty container' : `A check in the standard library failed: ${standard[2]}` }
  const address = /ERROR: AddressSanitizer:? (.+)/.exec(text)
  if (address) {
    // An uncaught exception or a failed assert also ends here, and says why itself.
    const thrown = /terminate called after throwing an instance of '([^']+)'(?:\s+what\(\):\s*(.+))?/.exec(text)
    const assertion = /Assertion [`'](.+)' failed/.exec(text)
    if (thrown) return { line: line(), title: `Uncaught ${thrown[1]}${thrown[2] ? `: ${thrown[2].trim()}` : ''}` }
    if (assertion) return { line: line(), title: `assert(${assertion[1]}) failed` }
    return { line: line(), title: ADDRESS.find(([re]) => re.test(address[1]!))?.[1] ?? upper(address[1]!.split(' on ')[0]!) }
  }
  return null
}

export function explainDebug(r: ExecResult, limit: number): DebugResult {
  const found = readReport(r.stderr)
  const log = r.stderr.trim().replace(/\/\S*\/(?=main\b)/g, '').slice(0, 20_000)
  if (found) return { found: true, ...found, log }
  if (r.timedOut) return { found: false, line: null, title: `No memory error or overflow in the first ${limit / 1000} seconds, then it was stopped`, log }
  if (r.exit) return { found: true, line: null, title: `Ended with code ${r.exit}, without a memory error or overflow`, log }
  return { found: false, line: null, title: 'No memory error, overflow or bad index on this test', log }
}
