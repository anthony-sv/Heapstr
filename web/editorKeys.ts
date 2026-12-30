import { useSyncExternalStore } from 'react'
import { cleanKeys } from '../shared/keys.ts'
import type { EditorKeys } from '../shared/keys.ts'
import { api } from './api.ts'

// Kept with your workspace rather than in this browser, so the keys you chose and the words you wrote stay with your code.

let now: EditorKeys = { keys: {} }, asked = false
const listeners = new Set<() => void>()
const set = (k: EditorKeys) => { now = k; for (const l of listeners) l() }
export const editorKeys = () => now
export const onEditorKeys = (f: () => void) => {
  listeners.add(f)
  if (!asked) { asked = true; api<unknown>('GET', 'keys').then(k => set(cleanKeys(k)), () => { asked = false }) }
  return () => { listeners.delete(f) }
}
export const useEditorKeys = () => useSyncExternalStore(onEditorKeys, editorKeys)
export async function saveEditorKeys(k: EditorKeys) {
  const was = now
  set(k)
  try { await api('PUT', 'keys', k) } catch (e) { set(was); throw e }
}
