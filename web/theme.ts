import { useSyncExternalStore } from 'react'
import { parseHex, visibleOn } from './color.ts'

export type Choice = 'system' | 'light' | 'dark'
const KEY = 'theme' // also read by the small script in index.html, so the first paint is right
const system = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

const saved = (): Choice => { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' }
export const isDark = () => { const c = saved(); return c === 'system' ? system.matches : c === 'dark' }

export function setTheme(c: Choice) {
  if (c === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, c)
  if (c === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = c
  for (const l of listeners) l()
}
export function onTheme(fn: () => void) {
  listeners.add(fn)
  system.addEventListener('change', fn)
  return () => { listeners.delete(fn); system.removeEventListener('change', fn) }
}
export const useDark = () => useSyncExternalStore(onTheme, isDark)

/** Saved pen colours. They are names more than values: each is drawn to suit the theme. */
export const PENS = ['#e8ecf8', '#5eb0ff', '#ffb547', '#4fd69c', '#ff7a86']
/** The --board colour in each theme, as in styles.css. */
const BOARD = { light: '#fbfcff', dark: '#0b1022' }
export function penColor(saved: string): string {
  const i = PENS.indexOf(saved), hex = i < 0 ? parseHex(saved) : null
  // A custom colour stays exactly as picked, except on a background that would hide it.
  return hex ? `light-dark(${visibleOn(hex, BOARD.light)}, ${visibleOn(hex, BOARD.dark)})` : `var(--pen-${Math.max(0, i)})`
}

/** Highlighter colours stay bright in both themes, since they are blended with what's under them. */
export const markColor = (saved: string): string => (saved === PENS[0] ? 'light-dark(#98a5cc, #e8ecf8)' : parseHex(saved) ?? PENS[2]!)

const RECENT = 4
export const recentColors = (): string[] => { try { return (JSON.parse(localStorage.getItem('pen-recent') ?? '[]') as unknown[]).flatMap(c => (typeof c === 'string' && parseHex(c)) || []).slice(0, RECENT) } catch { return [] } }
/** Remembers a custom colour once something has been drawn with it. */
export function usedColor(hex: string): string[] {
  const old = recentColors()
  if (PENS.includes(hex) || old.includes(hex)) return old
  const next = [hex, ...old].slice(0, RECENT)
  localStorage.setItem('pen-recent', JSON.stringify(next))
  return next
}
