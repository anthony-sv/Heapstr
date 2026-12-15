import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { vim } from '@replit/codemirror-vim'
import { editorPrefs, onEditorPrefs } from './editorSettings.ts'
import type { Lang } from '../shared/types.ts'
import { isDark, onTheme } from './theme.ts'

const LANG = { cpp, java, python, csharp: () => StreamLanguage.define(csharp) }

const theme = (dark: boolean) => EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '10px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--faint)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--code-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--code-select) !important' },
  '.cm-selectionMatch': { backgroundColor: 'var(--hover)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--code-select)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-tooltip, .cm-panels': { backgroundColor: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--text)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent-deep)', color: '#fff' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--raised)', border: 'none', color: 'var(--muted)' },
}, { dark })
/** Font size, tab width and Vim keys, from the settings. Vim goes first, so its keys win. */
const feel = () => { const p = editorPrefs(); return [EditorView.theme({ '&': { fontSize: `${p.size}px` } }), indentUnit.of(' '.repeat(p.tab)), EditorState.tabSize.of(p.tab)] }
const keys = () => (editorPrefs().vim ? [vim()] : [])
const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword], color: 'var(--code-keyword)' },
  { tag: [t.typeName, t.className, t.standard(t.name)], color: 'var(--code-type)' },
  { tag: [t.string, t.character, t.special(t.string)], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--code-number)' },
  { tag: [t.comment, t.meta, t.processingInstruction], color: 'var(--code-comment)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--code-function)' },
  { tag: t.invalid, color: 'var(--bad)' },
]))

export type Put = { from: number; to: number; text: string }
/** Where the cursor is: its place, the line's indentation and what comes before it on the line. Null until you click or type in the code. */
export type Caret = { at: number; indent: string; before: string } | null
const placed = new WeakSet<Put>()

export function Editor({ lang, initial, onChange, onRun, jump, put, picked, caret, readOnly, focus }: { lang: Lang; initial: string; onChange: (s: string) => void; onRun: () => void; /** a line to go to; a new object goes there again */ jump?: { line: number } | null; /** text to put in, once for each object */ put?: Put | null; /** always holds the selected text */ picked?: { current: string }; /** always holds where the cursor is */ caret?: { current: Caret }; readOnly?: boolean; /** start with the cursor in it */ focus?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const shown = useRef<EditorView>(null)
  const cb = useRef({ onChange, onRun })
  cb.current = { onChange, onRun }
  // The parent remounts this (via key) when the file changes, so the document is only read once.
  useEffect(() => {
    const look = new Compartment(), prefs = new Compartment(), modal = new Compartment()
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          modal.of(keys()),
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { cb.current.onRun(); return true } }])),
          basicSetup, keymap.of([indentWithTab]), prefs.of(feel()), LANG[lang](), look.of(theme(isDark())), colors,
          ...(readOnly ? [EditorState.readOnly.of(true)] : []),
          EditorView.contentAttributes.of({ 'aria-label': 'Code' }),
          EditorView.updateListener.of(u => {
            if (u.docChanged) cb.current.onChange(u.state.doc.toString())
            if (picked && u.selectionSet) { const { from, to } = u.state.selection.main; picked.current = u.state.sliceDoc(from, to) }
            // Only once you have put the cursor somewhere: the start of the file is no place to guess.
            if (caret && (u.selectionSet || (u.docChanged && caret.current)) && (u.transactions.some(t => t.isUserEvent('select') || t.isUserEvent('input') || t.isUserEvent('delete')) || caret.current)) {
              const at = u.state.selection.main.head, line = u.state.doc.lineAt(at), before = line.text.slice(0, at - line.from)
              caret.current = { at, indent: /^\s*/.exec(line.text)![0], before }
            }
          }),
        ],
      }),
    })
    shown.current = view
    if (focus) view.focus()
    const stop = onTheme(() => view.dispatch({ effects: look.reconfigure(theme(isDark())) }))
    const stopPrefs = onEditorPrefs(() => view.dispatch({ effects: [prefs.reconfigure(feel()), modal.reconfigure(keys())] }))
    return () => { stop(); stopPrefs(); view.destroy() }
  }, [])
  useEffect(() => {
    const view = shown.current
    if (!jump || !view || jump.line > view.state.doc.lines) return
    const { from, to } = view.state.doc.line(jump.line)
    view.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) })
    view.focus()
  }, [jump])
  useEffect(() => {
    const view = shown.current
    if (!put || !view || placed.has(put)) return
    placed.add(put)
    const { from, to, text } = put, end = view.state.doc.length
    view.dispatch({ changes: { from: Math.min(from, end), to: Math.min(to, end), insert: text }, userEvent: 'input.paste' })
    view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'start', yMargin: 30 }) })
    view.focus()
  }, [put])
  return <div className="editor" ref={host} />
}
