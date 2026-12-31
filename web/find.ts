import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchPanelOpen, SearchQuery, selectMatches, setSearchQuery } from '@codemirror/search'
import { StateEffect, StateField } from '@codemirror/state'
import type { EditorState, Extension, SelectionRange } from '@codemirror/state'
import { Decoration, EditorView, runScopeHandlers, showPanel } from '@codemirror/view'
import type { KeyBinding, Panel, ViewUpdate } from '@codemirror/view'
import { longestFirst } from '../shared/pattern.ts'
import { readGoto } from '../shared/goto.ts'
import { keyOf } from '../shared/keys.ts'
import type { CommandId } from '../shared/keys.ts'
import { arrive } from './editorCommands.ts'
import { editorKeys } from './editorKeys.ts'
import { PATHS } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { caps } from './KeySettings.tsx'

// Find, replace and go to a line: a bar above the code, so it never covers what it found.

// ---- small parts ----

type Attrs = Record<string, string>
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  e.append(...kids)
  return e
}
function icon(name: IconName) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  p.setAttribute('d', PATHS[name]); s.append(p)
  return s
}
const button = (face: Node | string, label: string, key: string, run: () => void, cls = 'find-icon') => {
  const b = el('button', { type: 'button', class: cls, title: key ? `${label} (${caps(key).join('+')})` : label, ...(typeof face === 'string' && face === label ? {} : { 'aria-label': label }) }, face)
  // The field keeps the cursor, so you can go on typing after a click.
  b.addEventListener('mousedown', e => e.preventDefault())
  b.addEventListener('click', run)
  return b
}
const keyFor = (id: CommandId) => keyOf(editorKeys(), id)
/** Changes how tall the bars are without moving the code you are looking at. */
function steady(view: EditorView, change: () => void) {
  const s = view.scrollDOM, was = s.getBoundingClientRect().top, at = s.scrollTop
  change()
  if (at > 0) s.scrollTop = at + s.getBoundingClientRect().top - was
}

// ---- find and replace ----

/** Only look in here. It grows and shrinks with the code. */
const setScope = StateEffect.define<{ from: number; to: number } | null>()
const scope = StateField.define<{ from: number; to: number } | null>({
  create: () => null,
  update(v, tr) {
    if (v && tr.docChanged) v = { from: tr.changes.mapPos(v.from, -1), to: tr.changes.mapPos(v.to, 1) }
    for (const e of tr.effects) if (e.is(setScope)) v = e.value
    return v && v.to > v.from ? v : null
  },
  provide: f => EditorView.decorations.from(f, v => (v ? Decoration.set([Decoration.mark({ class: 'find-scope', inclusive: true }).range(v.from, v.to)]) : Decoration.none)),
})
const inScope = (_: string, state: EditorState, from: number, to: number) => { const s = state.field(scope, false); return !s || (from >= s.from && to <= s.to) }

const MOST = 999
type Matches = { all: { from: number; to: number }[]; more: boolean }
export function matches(state: EditorState): Matches {
  const q = getSearchQuery(state), all: Matches['all'] = []
  if (!q.valid) return { all, more: false }
  const cur = q.getCursor(state)
  for (let r = cur.next(); !r.done; r = cur.next()) {
    if (r.value.to === r.value.from) continue
    if (all.length === MOST) return { all, more: true }
    all.push({ from: r.value.from, to: r.value.to })
  }
  return { all, more: false }
}
/** The match the cursor is on, or in. */
const onMatch = (m: Matches, { from, to }: SelectionRange) => m.all.findIndex(r => r.from <= from && to <= r.to)

/** How you last looked for something. The next file starts with it too. */
const last = { text: '', replace: '', caseSensitive: false, wholeWord: false, regexp: false, replacing: false }
/** What is looked for. In a list of words like Print|Println the longer one goes first, or it would never be found. */
const written = (text: string) => (last.regexp ? longestFirst(text) : text)
type Switch = 'caseSensitive' | 'wholeWord' | 'regexp'

class FindBar implements Panel {
  dom: HTMLElement
  top = true
  view: EditorView
  field: HTMLInputElement
  other: HTMLInputElement
  count = el('span', { class: 'find-count', role: 'status' })
  switches: Record<Switch, HTMLButtonElement>
  within: HTMLButtonElement
  opener: HTMLButtonElement
  steps: HTMLButtonElement[]
  swaps: HTMLButtonElement[]
  found: Matches
  /** Where typing starts looking, so that a longer word doesn't walk away from the first match. */
  origin: number
  moving = false
  constructor(view: EditorView) {
    this.view = view
    this.origin = view.state.selection.main.from
    this.field = el('input', { class: 'find-input', placeholder: 'Find', 'aria-label': 'Find', 'main-field': 'true', spellcheck: 'false', autocomplete: 'off' })
    this.other = el('input', { class: 'find-input', placeholder: 'Replace with', 'aria-label': 'Replace with', spellcheck: 'false', autocomplete: 'off' })
    const flip = (k: Switch, face: string, label: string, key: string) => button(face, label, key, () => { last[k] = !last[k]; this.look() }, 'find-switch')
    this.switches = { caseSensitive: flip('caseSensitive', 'Aa', 'Match upper and lower case', 'Alt-c'), wholeWord: flip('wholeWord', 'ab', 'Whole words only', 'Alt-w'), regexp: flip('regexp', '.*', 'Regular expression', 'Alt-x') }
    this.switches.wholeWord.classList.add('find-word')
    this.within = button(icon('rows'), 'Only in the selected lines', 'Alt-l', () => this.toggleScope())
    this.opener = button(icon('chevron'), 'Replace', keyFor('replace'), () => this.open(!last.replacing))
    const every = button(icon('cursors'), 'Select every match, to type in all of them', 'Alt-Enter', () => this.selectAll())
    this.steps = [button(icon('up'), 'Previous match', 'Shift-Enter', () => this.step(findPrevious)), button(icon('down'), 'Next match', 'Enter', () => this.step(findNext)), every]
    this.swaps = [button('Replace', 'Replace', 'Enter', () => this.replace(), 'find-text'), button('Replace all', 'Replace all', 'Mod-Alt-Enter', () => this.replaceAll(), 'find-text')]
    this.dom = el('div', { class: 'find-bar', role: 'search', 'aria-label': 'Find in the code' },
      this.opener,
      el('div', { class: 'find-field' }, this.field, ...Object.values(this.switches)),
      el('div', { class: 'find-tools' }, this.count, ...this.steps, this.within, button('×', 'Close', 'Escape', () => closeFind(view))),
      el('div', { class: 'find-field find-swap' }, this.other), el('div', { class: 'find-tools find-swap' }, ...this.swaps))
    if (view.state.readOnly) this.opener.hidden = true
    this.field.value = last.text; this.other.value = last.replace
    this.field.addEventListener('input', () => { last.text = this.field.value; this.look() })
    this.other.addEventListener('input', () => { last.replace = this.other.value; this.commit() })
    this.dom.addEventListener('keydown', e => this.key(e))
    this.found = matches(view.state)
    this.draw()
  }
  commit() {
    const q = new SearchQuery({ search: written(last.text), replace: last.replace, caseSensitive: last.caseSensitive, wholeWord: last.wholeWord, regexp: last.regexp, literal: !last.regexp, test: this.view.state.field(scope) ? inScope : undefined })
    this.view.dispatch({ effects: setSearchQuery.of(q) })
  }
  /** Looks again, and shows the first match from where you were. */
  look() {
    this.commit()
    const { all } = this.found, r = all.find(m => m.to > this.origin) ?? all[0]
    if (r) this.pick(r)
  }
  pick(r: { from: number; to: number }) {
    this.moving = true
    this.view.dispatch({ selection: { anchor: r.from, head: r.to }, effects: EditorView.scrollIntoView(r.from, { y: 'nearest', yMargin: 60 }), userEvent: 'select.search' })
    this.moving = false
  }
  step(run: (v: EditorView) => boolean) { if (this.found.all.length) run(this.view) }
  selectAll() { if (selectMatches(this.view)) this.view.focus() }
  replace() {
    if (this.view.state.readOnly || !this.found.all.length) return
    // What the count calls the current match is the one that is replaced, also when the cursor is only inside it.
    const sel = this.view.state.selection.main, at = this.found.all[onMatch(this.found, sel)]
    if (at && (at.from !== sel.from || at.to !== sel.to)) this.pick(at)
    replaceNext(this.view)
  }
  replaceAll() {
    if (this.view.state.readOnly || !this.found.all.length) return
    let n = 0
    const cur = getSearchQuery(this.view.state).getCursor(this.view.state)
    while (!cur.next().done) n++
    if (replaceAll(this.view)) { this.count.textContent = `${n} replaced`; this.count.classList.remove('none') }
  }
  open(on: boolean) {
    if (this.view.state.readOnly) return
    steady(this.view, () => { last.replacing = on; this.draw() });
    (on && this.field.value ? this.other : this.field).focus()
  }
  toggleScope() {
    const { state } = this.view, { from, to } = state.selection.main, on = !!state.field(scope)
    const a = state.doc.lineAt(from), b = state.doc.lineAt(to > from && state.doc.lineAt(to).from === to ? to - 1 : to)
    this.view.dispatch({ effects: setScope.of(on ? null : { from: a.from, to: b.to }) })
    this.origin = on ? from : a.from
    this.look()
  }
  key(e: KeyboardEvent) {
    const plain = !e.ctrlKey && !e.metaKey, alt = e.altKey && plain && !e.shiftKey, take = (run: () => void) => { e.preventDefault(); e.stopPropagation(); run() }
    if (e.isComposing) return
    // The physical key: with Option held, a Mac types another letter.
    const by = alt ? ({ KeyC: this.switches.caseSensitive, KeyW: this.switches.wholeWord, KeyX: this.switches.regexp, KeyL: this.within } as Record<string, HTMLButtonElement>)[e.code] : undefined
    if (by) return take(() => by.click())
    const typing = e.target === this.field || e.target === this.other
    if (e.key === 'Enter' && typing) {
      if (e.altKey && (e.ctrlKey || e.metaKey)) return take(() => { if (last.replacing) this.replaceAll() })
      if (alt) return take(() => this.selectAll())
      if (plain) return take(() => (e.target === this.other ? this.replace() : this.step(e.shiftKey ? findPrevious : findNext)))
    }
    if (runScopeHandlers(this.view, e, 'search-panel')) { e.preventDefault(); e.stopPropagation() }
  }
  mount() { this.field.select() }
  update(u: ViewUpdate) {
    const asked = u.transactions.some(t => t.effects.some(e => e.is(setSearchQuery) || e.is(setScope)))
    // Moving in the code, or to another match, is where the next search starts from.
    if (u.docChanged) this.origin = u.changes.mapPos(this.origin)
    if (u.selectionSet && !this.moving) this.origin = u.state.selection.main.from
    if (u.transactions.some(t => t.effects.some(e => e.is(setSearchQuery)))) { const q = getSearchQuery(u.state); if (q.search !== written(this.field.value)) this.field.value = last.text = q.search }
    if (asked || u.docChanged) this.found = matches(u.state)
    if (asked || u.docChanged || u.selectionSet) this.draw()
  }
  draw() {
    const { all, more } = this.found, q = getSearchQuery(this.view.state), at = onMatch(this.found, this.view.state.selection.main), none = !!last.text && !all.length
    for (const k of Object.keys(this.switches) as Switch[]) this.switches[k].setAttribute('aria-pressed', String(last[k]))
    this.within.setAttribute('aria-pressed', String(!!this.view.state.field(scope)))
    this.dom.classList.toggle('replacing', last.replacing && !this.view.state.readOnly)
    this.opener.setAttribute('aria-expanded', String(last.replacing))
    this.count.classList.toggle('none', none)
    this.count.textContent = !last.text ? '' : !q.valid && last.regexp ? 'Not a valid pattern' : none ? 'No matches' : more ? `${at < 0 ? '' : `${at + 1} of `}${MOST}+` : at < 0 ? `${all.length} found` : `${at + 1} of ${all.length}`
    for (const b of [...this.steps, ...this.swaps]) b.disabled = !all.length
  }
}

const barOf = new WeakMap<EditorView, FindBar>()
export function closeFind(view: EditorView) {
  if (!searchPanelOpen(view.state)) return false
  steady(view, () => { closeSearchPanel(view); view.dispatch({ effects: setScope.of(null) }) })
  view.focus()
  return true
}
/** Opens the bar with what is selected, or the word under the cursor. Several selected lines become the place to look in. */
export const openFind = (replacing: boolean) => (view: EditorView) => {
  const { state } = view, sel = state.selection.main, was = searchPanelOpen(state), typing = was && !view.hasFocus
  closeGoto(view)
  const lines = !sel.empty && state.doc.lineAt(sel.from).number !== state.doc.lineAt(sel.to).number
  if (!typing && !lines) {
    const word = sel.empty ? state.wordAt(sel.head) : sel, text = word ? state.sliceDoc(word.from, word.to) : ''
    if (text.trim() && text.length <= 200) { last.text = text; if (last.regexp) last.text = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
  }
  if (replacing) last.replacing = true
  steady(view, () => {
    // CodeMirror fills in the selection by itself, also when that is several lines.
    const text = last.text
    if (!was) openSearchPanel(view)
    last.text = text
    const bar = barOf.get(view)!
    if (!typing) { bar.field.value = last.text; if (lines) view.dispatch({ effects: setScope.of({ from: sel.from, to: sel.to }) }); bar.commit() }
    bar.draw()
    // With something to look for already there, Replace goes straight to what to put instead.
    const to = replacing && last.text && !state.readOnly ? bar.other : bar.field
    to.focus(); to.select()
  })
  return true
}

// ---- go to a line ----

const asking = StateEffect.define<boolean>(), peek = StateEffect.define<number | null>()
const goingTo = StateField.define<boolean>({
  create: () => false,
  update(v, tr) { for (const e of tr.effects) if (e.is(asking)) v = e.value; return v },
  provide: f => showPanel.from(f, on => (on ? gotoBar : null)),
})
const peeked = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    v = v.map(tr.changes)
    for (const e of tr.effects) { if (e.is(peek)) v = e.value === null ? Decoration.none : Decoration.set([Decoration.line({ class: 'goto-line' }).range(e.value)]); if (e.is(asking) && !e.value) v = Decoration.none }
    return v
  },
  provide: f => EditorView.decorations.from(f),
})
function gotoBar(view: EditorView): Panel {
  const { doc, selection } = view.state, now = doc.lineAt(selection.main.head).number, top = view.scrollDOM.scrollTop
  const field = el('input', { class: 'find-input', placeholder: `1 to ${doc.lines}`, 'aria-label': 'Line to go to', spellcheck: 'false', autocomplete: 'off' }), about = el('span', { class: 'goto-about', role: 'status' })
  const read = () => readGoto(field.value, now, view.state.doc.lines)
  const leave = () => { view.scrollDOM.scrollTop = top; closeGoto(view); view.focus() }
  const show = () => {
    const g = read(), text = field.value.trim(), lines = view.state.doc.lines
    about.classList.toggle('none', !!text && text !== '+' && text !== '-' && !g)
    about.textContent = !text ? `You are on line ${now}. Also: +5, -5, or 42:7 for a column.` : g?.out === 'past' ? `The last line is ${lines}.` : g?.out === 'before' ? 'The first line is 1.' : g ? `Line ${g.line} of ${lines}${g.col > 1 ? `, column ${g.col}` : ''}` : text === '+' || text === '-' ? `How many lines ${text === '+' ? 'down' : 'up'}?` : 'Type a number, like 42, +5 or 42:7.'
    const at = g ? view.state.doc.line(g.line).from : null
    view.dispatch({ effects: [peek.of(at), ...(at === null ? [] : [EditorView.scrollIntoView(at, { y: 'center' })])] })
    if (at === null) view.scrollDOM.scrollTop = top
  }
  field.addEventListener('input', show)
  const dom = el('div', { class: 'find-bar goto-bar', role: 'search', 'aria-label': 'Go to a line' }, el('span', { class: 'goto-name' }, 'Go to line'), el('div', { class: 'find-field' }, field), about, button('×', 'Close', 'Escape', leave))
  dom.addEventListener('keydown', e => {
    if (e.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave() }
    else if (e.key === 'Enter' && e.target === field && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); e.stopPropagation()
      const g = read()
      if (!field.value.trim()) return leave()
      if (!g) return field.select()
      const line = view.state.doc.line(g.line)
      closeGoto(view)
      // Without a column, the cursor goes to where the code of the line starts.
      arrive(view, g.col > 1 ? Math.min(line.from + g.col - 1, line.to) : line.from + /^\s*/.exec(line.text)![0].length, line.to)
    } else if (runScopeHandlers(view, e, 'search-panel')) { e.preventDefault(); e.stopPropagation() }
  })
  dom.addEventListener('focusout', e => { if (document.hasFocus() && !dom.contains(e.relatedTarget as Node | null)) setTimeout(() => { if (dom.isConnected && !dom.contains(document.activeElement)) closeGoto(view) }) })
  about.textContent = `You are on line ${now}. Also: +5, -5, or 42:7 for a column.`
  return { dom, top: true, mount: () => field.focus() }
}
function closeGoto(view: EditorView) { if (view.state.field(goingTo, false)) view.dispatch({ effects: asking.of(false) }) }
export function openGoto(view: EditorView) {
  closeFind(view)
  if (!view.state.field(goingTo)) steady(view, () => view.dispatch({ effects: asking.of(true) }))
  view.dom.querySelector<HTMLInputElement>('.goto-bar input')?.focus()
  return true
}

// ---- all of it ----

export const findKeys: KeyBinding[] = [
  { key: 'F3', run: findNext, shift: findPrevious, scope: 'editor search-panel', preventDefault: true },
  { key: 'Escape', run: closeFind, scope: 'editor search-panel' },
]
export const finding = (): Extension => [
  scope, goingTo, peeked,
  search({ top: true, createPanel: view => { const b = new FindBar(view); barOf.set(view, b); return b }, scrollToMatch: r => EditorView.scrollIntoView(r, { y: 'nearest', yMargin: 60 }) }),
]
