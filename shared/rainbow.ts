// Which brackets belong together, and how deep each line is indented.

export type Bracket = { at: number; /** how many brackets are open around it, from 0 */ level: number; /** nothing to pair it with */ bad?: true }
type Span = readonly [from: number, to: number]
const CLOSES: Record<string, string> = { ')': '(', ']': '[', '}': '{', '>': '<' }

/**
 * Every bracket outside strings and comments (`skip`), with its depth. `angles` are the places of < and > that hold
 * template arguments. What is inside `apart`, such as a #define, pairs up on its own. Both lists of spans run in order.
 */
export function pairUp(text: string, skip: readonly Span[], angles: ReadonlySet<number> = new Set(), apart: readonly Span[] = []): Bracket[] {
  const out: Bracket[] = [], outer: Bracket[] = []
  let stack = outer, s = 0, p = 0
  for (const m of text.matchAll(/[()[\]{}<>]/g)) {
    const at = m.index, c = m[0]
    while (s < skip.length && skip[s]![1] <= at) s++
    if (s < skip.length && skip[s]![0] <= at) continue
    if ((c === '<' || c === '>') && !angles.has(at)) continue
    while (p < apart.length && apart[p]![1] <= at) { p++; stack = outer }
    if (p < apart.length && apart[p]![0] <= at) { if (stack === outer) stack = [] } else stack = outer
    const open = CLOSES[c]
    if (!open) { const b = { at, level: stack.length }; stack.push(b); out.push(b); continue }
    const i = stack.findLastIndex(b => text[b.at] === open)
    if (i < 0) { out.push({ at, level: stack.length, bad: true }); continue }
    // Whatever was opened after it and never closed has no partner.
    for (const b of stack.splice(i).slice(1)) b.bad = true
    out.push({ at, level: i })
  }
  return out
}

/** How many columns a line starts with, or -1 for a line with nothing in it. */
export function columns(line: string, tab: number): number {
  let n = 0
  for (const c of line) { if (c === ' ') n++; else if (c === '\t') n += tab - (n % tab); else return n }
  return -1
}
/** The width of one level in this file, whatever the settings say: the step that lines go in by most often. */
export function unitOf(cols: readonly number[], otherwise: number): number {
  const seen = new Map<number, number>()
  let last = 0
  for (const c of cols) { if (c < 0) continue; const d = c - last; if (d === 2 || d === 3 || d === 4 || d === 8) seen.set(d, (seen.get(d) ?? 0) + 1); last = c }
  let best = otherwise, most = seen.get(otherwise) ?? 0
  for (const [d, n] of seen) if (n > most) { best = d; most = n }
  return best
}
/** The columns to draw on each line. An empty line goes on with what is around it, so a block has no gaps. */
export function filled(cols: readonly number[], unit: number): number[] {
  const out = [...cols]
  for (let i = 0; i < out.length; i++) {
    if (out[i]! >= 0) continue
    let j = i
    while (j < out.length && out[j]! < 0) j++
    const over = i ? out[i - 1]! : 0, under = j < out.length ? out[j]! : 0
    // Going in, the gap belongs to the deeper block below it; going out, to the one it comes back to.
    const c = Math.ceil(Math.max(0, under > over ? under : Math.min(over, under)) / unit) * unit
    out.fill(c, i, j); i = j - 1
  }
  return out
}
/** The innermost block around a line: its level, from 0, and its first and last line. The line that opens a block counts as in it. */
export function blockAt(cols: readonly number[], unit: number, line: number): { level: number; from: number; to: number } | null {
  const deep = (i: number) => Math.ceil((cols[i] ?? 0) / unit)
  let at = line
  if (deep(line + 1) > deep(line)) at = line + 1
  else if (line && deep(line - 1) > deep(line)) at = line - 1
  const level = deep(at) - 1
  if (level < 0) return null
  let from = at, to = at
  while (from > 0 && deep(from - 1) > level) from--
  while (to + 1 < cols.length && deep(to + 1) > level) to++
  return { level, from, to }
}
