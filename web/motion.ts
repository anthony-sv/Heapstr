import { useRef } from 'react'

/*
 * Motion that shows what changed. The CSS is in motion.css, and none of it plays when the system asks for reduced motion.
 * An animation restarts only when its name changes, so steps take turns between two names that look the same.
 */

/** `a` or `b`, the other one each time `step` changes, so a change on the next step plays again. */
export function useTurn(step: unknown): 'a' | 'b' {
  const r = useRef<{ step: unknown; n: number } | null>(null)
  if (!r.current) r.current = { step, n: 0 }
  else if (r.current.step !== step) r.current = { step, n: r.current.n + 1 }
  return r.current.n % 2 ? 'a' : 'b'
}

/** What `value` was before `when` last changed. Drawing the same step again keeps the answer. */
export function usePrevious<T>(value: T, when: unknown): T | undefined {
  const r = useRef<{ when: unknown; now: T; was?: T } | null>(null)
  if (!r.current) r.current = { when, now: value }
  else if (r.current.when !== when) r.current = { when, now: value, was: r.current.now }
  return r.current.was
}

/**
 * Places whose value came from another place that also changed, such as the two ends of a swap.
 * A value that merely matches one somewhere else does not count, so nothing slides that did not move.
 */
export function movedFrom(was: readonly string[] | undefined, now: readonly string[]): Map<number, number> {
  const out = new Map<number, number>()
  if (!was || was.length !== now.length) return out
  const changed = now.flatMap((x, i) => (x !== was[i] ? [i] : []))
  if (changed.length < 2) return out
  const free = new Set(changed)
  for (const i of changed) {
    const from = changed.find(k => k !== i && free.has(k) && was[k] === now[i])
    if (from === undefined) continue
    out.set(i, from)
    free.delete(from)
  }
  return out
}

/** A name for each value that stays with it as others come and go: the value, and which copy of it. */
export function keysOf(v: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return v.map(x => { const n = seen.get(x) ?? 0; seen.set(x, n + 1); return `${x}\u0000${n}` })
}

/** For a sorted set: where each value was before, and which values are new. */
export function regrouped(was: readonly string[] | undefined, now: readonly string[]): { from: Map<number, number>; born: Set<number> } {
  const from = new Map<number, number>(), born = new Set<number>()
  if (!was) return { from, born }
  const before = new Map(keysOf(was).map((k, i) => [k, i]))
  keysOf(now).forEach((k, i) => {
    const j = before.get(k)
    if (j === undefined) born.add(i)
    else if (j !== i) from.set(i, j)
  })
  return { from, born }
}

/** Places in `was` whose value is no longer there, so it can fade where it stood. */
export function goneFrom(was: readonly string[] | undefined, now: readonly string[]): number[] {
  if (!was) return []
  const kept = new Set(keysOf(now))
  return keysOf(was).flatMap((k, i) => (kept.has(k) ? [] : [i]))
}
