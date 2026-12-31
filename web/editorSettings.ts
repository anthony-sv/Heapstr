import { useSyncExternalStore } from 'react'

/** How code looks and behaves while you type. Kept in this browser, like the theme. */
export type EditorPrefs = { size: number; tab: 2 | 4 | 8; vim: boolean; /** a line under copies that look unwanted */ copies: boolean; /** where the formatter puts an opening brace */ braces: 'same' | 'next'; /** cards about C++ under the mouse */ docs: boolean; /** names from the C++ library as you type */ suggest: boolean; /** a line under C++ that won't compile */ errors: boolean; /** the whole file in small beside the code */ minimap: boolean }
const KEY = 'editor'
export const SIZES = [12, 13, 13.5, 14, 15, 16, 18, 20]
const DEFAULTS: EditorPrefs = { size: 13.5, tab: 4, vim: false, braces: 'same', docs: true, suggest: true, errors: true, copies: true, minimap: true }
const listeners = new Set<() => void>()

const read = (): EditorPrefs => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { size: SIZES.includes(v.size) ? v.size : DEFAULTS.size, tab: [2, 4, 8].includes(v.tab) ? v.tab : DEFAULTS.tab, vim: v.vim === true, copies: v.copies !== false, braces: v.braces === 'next' ? 'next' : 'same', docs: v.docs !== false, suggest: v.suggest !== false, errors: v.errors !== false, // Saved before it was on from the start, "off" was nobody's choice.
      minimap: v.v !== 2 || v.minimap !== false }
  } catch { return DEFAULTS }
}
let now = read()
export const editorPrefs = () => now
export function setEditorPrefs(p: Partial<EditorPrefs>) {
  now = { ...now, ...p }
  localStorage.setItem(KEY, JSON.stringify({ ...now, v: 2 }))
  for (const l of listeners) l()
}
export const onEditorPrefs = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useEditorPrefs = () => useSyncExternalStore(onEditorPrefs, editorPrefs)
/** One level of indentation, as you set it. */
export const indentOf = () => ' '.repeat(now.tab)
