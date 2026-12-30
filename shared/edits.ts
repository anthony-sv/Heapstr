export type Edit = { from: number; to: number; insert: string }

/** The changes that turn one text into another that differs only in its spaces and line breaks, so the cursor stays at its word. */
export function spaceEdits(a: string, b: string): Edit[] {
  const out: Edit[] = [], gap = /\s*/y
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    gap.lastIndex = i; const x = gap.exec(a)![0]
    gap.lastIndex = j; const y = gap.exec(b)![0]
    if (x !== y) out.push({ from: i, to: i + x.length, insert: y })
    i += x.length; j += y.length
    if (i >= a.length && j >= b.length) break
    if (a[i] !== b[j]) return [{ from: 0, to: a.length, insert: b }]
    i++; j++
  }
  return out
}

/** Puts `// heapstr: skip` and `end` around lines, or takes them away when they are there. Lines count from 1. */
export function skipEdits(code: string, from: number, to: number, mark: '//' | '#'): Edit[] {
  const lines = code.split('\n'), starts = [0]
  for (const l of lines) starts.push(starts.at(-1)! + l.length + 1)
  const is = (n: number, what: string) => new RegExp(`^\\s*(//|#)\\s*heapstr\\s*:\\s*${what}\\s*$`, 'i').test(lines[n - 1] ?? '')
  const drop = (n: number): Edit => (n < lines.length ? { from: starts[n - 1]!, to: starts[n]!, insert: '' } : { from: Math.max(0, starts[n - 1]! - 1), to: code.length, insert: '' })
  // Inside a skipped part already: the nearest skip above, with nothing ending it before here.
  for (let up = from; up >= 1; up--) {
    if (up < from && is(up, 'end')) break
    if (!is(up, 'skip')) continue
    let down = Math.max(to, up + 1)
    while (down <= lines.length && !is(down, 'end') && !is(down, 'skip')) down++
    if (is(down, 'end')) return [drop(up), drop(down)]
    if (from <= up + 1) return [drop(up)]
    break
  }
  while (from < to && !lines[from - 1]!.trim()) from++
  while (to > from && !lines[to - 1]!.trim()) to--
  const indent = /^\s*/.exec(lines[from - 1]!)![0]
  return [{ from: starts[from - 1]!, to: starts[from - 1]!, insert: `${indent}${mark} heapstr: skip\n` }, { from: starts[to]! - 1, to: starts[to]! - 1, insert: `\n${indent}${mark} heapstr: end` }]
}
