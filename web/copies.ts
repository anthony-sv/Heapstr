import { StateEffect, StateField } from '@codemirror/state'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'
import type { DecorationSet, ViewUpdate } from '@codemirror/view'
import { copiesIn } from '../shared/copies.ts'
import type { Copy } from '../shared/copies.ts'
import { editorPrefs, onEditorPrefs } from './editorSettings.ts'

// A line under the copies in C++ that were probably meant to be references.

const setCopies = StateEffect.define<Copy[]>()
const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes)
    // What it says may not be true any more where you type.
    if (tr.docChanged) tr.changes.iterChangedRanges((_a, _b, from, to) => { marks = marks.update({ filter: (a, b) => b < from || a > to }) })
    for (const e of tr.effects) if (e.is(setCopies)) marks = Decoration.set(e.value.map(c => Decoration.mark({ class: 'cm-copied', copy: c }).range(c.from, c.to)), true)
    return marks
  },
  provide: f => EditorView.decorations.from(f),
})
export type CopyHere = { copy: Copy; from: number; to: number }
export function copyAt(state: EditorState, pos: number): CopyHere | null {
  let hit: CopyHere | null = null
  state.field(field, false)?.between(pos, pos, (from, to, d) => { hit ??= { copy: d.spec.copy as Copy, from, to } })
  return hit
}
/** The code may have moved since it was looked at, so the places count from the mark. */
export function makeReference(view: EditorView, { copy, from }: CopyHere) {
  const by = from - copy.from
  view.dispatch({ changes: copy.fix!.edits.map(e => ({ from: e.from + by, to: e.to + by, insert: e.text })), userEvent: 'input.reference' })
  view.focus()
}
/** A comment on the line, so it isn't asked again. */
export function keepCopy(view: EditorView, { from }: CopyHere) {
  const line = view.state.doc.lineAt(from)
  view.dispatch({ changes: { from: line.to, insert: /\/\/\s*heapstr:/.test(line.text) ? '; copy' : `${line.text.endsWith(' ') ? '' : ' '} // heapstr: copy`.replace(/^ {2}/, ' ') }, userEvent: 'input' })
  view.focus()
}
export function copyCard(view: EditorView, here: CopyHere): HTMLElement {
  const box = document.createElement('div'), p = document.createElement('p'), row = document.createElement('div')
  box.className = 'tip-copy'; row.className = 'row'
  for (const part of here.copy.message.split(/(`[^`]+`)/)) { if (!part.startsWith('`')) { p.append(part); continue } const c = document.createElement('code'); c.textContent = part.slice(1, -1); p.append(c) }
  const button = (label: string, run: () => void, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onmousedown = e => e.preventDefault(); b.onclick = run; row.append(b) }
  if (here.copy.fix) button(here.copy.fix.label, () => makeReference(view, here), 'primary')
  button('Keep the copy', () => keepCopy(view, here))
  box.append(p, row)
  return box
}

/** Looks once you stop typing. */
const PAUSE = 700
const looking = ViewPlugin.fromClass(class {
  timer: ReturnType<typeof setTimeout> | undefined
  off = onEditorPrefs(() => this.later(0))
  view: EditorView
  constructor(view: EditorView) { this.view = view; this.later(PAUSE) }
  update(u: ViewUpdate) { if (u.docChanged) this.later(PAUSE) }
  later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => this.look(), ms) }
  look() {
    const { doc } = this.view.state
    let found: Copy[] = []
    try { if (editorPrefs().copies && doc.length < 100_000) found = copiesIn(doc.toString()) } catch (e) { console.error(e) }
    this.view.dispatch({ effects: setCopies.of(found) })
  }
  destroy() { clearTimeout(this.timer); this.off() }
})
export const copyWarnings: Extension = [field, looking]
