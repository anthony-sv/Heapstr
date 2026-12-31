/** Where things are on the minimap. Heights are in pixels; `row` is how tall a line is on it. */
export type MapAt = { /** how far the map itself is scrolled, when the code is taller than it */ offset: number; /** the part of the code you see */ top: number; height: number }
export function mapAt(o: { lines: number; row: number; room: number; /** first line on screen, from 0, with the part of it that is cut off */ first: number; shown: number; /** 0 at the start of the code, 1 at the end */ progress: number }): MapAt {
  const total = o.lines * o.row, offset = Math.max(0, total - o.room) * Math.min(1, Math.max(0, o.progress))
  return { offset, top: o.first * o.row - offset, height: Math.max(12, Math.min(o.shown, o.lines - o.first) * o.row) }
}
/** The runs of a line that have something in them: where each starts and how long it is, with tabs as wide as they show. */
export function runs(text: string, tab: number, most = 200): { from: number; at: number; len: number }[] {
  const out: { from: number; at: number; len: number }[] = []
  let col = 0, open = false
  for (let i = 0; i < text.length && col < most; i++) {
    if (text[i] === '\t') { col += tab - (col % tab); open = false }
    else if (text[i] === ' ') { col++; open = false }
    else { if (open) out.at(-1)!.len++; else out.push({ from: i, at: col, len: 1 }); open = true; col++ }
  }
  return out
}
