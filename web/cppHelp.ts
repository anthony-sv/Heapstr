import { acceptCompletion } from '@codemirror/autocomplete'
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { cppLanguage } from '@codemirror/lang-cpp'
import { classHighlighter, highlightCode } from '@lezer/highlight'
import { StateEffect, StateField } from '@codemirror/state'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, hoverTooltip, ViewPlugin } from '@codemirror/view'
import type { DecorationSet, Tooltip, ViewUpdate } from '@codemirror/view'
import { signature } from '../shared/hover.ts'
import type { Hover, Problem } from '../shared/hover.ts'
import { formsOf, kindOf, knownAt, STL, varsIn } from '../shared/stl.ts'
import type { Entry, Known, Member } from '../shared/stl.ts'
import { api } from './api.ts'
import { cppStd } from './cppStd.ts'
import { editorPrefs, onEditorPrefs } from './editorSettings.ts'
import { insertStl } from './stlInsert.ts'

// What the editor says about C++: a card under the mouse, names as you type, and a line under what wouldn't compile.

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
/** C++ in colour, as plain elements. */
export function colored(code: string, into: HTMLElement = el('code')): HTMLElement {
  highlightCode(code, cppLanguage.parser.parse(code), classHighlighter, (text, cls) => { into.append(cls ? el('span', cls, text) : text) }, () => { into.append('\n') })
  return into
}

export const STL_OPEN = 'heapstr-stl'
const openSheet = (name: string) => window.dispatchEvent(new CustomEvent(STL_OPEN, { detail: name }))

/** What the sheet says, short enough for a card. */
function about({ entry: e, member: m }: Known, sheet: boolean): HTMLElement {
  const box = el('div', 'tip-doc'), head = el('div', 'tip-head')
  head.append(colored(m ? m[0] : e.name, el('code', 'tip-name')), el('span', 'tip-cost', m ? m[1] : e.cost))
  box.append(head, el('p', '', m ? m[2] : e.about))
  if (!m) {
    const ex = colored(e.ex, el('pre', 'tip-code')), out = el('span', 'tip-out', `\n→ ${e.out}`)
    ex.append(out)
    box.append(ex)
  }
  if (e.trap) { const p = el('p', 'tip-trap'); p.append(el('b', '', 'Careful: '), e.trap); box.append(p) }
  if (sheet) { const b = el('button', 'link', 'Open in the STL sheet') as HTMLButtonElement; b.type = 'button'; b.onmousedown = x => x.preventDefault(); b.onclick = () => openSheet(e.name); box.append(b) }
  return box
}
/** What clangd knows: the type, the size, where it is in its struct. */
function facts(h: Hover, known: boolean): HTMLElement | null {
  const box = el('div', 'tip-type'), sign = signature(h)
  // For a name from the library the card already says more than an unreadable signature does.
  if (known) { if (h.returns && h.returns !== 'void' && h.returns.length < 90) box.append(el('span', 'quiet', 'Gives '), colored(h.returns)) }
  else if (h.type && !/^(function|instance-method|static-method|constructor)$/.test(h.kind)) box.append(colored(`${h.type} ${h.name}`))
  else if (sign && !/^(namespace|type-alias)$/.test(h.kind)) { box.append(colored(sign)); if (/^auto /.test(sign) && h.returns) box.append(el('span', 'quiet', ` gives `), colored(h.returns)) }
  const said = [h.value && `= ${h.value.replace(/ \(0x\w+\)$/, '')}`, h.size, h.align && `aligned to ${h.align}`, h.offset && `starts at byte ${h.offset.replace(/ bytes?$/, '')}`, h.padding && `then ${h.padding} of padding`].filter(Boolean)
  if (said.length && !known) box.append(el('div', 'tip-facts', said.join(' · ')))
  if (h.doc && !known) box.append(el('p', '', h.doc))
  return box.childNodes.length ? box : null
}

const hovers = (sheet: boolean): Extension => hoverTooltip(async (view, pos): Promise<Tooltip | null> => {
  if (!editorPrefs().docs) return null
  const { state } = view, code = state.doc.toString(), line = state.doc.lineAt(pos), word = state.wordAt(pos)
  if (!word && !wrongAt(state, pos)) return null
  const known = knownAt(code, pos), wrong = wrongAt(state, pos)
  const asked = sheet && word ? api<{ hover: Hover | null }>('POST', 'clangd/hover', { code, line: line.number - 1, column: Math.min(pos, word.to - 1) - line.from }).then(r => r.hover, () => null) : null
  // The first answer can take a while. What is known already doesn't wait for it.
  const h = known || wrong ? null : await asked
  const own = h && facts(h, false)
  if (!known && !own && !wrong) return null
  return {
    pos: known?.from ?? word?.from ?? pos, end: known?.to ?? word?.to ?? pos, above: true,
    create: () => {
      const dom = el('div', 'cm-tip')
      if (wrong) dom.append(el('p', 'tip-wrong', wrong.message))
      if (own) dom.append(own)
      if (known) dom.append(about(known, sheet))
      if (known || wrong) void asked?.then(x => { const more = x && dom.isConnected && facts(x, !!known); if (more) { dom.querySelector('.tip-doc')?.before(more) ?? dom.append(more); view.requestMeasure() } })
      return { dom }
    },
  }
}, { hoverTime: 350, hideOnChange: true })

// ---- names as you type ----

const memberName = (m: Member) => /\.(\w+)\(/.exec(m[0].replace(/^\*/, ''))?.[1]
function complete(cx: CompletionContext): CompletionResult | null {
  if (!editorPrefs().suggest && !cx.explicit) return null
  const word = cx.matchBefore(/(?:(?:std|ranges|views)::)*\w*/)!, typed = /\w*$/.exec(word.text)![0], line = cx.state.doc.lineAt(cx.pos), before = line.text.slice(0, word.from - line.from)
  if (/^\s*#|\/\//.test(before)) return null
  const code = cx.state.doc.toString()
  const called = /([A-Za-z_]\w*)\s*(?:\.|->)\s*$/.exec(before)
  if (called) {
    const vars = varsIn(code, cx.pos), kind = kindOf(vars, called[1]!), e = kind && STL.find(x => x.kind === kind)
    if (!e) return null
    const seen = new Set<string>()
    const options = e.members!.flatMap((m): Completion[] => {
      const name = memberName(m)
      if (!name || seen.has(name) || !name.startsWith(typed) || Number(m[3] ?? 17) > Number(cppStd())) return []
      seen.add(name)
      return [{ label: name, detail: m[1], type: 'method', info: () => about({ entry: e, member: m }, false), apply: (view, _, from, to) => insertStl(view, null, { code: m[0].replace(/^\*/, '').replace(/^\w+\./, '') }, { from, to }) }]
    })
    return options.length ? { from: cx.pos - typed.length, options, filter: false } : null
  }
  // After a type or a comma in a declaration, a name of your own is on its way.
  if (!cx.explicit && (typed.length < 2 || /(?:[\w>\]]|[\w>] ?[&*]+)\s+$/.test(before) && !/\b(?:return|else|case|and|or|not|in|do)\s+$/.test(before))) return null
  if (/(?:\.|->|"|')$/.test(before)) return null
  const space = /(ranges|views)::\w*$/.exec(word.text)?.[1], own = Object.values(varsIn(code)).flat()
  if (own.includes(typed)) return null
  const options = STL.filter(e => !e.name.includes(' ')).flatMap((e): Completion[] => {
    const view = /^(views|ranges)::(.+)/.exec(e.name), short = view ? view[2]! : e.name
    if (space === 'views' ? view?.[1] !== 'views' : view && !space && typed && !e.name.startsWith(typed)) return []
    if (!short.startsWith(typed) && !(view && e.name.startsWith(typed))) return []
    const form = formsOf(e, cppStd(), varsIn(code, cx.pos)).find(f => !space || f.code.includes(`${space}::`))
    if (!form) return []
    // `v | views::reverse` typed as far as the bar only needs the rest.
    const rest = /\|\s*$/.test(before) && view ? { ...form, code: form.code.replace(/^\w+ \| /, ''), res: undefined } : form
    return [{ label: e.name, detail: e.cost, type: e.kind ? 'class' : 'function', info: () => about({ entry: e }, false), apply: (v, _, from, to) => insertStl(v, e, rest, { from, to }) }]
  })
  return options.length ? { from: word.from, options, filter: false } : null
}

// ---- what wouldn't compile ----

const setWrong = StateEffect.define<Problem[]>()
type Wrong = { marks: DecorationSet }
const wrong = StateField.define<Wrong>({
  create: () => ({ marks: Decoration.none }),
  update(v, tr) {
    // A mark goes as soon as you change what it is about.
    let marks = v.marks.map(tr.changes)
    if (tr.docChanged) tr.changes.iterChangedRanges((_a, _b, from, to) => { marks = marks.update({ filter: (a, b) => b < from || a > to, filterFrom: 0 }) })
    for (const e of tr.effects) if (e.is(setWrong)) {
      const { doc } = tr.state, place = (line: number, ch: number) => { const l = doc.line(Math.min(doc.lines, line + 1)); return Math.min(l.to, l.from + ch) }
      marks = Decoration.set(e.value.flatMap(p => {
        let from = place(p.line, p.from), to = place(p.toLine, p.to)
        const line = doc.lineAt(from)
        if (to > line.to) to = line.to
        if (to <= from) { to = Math.min(line.to, from + 1); if (to <= from) from = Math.max(line.from, to - 1) }
        return to > from ? [Decoration.mark({ class: 'cm-wrong', problem: p }).range(from, to)] : []
      }), true)
    }
    return { marks }
  },
  provide: f => EditorView.decorations.from(f, v => v.marks),
})
function wrongAt(state: EditorState, pos: number): Problem | null {
  let hit: Problem | null = null
  state.field(wrong, false)?.marks.between(pos, pos, (_a, _b, d) => { hit ??= d.spec.problem as Problem })
  return hit
}
/** Where each error starts. */
export function wrongPlaces(state: EditorState): number[] {
  const at: number[] = []
  for (const i = state.field(wrong, false)?.marks.iter(); i?.value; i.next()) at.push(i.from)
  return at
}
/** Asks once you stop typing. */
const PAUSE = 900
const checks = ViewPlugin.fromClass(class {
  timer: ReturnType<typeof setTimeout> | undefined
  off = onEditorPrefs(() => this.later(0))
  gone = false
  view: EditorView
  constructor(view: EditorView) {
    this.view = view
    // It starts now, so it is ready by the first time you point at something.
    if (editorPrefs().docs || editorPrefs().errors) void api('POST', 'clangd/warm', { code: view.state.doc.toString() }).catch(() => { /* only the sheet, then */ })
    this.later(PAUSE)
  }
  update(u: ViewUpdate) { if (u.docChanged) this.later(PAUSE) }
  later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.ask(), ms) }
  async ask() {
    if (this.gone) return
    const { doc } = this.view.state
    const r = editorPrefs().errors && doc.length < 200_000 ? await api<{ problems: Problem[] | null }>('POST', 'clangd/check', { code: doc.toString() }).catch(() => null) : { problems: [] }
    if (r?.problems && !this.gone && this.view.state.doc.eq(doc)) this.view.dispatch({ effects: setWrong.of(r.problems) })
  }
  destroy() { this.gone = true; clearTimeout(this.timer); this.off() }
})

/** `live` is for a whole program that is being written; without it there are only the cards from the sheet. */
export const cppHelp = (live: boolean, readOnly: boolean): Extension => [
  hovers(live),
  ...(readOnly ? [] : [cppLanguage.data.of({ autocomplete: complete })]),
  ...(live && !readOnly ? [wrong, checks] : []),
]
/** Tab takes the suggestion too, after your own Tab words had their turn. */
export const tabSuggestion = { key: 'Tab', run: acceptCompletion }
