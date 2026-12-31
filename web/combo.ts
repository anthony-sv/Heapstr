/** Keys typed in a row in the code editor, for Power Mode and the backgrounds. */
export type Hit = { combo: number; /** where the cursor is on the page */ x: number; y: number }
/** Seconds without a key before the count starts again. */
export const PAUSE = 10
const listeners = new Set<(h: Hit) => void>()
let count = 0, timer: ReturnType<typeof setTimeout> | undefined
export const combo = () => count
export const onHit = (f: (h: Hit) => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const ended = new Set<() => void>()
export const onComboEnd = (f: () => void) => { ended.add(f); return () => { ended.delete(f) } }
/** One more key. */
export function countKey(): number {
  clearTimeout(timer)
  timer = setTimeout(() => { count = 0; for (const f of ended) f() }, PAUSE * 1000)
  return ++count
}
export const tellHit = (h: Hit) => { for (const f of listeners) f(h) }
