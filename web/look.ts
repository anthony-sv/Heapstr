import { useSyncExternalStore } from 'react'

/** The parts of the look that are for fun, and how the cursor and the code font look. Kept in this browser. */
export type Look = {
  /** the font code is written in; auto is the one that belongs to the theme */ font: string
  caret: 'bar' | 'block' | 'under'; /** the cursor glides to where it goes */ glide: boolean
  /** the moving background some themes have */ scene: 'full' | 'dim' | 'off'
  /** panels are separate rounded pieces with a gap between them */ islands: boolean; /** tabs are rounded buttons instead of tabs joined to what they open */ pills: boolean
  power: boolean; fx: 'sparks' | 'fireworks' | 'flames' | 'glyphs'; amount: 0.5 | 1 | 2.2; shake: 0 | 1 | 3; clicks: boolean
}
export const PLAIN: Look = { font: 'auto', caret: 'bar', glide: false, scene: 'full', islands: false, pills: false, power: false, fx: 'sparks', amount: 1, shake: 0, clicks: false }
/** Code fonts, with how large each is drawn so that they all look about the same size. */
export const FONTS: [name: string, scale: number][] = [['JetBrains Mono', 1], ['Fira Code', 1], ['Cascadia Code', 1.03], ['IBM Plex Mono', 1], ['Source Code Pro', 1.02], ['Comic Neue', 1.1], ['VT323', 1.35], ['Press Start 2P', 0.72]]

/** What was saved, with anything unknown put back to normal. */
export function readLook(text: string | null): Look {
  let v: Record<string, any> = {}
  try { const j = JSON.parse(text ?? '{}'); if (j && typeof j === 'object') v = j } catch { /* as if nothing was saved */ }
  const one = <T,>(x: unknown, of: readonly T[], or: T): T => (of.includes(x as T) ? x as T : or), yes = (x: unknown, or: boolean) => (typeof x === 'boolean' ? x : or)
  return {
    font: one(v.font, ['auto', ...FONTS.map(f => f[0])], PLAIN.font), caret: one(v.caret, ['bar', 'block', 'under'] as const, PLAIN.caret), glide: yes(v.glide, PLAIN.glide), scene: one(v.scene, ['full', 'dim', 'off'] as const, PLAIN.scene),
    islands: yes(v.islands, PLAIN.islands), pills: yes(v.pills, PLAIN.pills), power: yes(v.power, false), fx: one(v.fx, ['sparks', 'fireworks', 'flames', 'glyphs'] as const, PLAIN.fx), amount: one(v.amount, [0.5, 1, 2.2] as const, PLAIN.amount), shake: one(v.shake, [0, 1, 3] as const, PLAIN.shake), clicks: yes(v.clicks, false),
  }
}
const KEY = 'look'
const listeners = new Set<() => void>()
let now = readLook(typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY))
export const look = () => now
export function setLook(p: Partial<Look>) {
  now = { ...now, ...p }
  localStorage.setItem(KEY, JSON.stringify(now))
  for (const l of listeners) l()
}
export const onLook = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useLook = () => useSyncExternalStore(onLook, look)
/** The system asks for less movement. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
