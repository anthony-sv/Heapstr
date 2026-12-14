import { useSyncExternalStore } from 'react'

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
export const penColor = (hex: string) => { const i = PENS.indexOf(hex); return i < 0 ? hex : `var(--pen-${i})` }
