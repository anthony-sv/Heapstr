import { snippet } from '@codemirror/autocomplete'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { fillIn, headersFor } from '../shared/stl.ts'
import type { Entry, Form } from '../shared/stl.ts'

/**
 * Puts a piece of the standard library in the code, with the first thing to fill in selected and Tab for the next.
 * It replaces from..to, or the selection.
 */
export function insertStl(view: EditorView, e: Entry | null, form: Pick<Form, 'code' | 'res'>, at: { from: number; to: number } = view.state.selection.main) {
  let { from, to } = at
  const code = view.state.doc.toString(), a = view.state.doc.lineAt(from), b = view.state.doc.lineAt(to)
  const before = code.slice(a.from, from), after = code.slice(to, b.to)
  const alone = !before.trim() && !after.trim(), text = fillIn(form, code.slice(0, from) + code.slice(to), from, alone)
  const headers = e ? headersFor(e, code) : []
  if (headers.length) {
    // Under the last include, or at the top.
    const last = [...code.matchAll(/^[ \t]*#[ \t]*include\b.*$/gm)].filter(m => m.index < from).at(-1), place = last ? last.index + last[0].length : 0
    const lines = headers.map(h => `#include <${h}>`).join('\n'), insert = last ? `\n${lines}` : `${lines}\n`
    view.dispatch({ changes: { from: place, insert }, userEvent: 'input.paste' })
    from += insert.length; to += insert.length
  }
  snippet(text)(view, null, from, to)
  view.focus()
}
/** Starts a line of its own at a place where the cursor never was. */
export function openLine(view: EditorView, at: number, indent: string, before: string) {
  const pad = before.trim() ? '\n' : indent.startsWith(before) ? indent.slice(before.length) : ''
  const more = at < view.state.doc.length ? `\n${before}` : ''
  view.dispatch({ changes: { from: at, insert: pad + more }, selection: EditorSelection.cursor(at + pad.length) })
}
