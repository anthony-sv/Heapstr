/** What was typed into "Go to line": 42, 42:7 for a column, or +5 and -5 from the line you are on. Null when it is none of them. */
export type Going = { line: number; col: number; /** it asked for a line past the end, or before the first */ out?: 'past' | 'before' }
export function readGoto(text: string, now: number, lines: number): Going | null {
  const m = /^\s*([+-]?)(\d{1,9})\s*(?:[:,]\s*(\d{0,9})\s*)?$/.exec(text)
  if (!m) return null
  const n = Number(m[2]), want = m[1] === '+' ? now + n : m[1] === '-' ? now - n : n
  return { line: Math.max(1, Math.min(want, lines)), col: Math.max(1, Number(m[3] || 1)), ...(want > lines ? { out: 'past' } : want < 1 ? { out: 'before' } : {}) }
}
