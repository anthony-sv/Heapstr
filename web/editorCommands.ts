import { snippet } from '@codemirror/autocomplete'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import {
  copyLineDown, copyLineUp, cursorMatchingBracket, addCursorAbove, addCursorBelow, deleteLine, indentLess, indentMore, insertBlankLine, insertNewlineAndIndent,
  moveLineDown, moveLineUp, selectLine, selectParentSyntax, toggleBlockComment, toggleComment,
} from '@codemirror/commands'
import { foldCode, indentRange, unfoldCode } from '@codemirror/language'
import { closeSearchPanel, findNext, gotoLine, openSearchPanel, selectNextOccurrence, selectSelectionMatches } from '@codemirror/search'
import { EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state'
import type { ChangeSpec, Extension } from '@codemirror/state'
import { Decoration, EditorView, showTooltip } from '@codemirror/view'
import type { Command, KeyBinding, Tooltip } from '@codemirror/view'
import { Vim } from '@replit/codemirror-vim'
import { definitionAt, namesAt } from '../shared/define.ts'
import { skipEdits, spaceEdits } from '../shared/edits.ts'
import { COMMANDS, expansion, keyOf, WORDS } from '../shared/keys.ts'
import type { CommandId, EditorKeys } from '../shared/keys.ts'
import type { Formatted, Lang } from '../shared/types.ts'
import { api } from './api.ts'
import { editorKeys } from './editorKeys.ts'
import { editorPrefs } from './editorSettings.ts'
import { openFind, openGoto } from './find.ts'
import { extract, refactoring, rename } from './refactor.ts'

// ---- a word by the cursor, for what has no other place to show ----

const speak = StateEffect.define<Tooltip | null>()
const spoken = StateField.define<Tooltip | null>({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(speak)) return e.value
    return tr.docChanged || tr.selection ? null : v
  },
  provide: f => showTooltip.from(f),
})
export function say(view: EditorView, text: string) {
  const tip: Tooltip = { pos: view.state.selection.main.head, above: true, create: () => { const dom = document.createElement('div'); dom.className = 'cm-said'; dom.setAttribute('role', 'status'); dom.textContent = text; return { dom } } }
  view.dispatch({ effects: speak.of(tip) })
  setTimeout(() => { if (view.dom.isConnected && view.state.field(spoken, false) === tip) view.dispatch({ effects: speak.of(null) }) }, Math.max(2600, text.length * 55))
}

// ---- going to a definition, and back ----

const go = StateEffect.define<{ from: number; to: number } | null>(), left = StateEffect.define<number>(), returned = StateEffect.define<null>(), under = StateEffect.define<{ from: number; to: number } | null>()
/** Where each jump started, the last one at the end. Kept in place while the code changes. */
const trail = StateField.define<number[]>({
  create: () => [],
  update(v, tr) {
    if (tr.docChanged) v = v.map(p => tr.changes.mapPos(p))
    for (const e of tr.effects) { if (e.is(left)) v = [...v.slice(-49), e.value]; if (e.is(returned)) v = v.slice(0, -1) }
    return v
  },
})
const marked = (effect: typeof go, cls: string) => StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    v = v.map(tr.changes)
    for (const e of tr.effects) if (e.is(effect)) v = e.value ? Decoration.set([Decoration.mark({ class: cls }).range(e.value.from, e.value.to)]) : Decoration.none
    return v
  },
  provide: f => EditorView.decorations.from(f),
})
const arrivedAt = marked(go, 'cm-arrived'), linked = marked(under, 'cm-linked')

const land = (view: EditorView, at: number, to: number, effects: StateEffect<unknown>[]) => {
  const shown = { from: at, to }
  view.dispatch({ selection: { anchor: at }, effects: [EditorView.scrollIntoView(at, { y: 'center' }), ...(to > at ? [go.of(shown)] : []), under.of(null), ...effects] })
  view.focus()
  if (to > at) setTimeout(() => { if (view.dom.isConnected) view.dispatch({ effects: go.of(null) }) }, 1100)
}
/** Goes somewhere in the code. Going back returns to where the cursor was. */
export const arrive = (view: EditorView, at: number, to: number) => land(view, at, to, [left.of(view.state.selection.main.head)])
export function goToDefinition(view: EditorView, lang: Lang, pos = view.state.selection.main.head): boolean {
  const d = definitionAt(view.state.doc.toString(), lang, pos)
  if (!d) { say(view, 'Put the cursor on a name first.'); return true }
  if (d.here) say(view, `${d.word} is defined right here.`)
  else if (!d.target) say(view, `${d.word} isn't defined in this file.`)
  else land(view, d.target.from, d.target.to, [left.of(pos)])
  return true
}
const goBack = (view: EditorView) => {
  const at = view.state.field(trail).at(-1)
  if (at === undefined) say(view, 'Nowhere to go back to.')
  else land(view, at, at, [returned.of(null)])
  return true
}

/** With Ctrl or ⌘ held, a name that leads somewhere is underlined, and a click goes there. Alt+click adds a cursor. */
const links = (lang: Lang): Extension => {
  let mouse: { x: number; y: number } | null = null, shown = -1
  const clear = (view: EditorView) => { if (shown >= 0) { shown = -1; view.dispatch({ effects: under.of(null) }) } }
  const look = (view: EditorView, on: boolean) => {
    const pos = on && mouse ? view.posAtCoords(mouse) : null, d = pos === null ? null : definitionAt(view.state.doc.toString(), lang, pos)
    // posAtCoords gives the nearest place, so past the end of a line it still finds the last name.
    const box = d && view.coordsAtPos(d.to, -1), out = !!box && !!mouse && (mouse.x > box.right + 2 || mouse.y > box.bottom)
    if (!d?.target || d.here || out) return clear(view)
    if (shown === d.from) return
    shown = d.from
    view.dispatch({ effects: under.of({ from: d.from, to: d.to }) })
  }
  const mod = (e: MouseEvent | KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
  return [
    EditorView.clickAddsSelectionRange.of(e => e.altKey && !e.ctrlKey && !e.metaKey),
    EditorView.updateListener.of(u => { if (u.docChanged) shown = -1 }),
    EditorView.domEventHandlers({
      mousemove(e, view) { mouse = { x: e.clientX, y: e.clientY }; if (mod(e) || shown >= 0) look(view, mod(e)) },
      mouseleave(_, view) { mouse = null; clear(view) },
      keydown(e, view) { if (e.key === 'Control' || e.key === 'Meta') look(view, true) },
      keyup(e, view) { if (e.key === 'Control' || e.key === 'Meta') clear(view) },
      blur(_, view) { clear(view) },
      mousedown(e, view) {
        if (e.button !== 0 || !mod(e)) return false
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
        if (pos === null) return false
        e.preventDefault()
        shown = -1
        if (definitionAt(view.state.doc.toString(), lang, pos)) goToDefinition(view, lang, pos)
        return true
      },
    }),
  ]
}

// ---- formatting ----

const working = new WeakSet<EditorView>()
async function format(view: EditorView, lang: Lang) {
  if (working.has(view)) return
  working.add(view)
  const doc = view.state.doc, code = doc.toString(), { tab, braces } = editorPrefs()
  try {
    const r = await api<Formatted>('POST', 'format', { lang, code, tab, braces })
    if (!view.dom.isConnected) return
    if (!view.state.doc.eq(doc)) return say(view, 'The code changed while it was being formatted. Press it again.')
    if ('error' in r) return say(view, r.error)
    if ('missing' in r) {
      if (lang === 'python') return say(view, 'Formatting Python needs Python installed.')
      const changes = indentRange(view.state, 0, doc.length)
      if (!changes.empty) view.dispatch({ changes, userEvent: 'format' })
      return say(view, 'Only the indentation was fixed. Install clang-format, then restart Heapstr, to format everything.')
    }
    const changes = spaceEdits(code, r.code)
    if (!changes.length) return say(view, 'Already formatted.')
    view.dispatch({ changes, userEvent: 'format' })
    say(view, 'Formatted.')
  } catch (e) { if (view.dom.isConnected) say(view, (e as Error).message) } finally { working.delete(view) }
}

// ---- lines ----

const newLineAbove: Command = view => {
  const { state } = view
  view.dispatch(state.update(state.changeByRange(r => {
    const line = state.doc.lineAt(r.head), indent = /^\s*/.exec(line.text)![0]
    return { changes: { from: line.from, insert: `${indent}\n` }, range: EditorSelection.cursor(line.from + indent.length) }
  }), { scrollIntoView: true, userEvent: 'input' }))
  return true
}
const joinLines: Command = view => {
  const { state } = view
  view.dispatch(state.update(state.changeByRange(r => {
    const a = state.doc.lineAt(r.from), last = Math.min(state.doc.lines, Math.max(a.number + 1, state.doc.lineAt(r.to).number)), changes: ChangeSpec[] = []
    let at = a.to
    for (let n = a.number; n < last; n++) {
      const x = state.doc.line(n), y = state.doc.line(n + 1), from = x.from + x.text.trimEnd().length, to = y.from + /^\s*/.exec(y.text)![0].length
      if (n === a.number) at = from
      if (to >= from) changes.push({ from, to, insert: x.text.trim() && y.text.trim() ? ' ' : '' })
    }
    return { changes, range: EditorSelection.cursor(at) }
  }), { scrollIntoView: true, userEvent: 'input' }))
  return true
}
const finishLine = (lang: Lang): Command => view => {
  const { state } = view
  view.dispatch(state.update(state.changeByRange(r => {
    const line = state.doc.lineAt(r.head), text = line.text.trimEnd(), add = lang === 'python' || !text.trim() || /[;{},(]$|^\s*(#|\/\/)/.test(text) ? '' : ';'
    return { changes: { from: line.from + text.length, to: line.to, insert: add }, range: EditorSelection.cursor(line.from + text.length + add.length) }
  }), { userEvent: 'input' }))
  return insertNewlineAndIndent(view)
}
const skipLines = (lang: Lang): Command => view => {
  const { doc, selection: { main } } = view.state, a = doc.lineAt(main.from), b = doc.lineAt(main.to)
  view.dispatch({ changes: skipEdits(doc.toString(), a.number, b.number > a.number && b.from === main.to ? b.number - 1 : b.number, lang === 'python' ? '#' : '//'), userEvent: 'input', scrollIntoView: true })
  return true
}

/** Turns the word before the cursor into the code it stands for. */
const expand = (lang: Lang): Command => view => {
  const { main, ranges } = view.state.selection
  if (view.state.readOnly || ranges.length > 1 || !main.empty) return false
  const word = /\w+$/.exec(view.state.sliceDoc(view.state.doc.lineAt(main.head).from, main.head))?.[0], text = word && expansion(editorKeys(), lang, word)
  if (!text) return false
  snippet(text)(view, null, main.head - word.length, main.head)
  return true
}

/** Your snippets among the suggestions, with what each one writes. */
export const suggestWords = (lang: Lang): Extension => {
  // Always the same list: a new one each time would start the asking over.
  const sources = [{ autocomplete: (cx: CompletionContext) => wordsAt(cx, lang) }, ...(lang === 'python' ? [] : [{ autocomplete: (cx: CompletionContext) => mineAt(cx, lang) }])]
  return EditorState.languageData.of(() => sources)
}
function wordsAt(cx: CompletionContext, lang: Lang): CompletionResult | null {
  if (!editorPrefs().suggest && !cx.explicit) return null
  const typed = cx.matchBefore(/\w+/), k = editorKeys(), before = typed ? cx.state.sliceDoc(cx.state.doc.lineAt(cx.pos).from, typed.from) : ''
  if (!typed || (typed.text.length < 2 && !cx.explicit) || /(?:\.|->|::|["'#]|\/\/.*)$/.test(before)) return null
  const names = [...new Set((k.words ?? WORDS).filter(w => (w.lang === lang || w.lang === 'all') && w.word.startsWith(typed.text)).map(w => w.word))]
  return names.length ? { from: typed.from, filter: false, options: names.map(word => {
    const text = expansion(k, lang, word)!
    return { label: word, detail: 'snippet', type: 'text', info: () => { const p = document.createElement('pre'); p.textContent = text.replace(/\$\{([^{}]*)\}/g, (_, n: string) => n || '…').replace(/\t/g, '    '); return p }, apply: snippet(text) }
  }) } : null
}

/** Whether a word is being typed where your own names make sense, and which are in reach. Python's own support has them already. */
function mineAt(cx: CompletionContext, lang: Lang): CompletionResult | null {
  if (!editorPrefs().suggest && !cx.explicit) return null
  const typed = cx.matchBefore(/[A-Za-z_]\w*/), before = cx.state.sliceDoc(cx.state.doc.lineAt(cx.pos).from, typed?.from ?? cx.pos)
  if (!typed || (typed.text.length < 2 && !cx.explicit) || /(?:\.|->|::|["'#\w]|\/\/.*)$/.test(before)) return null
  // After a type, a new name is on its way.
  if (!cx.explicit && /(?:[\w>\]]|[\w>] ?[&*]+)\s+$/.test(before) && !/\b(?:return|else|case|and|or|not|in|do|new|throw)\s+$/.test(before)) return null
  const all = namesAt(cx.state.doc.toString(), lang, typed.from, cx.pos), low = typed.text.toLowerCase()
  if (all.some(n => n.name === typed.text)) return null
  const fits = all.filter(n => n.name.toLowerCase().startsWith(low))
  return fits.length ? { from: typed.from, filter: false, options: fits.map(n => ({ label: n.name, detail: n.type, type: n.kind, ...(n.kind === 'function' && cx.state.sliceDoc(cx.pos, cx.pos + 1) !== '(' ? { apply: snippet(`${n.name}(\${})`) } : {}) })) } : null
}

// ---- all of it ----

/** Those that only look around also work in code that can't be changed. */
const LOOKS = new Set<CommandId>(['definition', 'back', 'next', 'every', 'cursorDown', 'cursorUp', 'line', 'wider', 'find', 'replace', 'goto', 'bracket', 'fold', 'unfold'])
const RUNS: Record<CommandId, (lang: Lang) => Command> = {
  format: lang => view => { void format(view, lang); return true }, definition: lang => view => goToDefinition(view, lang),
  rename: lang => view => { void rename(view, lang); return true }, extractVariable: lang => view => { void extract(view, lang, 'variable'); return true }, extractFunction: lang => view => { void extract(view, lang, 'function'); return true },
  back: () => goBack, skip: skipLines, finish: finishLine,
  comment: () => toggleComment, blockComment: () => view => toggleBlockComment(view) || toggleComment(view), below: () => insertBlankLine, above: () => newLineAbove,
  copyDown: () => copyLineDown, copyUp: () => copyLineUp, moveDown: () => moveLineDown, moveUp: () => moveLineUp, deleteLine: () => deleteLine, join: () => joinLines, indent: () => indentMore, dedent: () => indentLess,
  next: () => selectNextOccurrence, every: () => selectSelectionMatches, cursorDown: () => addCursorBelow, cursorUp: () => addCursorAbove, line: () => selectLine, wider: () => selectParentSyntax,
  find: () => openFind(false), replace: () => openFind(true), goto: () => openGoto, bracket: () => cursorMatchingBracket, fold: () => foldCode, unfold: () => unfoldCode,
}
const commandFor = (id: CommandId, lang: Lang) => RUNS[id](lang)
export const runCommand = (view: EditorView, id: CommandId, lang: Lang) => { view.focus(); return commandFor(id, lang)(view) }

/** CodeMirror's own keys, without the ones that can be changed here: a key that was given up does nothing. */
const OURS = new Set<unknown>([
  copyLineDown, copyLineUp, moveLineDown, moveLineUp, deleteLine, indentMore, indentLess, insertBlankLine, toggleComment, toggleBlockComment, selectNextOccurrence, selectSelectionMatches,
  addCursorAbove, addCursorBelow, selectLine, selectParentSyntax, openSearchPanel, closeSearchPanel, findNext, gotoLine, cursorMatchingBracket, foldCode, unfoldCode,
])
export const others = (keys: readonly KeyBinding[]) => keys.filter(k => !OURS.has(k.run))

export const hotkeys = (k: EditorKeys, lang: Lang): KeyBinding[] => COMMANDS.flatMap((c): KeyBinding[] => {
  const key = keyOf(k, c.id), run = commandFor(c.id, lang)
  return key ? [{ key, run: view => (view.state.readOnly && !LOOKS.has(c.id) ? false : run(view)), preventDefault: true, ...(c.id === 'find' || c.id === 'replace' || c.id === 'goto' ? { scope: 'editor search-panel' } : {}) }] : []
})
export const tabWords = (lang: Lang): KeyBinding => ({ key: 'Tab', run: expand(lang) })

const LANG_OF = new WeakMap<EditorView, Lang>()
/** What `gd` in Vim's normal mode needs to know about an editor. */
export const speaks = (view: EditorView, lang: Lang) => { LANG_OF.set(view, lang) }
Vim.defineAction('heapstrDefinition', (cm: { cm6: EditorView }) => { goToDefinition(cm.cm6, LANG_OF.get(cm.cm6) ?? 'cpp') })
Vim.mapCommand('gd', 'action', 'heapstrDefinition', {}, { context: 'normal' })

export const navigation = (lang: Lang): Extension => [spoken, refactoring, trail, arrivedAt, linked, links(lang)]
