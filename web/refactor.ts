import { StateEffect, StateField } from '@codemirror/state'
import type { Extension, Transaction } from '@codemirror/state'
import { Decoration, EditorView, showTooltip } from '@codemirror/view'
import type { Tooltip } from '@codemirror/view'
import { badName, clash, notesOf, placesOf, taken } from '../shared/define.ts'
import type { Places } from '../shared/define.ts'
import { extractVariable, guessName, NAME, named, trimmed } from '../shared/extract.ts'
import type { Edit, Extracted } from '../shared/extract.ts'
import type { Lang } from '../shared/types.ts'
import { api } from './api.ts'
import { say } from './editorCommands.ts'
import { editorPrefs } from './editorSettings.ts'

// Renaming, and giving a name to a piece of code: a small field right at the code, and every place that will change is
// marked while you type.

type Place = { from: number; to: number }
type Ask = { at: Place; title: string; start: string; about: string; places: Place[]; /** a choice to leave the other places alone */ every?: { label: string; places: Place[] }; /** makes the change, or says why that name won't do */ use: (name: string, every: boolean) => Promise<string | null> | string | null }
const ask = StateEffect.define<Ask | null>(), mark = StateEffect.define<Place[]>()
const asking = StateField.define<{ tip: Tooltip; marks: Place[] } | null>({
  create: () => null,
  update(v, tr: Transaction) {
    for (const e of tr.effects) {
      if (e.is(ask)) return e.value && { marks: (e.value.every ?? e.value).places, tip: box(e.value) }
      if (e.is(mark) && v) return { ...v, marks: e.value }
    }
    return tr.docChanged ? null : v
  },
  provide: f => [
    showTooltip.from(f, v => v?.tip ?? null),
    EditorView.decorations.from(f, v => Decoration.set((v?.marks ?? []).filter(p => p.to > p.from).map(p => Decoration.mark({ class: 'cm-renaming' }).range(p.from, p.to)), true)),
  ],
})
const close = (view: EditorView) => { if (view.state.field(asking, false)) view.dispatch({ effects: ask.of(null) }) }

const box = (a: Ask): Tooltip => ({ pos: a.at.from, above: false, arrow: false, create: view => {
  const dom = document.createElement('form'), field = document.createElement('input'), note = document.createElement('span')
  dom.className = 'cm-name'
  field.value = a.start; field.spellcheck = false; field.autocomplete = 'off'
  field.setAttribute('aria-label', a.title)
  note.className = 'cm-name-note'; note.setAttribute('role', 'status'); note.textContent = a.about
  const wide = () => { field.style.width = `${Math.max(12, field.value.length + 2)}ch` }
  wide()
  dom.append(field, note)
  const all = document.createElement('input')
  if (a.every) {
    const label = document.createElement('label')
    all.type = 'checkbox'; all.checked = true
    all.addEventListener('change', () => view.dispatch({ effects: mark.of(all.checked ? a.every!.places : a.places) }))
    label.append(all, a.every.label); dom.append(label)
  }
  let busy = false
  field.addEventListener('input', () => { wide(); note.textContent = a.about; note.classList.remove('bad') })
  dom.addEventListener('submit', async e => {
    e.preventDefault()
    if (busy) return
    busy = true
    let wrong: string | null
    try { wrong = await a.use(field.value.trim(), all.checked) } catch (x) { wrong = (x as Error).message }
    busy = false
    // The change itself already closed this, and the cursor still has to go back to the code.
    if (wrong === null) { if (view.dom.isConnected) { close(view); view.focus() } return }
    if (!dom.isConnected) return
    note.textContent = wrong; note.classList.add('bad'); field.focus()
  })
  dom.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target === all) { e.preventDefault(); dom.requestSubmit() } if (e.key === 'Escape') { e.preventDefault(); close(view); view.focus() } })
  dom.addEventListener('focusout', () => setTimeout(() => { if (document.hasFocus() && dom.isConnected && !busy && !dom.contains(document.activeElement)) close(view) }))
  return { dom, mount: () => { field.focus(); field.select() } }
} })

/** What a question about C++ says, or null when nobody could answer. */
const server = <T,>(what: string, body: object) => api<T>('POST', `clangd/${what}`, body).catch(() => null)
type Found = { places: Place[] } | { error: string } | null

const working = new WeakSet<EditorView>()
const once = async (view: EditorView, run: () => Promise<void>) => { if (working.has(view)) return; working.add(view); try { await run() } finally { working.delete(view) } }

export const rename = (view: EditorView, lang: Lang) => once(view, async () => {
  const { doc, selection: { main } } = view.state, code = doc.toString()
  // At the end of a name counts as on it, and so does a name that is selected.
  const own = placesOf(code, lang, main.from) ?? null
  if (!own) return say(view, 'Put the cursor on a name first.')
  // clangd knows more about C++: templates, overloads, and what is inherited.
  const got = lang === 'cpp' ? (await server<{ found: Found }>('rename', { code, at: own.from, name: NAME }))?.found ?? null : null
  if (!view.dom.isConnected || !view.state.doc.eq(doc)) return
  const exact = !!got && 'places' in got && got.places.length > 0, all: Places = exact ? { ...own, places: got.places } : own
  if (!all.places.length) return say(view, `${own.word} isn't defined in this file, so it can't be renamed.`)
  const notes = notesOf(code, lang, all), places = [...all.places, ...notes].sort((a, b) => a.from - b.from), n = places.length
  view.dispatch({ effects: ask.of({
    at: own, title: `New name for ${own.word}`, start: own.word, about: `${n === 1 ? 'Only here' : `${n} places`}. Enter renames, Esc doesn't.`, places,
    use: async name => {
      if (name === own.word) return null
      const wrong = badName(name, lang)
      if (wrong) return wrong
      if (exact) {
        const r = (await server<{ found: Found }>('rename', { code, at: own.from, name }))?.found
        if (r && 'error' in r) return r.error
      } else { const c = clash(code, lang, all, name); if (c) return c }
      if (!view.state.doc.eq(doc)) return 'The code changed. Close this and try again.'
      view.dispatch({ changes: places.map(p => ({ ...p, insert: name })), userEvent: 'input.rename' })
      return null
    },
  }) })
})

export const extract = (view: EditorView, lang: Lang, what: 'variable' | 'function') => once(view, async () => {
  const { doc, selection: { main } } = view.state, code = doc.toString(), { from, to } = trimmed(code, main.from, main.to), { tab, braces } = editorPrefs()
  if (from >= to) return say(view, what === 'variable' ? 'Select an expression first, like a[i] + 1.' : 'Select the lines first.')
  if (what === 'function' && lang !== 'cpp') return say(view, 'Taking out a function works in C++ only.')
  const r: Extracted = what === 'function' ? await api<Extracted>('POST', 'clangd/extract', { code, from, to, tab, braces }).catch(e => ({ error: (e as Error).message })) : extractVariable(code, lang, from, to)
  if (!view.dom.isConnected || !view.state.doc.eq(doc)) return
  if ('error' in r) return say(view, r.error)
  const { edits, all, left, only } = r, free = (n: string) => !badName(n, lang) && !taken(code, lang, from, n)
  const start = what === 'variable' ? guessName(code.slice(from, to), free) : ['work', 'work2', 'work3'].find(free) ?? 'work4'
  // The line that will be written, as the field's own explanation.
  const head = (edits.find(e => e.text.length > NAME.length + 3 && (what === 'variable' || /\{/.test(e.text)))?.text.trim().split('\n')[0] ?? '').replace(NAME, '…')
  view.dispatch({ effects: ask.of({
    at: { from, to }, title: what === 'variable' ? 'Name of the variable' : 'Name of the function', start, about: `${head.length > 90 ? `${head.slice(0, 88)}…` : head}${only ? ` Replaces all ${only.length}.` : ''}${left ? ` ${left === 1 ? 'One copy stays: its value may differ.' : `${left} copies stay: their values may differ.`}` : ''}`, ...(all ? { every: { label: all.places.length === 2 ? 'Both copies' : `All ${all.places.length} copies`, places: all.places } } : {}), places: only ? only : code.slice(from, to).includes('\n') ? [] : [{ from, to }],
    use: (name, every) => {
      const wrong = badName(name, lang), chosen = every && all ? all.edits : edits
      if (wrong) return wrong
      if ([from, ...chosen.map(e => e.from)].some(at => taken(code, lang, at, name))) return `There is already a ${name} here.`
      if (!view.state.doc.eq(doc)) return 'The code changed. Close this and try again.'
      const changes = view.state.changes(named(chosen, name).map((e: Edit) => ({ from: e.from, to: e.to, insert: e.text })))
      // The cursor ends up where the code was, on its new name.
      view.dispatch({ changes, selection: { anchor: changes.mapPos(to, 1) }, userEvent: 'input.extract', scrollIntoView: true })
      return null
    },
  }) })
})

export const refactoring: Extension = asking
