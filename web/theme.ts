import { useSyncExternalStore } from 'react'
import { parseHex, visibleOn } from './color.ts'
import { look, onLook } from './look.ts'
import { colorsOf, cssOf, hexes, themeById, THEMES } from './themes.ts'
import type { Theme } from './themes.ts'

/** Light, dark, whichever the system is in, or the id of one of the themes. */
export type Choice = 'system' | 'light' | 'dark' | (string & {})
const KEY = 'theme', PAINT = 'theme-paint', FOUND = 'themes-found' // the first two are also read by the small script in index.html, so the first paint is right
const system = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

export const savedTheme = (): Choice => { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' || themeById(v) ? v! : 'system' }
/** The page about Heapstr is always plain light or dark, like the pictures on it. */
const plain = () => location.hash.length < 2
export const currentTheme = (): Theme | undefined => (plain() ? undefined : themeById(savedTheme()))
const darkOf = (c: Choice) => { const t = themeById(c); return t ? !t.light : c === 'system' ? system.matches : c === 'dark' }
export const isDark = () => darkOf(savedTheme())

const shuffle = <T,>(a: T[]) => { for (let i = a.length; i > 1;) { const j = Math.floor(Math.random() * i--); [a[i], a[j]] = [a[j]!, a[i]!] } return a }
let set: string[] = [], board = ''
/** Puts the colours on the page. */
function paint() {
  const root = document.documentElement, c = savedTheme(), chosen = themeById(c), t = currentTheme()
  for (const k of set) root.style.removeProperty(k)
  set = []; board = ''
  // Undefined behavior means what it says.
  const colors = chosen && colorsOf(chosen, chosen.id === 'ub' ? shuffle(hexes(chosen.syn)) : undefined)
  if (colors) localStorage.setItem(PAINT, JSON.stringify({ light: !!chosen.light, css: cssOf(colors) }))
  else localStorage.removeItem(PAINT)
  if (t && colors) { board = colors.board!; for (const [k, v] of Object.entries(colors)) { root.style.setProperty(`--${k}`, v); set.push(`--${k}`) } }
  const font = look().font === 'auto' ? t?.font : look().font
  if (font) { root.style.setProperty('--code-font', `'${font}', var(--mono)`); set.push('--code-font') }
  if (t?.glow) root.dataset.glow = ''
  else delete root.dataset.glow
  if (look().islands && !plain()) root.dataset.islands = ''
  else delete root.dataset.islands
  if (look().pills && !plain()) root.dataset.pills = ''
  else delete root.dataset.pills
  if (t?.mono) root.dataset.mono = ''
  else delete root.dataset.mono
  if (c === 'system') delete root.dataset.theme
  else root.dataset.theme = darkOf(c) ? 'dark' : 'light'
}
/** The code font in use, or undefined for the usual one. */
export const codeFont = () => (look().font === 'auto' ? currentTheme()?.font : look().font)

export function setTheme(c: Choice) {
  if (c === 'system') localStorage.removeItem(KEY)
  else { localStorage.setItem(KEY, c); localStorage.setItem(darkOf(c) ? 'theme-dark' : 'theme-light', c) }
  paint()
  for (const l of listeners) l()
}
/** To the last dark theme you used from a light one, and back. */
export function flipTheme() {
  const to = isDark() ? 'light' : 'dark', last = localStorage.getItem(`theme-${to}`)
  setTheme(!plain() && last && themeById(last) ? last : to)
}
/** Call once, before anything is drawn. */
export function startTheme() {
  let was = plain()
  paint()
  addEventListener('hashchange', () => { if (plain() !== was) { was = plain(); paint(); for (const l of listeners) l() } })
  onLook(paint)
}

/** Themes that only show once you have searched for them. */
const found = (): string[] => { try { const v = JSON.parse(localStorage.getItem(FOUND) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
export const shownThemes = () => { const f = found(); return THEMES.filter(t => !t.hide || f.includes(t.id)) }
export const hiddenTheme = (q: string) => { const f = found(); return THEMES.find(t => t.hide?.test(q.trim().toLowerCase()) && !f.includes(t.id)) }
export function unlock(t: Theme) { localStorage.setItem(FOUND, JSON.stringify([...new Set([...found(), t.id])])); setTheme(t.id) }

export function onTheme(fn: () => void) {
  listeners.add(fn)
  system.addEventListener('change', fn)
  return () => { listeners.delete(fn); system.removeEventListener('change', fn) }
}
/** The theme in use. Also draws again what works a colour out for itself, such as a pen stroke. */
export const useTheme = () => useSyncExternalStore(onTheme, () => currentTheme()?.id ?? savedTheme())
export const useDark = () => useSyncExternalStore(onTheme, isDark)

/** Saved pen colours. They are names more than values: each is drawn to suit the theme. */
export const PENS = ['#e8ecf8', '#5eb0ff', '#ffb547', '#4fd69c', '#ff7a86']
/** The --board colour in each theme, as in styles.css. */
const BOARD = { light: '#fbfcff', dark: '#0b1022' }
export function penColor(saved: string): string {
  const i = PENS.indexOf(saved), hex = i < 0 ? parseHex(saved) : null
  // A custom colour stays exactly as picked, except on a background that would hide it.
  if (hex && board) return visibleOn(hex, board)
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
