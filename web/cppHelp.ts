import { acceptCompletion, snippet } from '@codemirror/autocomplete'
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { cppLanguage } from '@codemirror/lang-cpp'
import { classHighlighter, highlightCode } from '@lezer/highlight'
import { StateEffect, StateField } from '@codemirror/state'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, hoverTooltip, ViewPlugin } from '@codemirror/view'
import type { DecorationSet, Tooltip, ViewUpdate } from '@codemirror/view'
import { namesAt } from '../shared/define.ts'
import type { Doc } from '../shared/doc.ts'
import { signature } from '../shared/hover.ts'
import type { Hover, Name, Problem } from '../shared/hover.ts'
import { formsOf, kindOf, knownAt, STL, varsIn } from '../shared/stl.ts'
import type { Entry, Known, Member } from '../shared/stl.ts'
import { api } from './api.ts'
import { copyAt, copyCard, copyWarnings } from './copies.ts'
import { cppStd } from './cppStd.ts'
import { editorPrefs, onEditorPrefs } from './editorSettings.ts'
import { math } from './markdown.ts'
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
/** Text with `code` in it, and addresses you can open. */
function prose(text: string, into: HTMLElement): HTMLElement {
  for (const part of text.split(/(`[^`]+`|\u0001[^\u0001]*\u0001|\u0002[^\u0002]*\u0002|https?:\/\/[^\s)]+[^\s).,])/)) {
    if (/^`.+`$/.test(part)) into.append(colored(part.slice(1, -1)))
    else if (/^[\u0001\u0002]/.test(part)) { const m = el('span', part[0] === '\u0002' ? 'tip-math' : ''); m.innerHTML = math(part.slice(1, -1), part[0] === '\u0002'); into.append(m) }
    else if (/^https?:/.test(part)) { const a = el('a', '', part.replace(/^https?:\/\/(?:www\.)?([^/]+).*/, '$1')) as HTMLAnchorElement; a.href = part; a.target = '_blank'; a.rel = 'noreferrer'; a.title = part; into.append(a) }
    else into.append(part)
  }
  return into
}
/** The comment above something, laid out. */
function notes(d: Doc): HTMLElement {
  const box = el('div', 'tip-notes')
  for (const t of d.text) {
    if (t.startsWith('```')) { box.append(colored(t.slice(3), el('pre', 'tip-code'))); continue }
    const [first, ...items] = t.split(/\n?- (?=\S)/).length > 1 && /(^|\n)- /.test(t) ? t.split(/(?:^|\n)- /) : [t]
    if (first) box.append(prose(first, el('p')))
    if (items.length) { const ul = el('ul'); for (const i of items) ul.append(prose(i, el('li'))); box.append(ul) }
  }
  const rows: [Node, string][] = [...d.params.map(([n, t]): [Node, string] => [el('code', '', n), t]), ...(d.returns ? [[document.createTextNode('Returns'), d.returns] as [Node, string]] : []), ...d.more.map(([n, t]): [Node, string] => [document.createTextNode(n), t])]
  if (rows.length) { const dl = el('dl'); for (const [n, t] of rows) { const dt = el('dt'); dt.append(n); dl.append(dt, prose(t, el('dd'))) } box.append(dl) }
  return box
}
/** What clangd knows: the type, the size, where it is in its struct. */
function facts(h: Hover, known: boolean): HTMLElement | null {
  const box = el('div', 'tip-type'), sign = signature(h)
  // For a name from the library the card already says more than an unreadable signature does.
  if (h.type && /^(?:auto|decltype)/.test(h.name)) box.append(h.type === 'a lambda' ? el('span', '', 'A lambda') : colored(h.type))
  else if (known) { if (h.returns && h.returns !== 'void' && h.returns.length < 90) box.append(el('span', 'quiet', 'Gives '), colored(h.returns)) }
  else if (h.type && !/^(function|instance-method|static-method|constructor)$/.test(h.kind)) box.append(colored(`${h.type} ${h.name}`))
  else if (sign && !/^(namespace|type-alias)$/.test(h.kind)) { box.append(colored(sign)); if (/^auto /.test(sign) && h.returns) box.append(el('span', 'quiet', ` gives `), colored(h.returns)) }
  const said = [h.value && `= ${h.value.replace(/ \(0x\w+\)$/, '')}`, h.size, h.align && `aligned to ${h.align}`, h.offset && `starts at byte ${h.offset.replace(/ bytes?$/, '')}`, h.padding && `then ${h.padding} of padding`].filter(Boolean)
  if (said.length && !known) box.append(el('div', 'tip-facts', said.join(' · ')))
  if (h.doc && !known) box.append(notes(h.doc))
  // The card already says the main thing, so the library's own notes wait until you ask for them.
  if (h.doc && known) { const more = document.createElement('details'); more.append(el('summary', '', 'Notes from the library'), notes(h.doc)); box.append(more) }
  return box.childNodes.length ? box : null
}

const hovers = (sheet: boolean): Extension => hoverTooltip(async (view, pos): Promise<Tooltip | null> => {
  const { state } = view, copied = copyAt(state, pos)
  if (!editorPrefs().docs) return copied && { pos: copied.from, end: copied.to, above: true, create: () => { const dom = el('div', 'cm-tip'); dom.append(copyCard(view, copied)); return { dom } } }
  const code = state.doc.toString(), line = state.doc.lineAt(pos), word = state.wordAt(pos)
  if (!word && !wrongAt(state, pos) && !copied) return null
  const known = knownAt(code, pos), wrong = wrongAt(state, pos)
  const asked = sheet && word ? api<{ hover: Hover | null }>('POST', 'clangd/hover', { code, line: line.number - 1, column: Math.min(pos, word.to - 1) - line.from }).then(r => r.hover, () => null) : null
  // The first answer can take a while. What is known already doesn't wait for it.
  const h = known || wrong || copied ? null : await asked
  const own = h && facts(h, false)
  if (!known && !own && !wrong && !copied) return null
  // auto that turns out to be a stack gets the card of a stack.
  const behind = own && /^auto$/.test(h!.name) && !/::\w+$/.test(h!.type ?? '') ? STL.find(e => e.kind && e.name === /^(?:const )?(\w+)/.exec(h!.type ?? '')?.[1]) : undefined
  return {
    pos: known?.from ?? word?.from ?? pos, end: (copied && !known ? copied.to : null) ?? known?.to ?? word?.to ?? pos, above: true,
    create: () => {
      const dom = el('div', 'cm-tip')
      if (wrong) dom.append(el('p', 'tip-wrong', wrong.message))
      if (copied) dom.append(copyCard(view, copied))
      if (own && !behind) dom.append(own)
      if (behind) { const { doc: _, ...type } = h!; dom.append(facts(type, false)!) }
      if (behind) dom.append(about({ entry: behind }, sheet))
      if (known) dom.append(about(known, sheet))
      if (known || wrong || copied) void asked?.then(x => { const more = x && dom.isConnected && facts(x, !!known); if (more) { dom.querySelector('.tip-doc')?.before(more) ?? dom.append(more); view.requestMeasure() } })
      return { dom }
    },
  }
}, { hoverTime: 350, hideOnChange: true })

// ---- names as you type ----

const memberName = (m: Member) => /\.(\w+)\(/.exec(m[0].replace(/^\*/, ''))?.[1]
/** How long the list waits for clangd before it makes do with the sheet. */
const PATIENCE = 1500
/** What comes after a dot: everything clangd knows, in the sheet's words where it has them. */
async function members(cx: CompletionContext, code: string, typed: string, before: string): Promise<CompletionResult | null> {
  const from = cx.pos - typed.length, base = /(?<![\w.>:])([A-Za-z_]\w*)\s*(?:\.|->)\s*$/.exec(before)?.[1], kind = base && kindOf(varsIn(code, cx.pos), base), e = kind ? STL.find(x => x.kind === kind) : undefined
  const late = new Promise<null>(r => { setTimeout(r, PATIENCE, null) })
  const known = await Promise.race([late, api<{ names: Name[] | null }>('POST', 'clangd/names', { code, at: from }).then(r => r.names, () => null)])
  if (cx.aborted) return null
  const options: Completion[] = [], seen = new Set<string>(), fits = known && new Set(known.map(n => n.name))
  for (const m of e?.members ?? []) {
    const name = memberName(m)
    if (!name || seen.has(name) || (fits ? !fits.has(name) : Number(m[3] ?? 17) > Number(cppStd()))) continue
    seen.add(name)
    options.push({ label: name, detail: m[1], type: 'method', boost: 99 - seen.size, info: () => about({ entry: e!, member: m }, false), apply: (view, _, a, b) => insertStl(view, null, { code: m[0].replace(/^\*/, '').replace(/^\w+\./, '') }, { from: a, to: b }) })
  }
  for (const n of known ?? []) {
    if (seen.has(n.name) || (n.kind === 'class' && !/::\s*$/.test(before))) continue
    seen.add(n.name)
    options.push({
      label: n.name, detail: n.type, type: n.kind, boost: Math.max(-99, 60 - seen.size),
      ...(n.args || n.doc ? { info: () => { const box = el('div', 'tip-doc'); if (n.args) box.append(colored(`${n.name}(${n.args})`)); if (n.doc) box.append(notes(n.doc)); return box } } : {}),
      apply: (view, _, a, b) => { const call = n.args !== undefined && view.state.sliceDoc(b, b + 1) !== '('; snippet(`${n.put ?? ''}${n.name}${!call ? '' : n.args ? '(${})' : '()'}`)(view, null, n.from ?? a, b) },
    })
  }
  return options.length ? { from, options, validFor: /^\w*$/ } : null
}
function complete(cx: CompletionContext): CompletionResult | null | Promise<CompletionResult | null> {
  if (!editorPrefs().suggest && !cx.explicit) return null
  const word = cx.matchBefore(/(?:(?:std|ranges|views)::)*\w*/)!, typed = /\w*$/.exec(word.text)![0], line = cx.state.doc.lineAt(cx.pos), before = line.text.slice(0, word.from - line.from)
  if (/^\s*#|\/\//.test(before)) return null
  const code = cx.state.doc.toString()
  // 1. is a number, and ... isn't a call.
  if (/(?:[\w)\]"'>]\s*(?:\.|->)|(?<!\b(?:std|ranges|views))::)\s*$/.test(before + word.text.slice(0, word.text.length - typed.length)) && !/(?:(?<![\w.])\d[\w']*|\.)\.$/.test(before)) return members(cx, code, typed, before)
  // After a type or a comma in a declaration, a name of your own is on its way.
  if (!cx.explicit && (typed.length < 2 || /(?:[\w>\]]|[\w>] ?[&*]+)\s+$/.test(before) && !/\b(?:return|else|case|and|or|not|in|do)\s+$/.test(before))) return null
  if (/(?:\.|->|"|')$/.test(before)) return null
  const space = /(ranges|views)::\w*$/.exec(word.text)?.[1], own = Object.values(varsIn(code)).flat()
  if (own.includes(typed) || namesAt(code, 'cpp', word.from, cx.pos).some(n => n.name === typed)) return null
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
  ...(live && !readOnly ? [wrong, checks, copyWarnings] : []),
]
/** Tab takes the suggestion too, after your own Tab words had their turn. */
export const tabSuggestion = { key: 'Tab', run: acceptCompletion }
