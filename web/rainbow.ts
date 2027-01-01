import { indentUnit, syntaxTree } from '@codemirror/language'
import { RangeSetBuilder } from '@codemirror/state'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'
import type { DecorationSet, ViewUpdate } from '@codemirror/view'
import { blockAt, columns, filled, pairUp, unitOf } from '../shared/rainbow.ts'
import type { Bracket } from '../shared/rainbow.ts'
import './rainbow.css'

// Brackets in the colour of their pair, and the levels of indentation as lines, coloured bands, or both.
// The six colours are the theme's own: --pair-1 to --pair-6.

const COLORS = 6
const colorOf = (level: number) => level % COLORS + 1
const PAIR = Array.from({ length: COLORS }, (_, i) => Decoration.mark({ class: `pair-${i + 1}` })), BAD = Decoration.mark({ class: 'pair-bad' })
const QUIET = /string|comment|char|textblock/i

function bracketsOf(s: EditorState): Bracket[] {
  const skip: [number, number][] = [], apart: [number, number][] = [], angles = new Set<number>()
  syntaxTree(s).iterate({ enter: n => {
    if (n.name === '<' || n.name === '>') angles.add(n.from)
    else if (n.name === 'PreprocDirective') apart.push([n.from, n.to])
    else if (QUIET.test(n.name)) { skip.push([n.from, n.to]); return false }
  } })
  return pairUp(s.doc.toString(), skip, angles, apart)
}
const brackets = ViewPlugin.fromClass(class {
  all: Bracket[]
  decorations: DecorationSet
  constructor(v: EditorView) { this.all = bracketsOf(v.state); this.decorations = this.shown(v) }
  update(u: ViewUpdate) {
    const anew = u.docChanged || syntaxTree(u.startState) !== syntaxTree(u.state)
    if (anew) this.all = bracketsOf(u.state)
    if (anew || u.viewportChanged) this.decorations = this.shown(u.view)
  }
  shown(v: EditorView) {
    const b = new RangeSetBuilder<Decoration>()
    for (const { from, to } of v.visibleRanges) for (const k of this.all) if (k.at >= from && k.at < to) b.add(k.at, k.at + 1, k.bad ? BAD : PAIR[colorOf(k.level) - 1]!)
    return b.finish()
  }
}, { decorations: p => p.decorations })

const levels = ViewPlugin.fromClass(class {
  cols: number[] = []
  unit = 4
  decorations: DecorationSet
  constructor(v: EditorView) { this.read(v.state); this.decorations = this.shown(v) }
  update(u: ViewUpdate) {
    const anew = u.docChanged || u.startState.tabSize !== u.state.tabSize
    if (anew) this.read(u.state)
    if (anew || u.viewportChanged || u.selectionSet) this.decorations = this.shown(u.view)
  }
  read(s: EditorState) {
    const raw: number[] = []
    for (const line of s.doc.iterLines()) raw.push(columns(line, s.tabSize))
    this.unit = unitOf(raw, s.facet(indentUnit).length); this.cols = filled(raw, this.unit)
  }
  shown(v: EditorView) {
    const b = new RangeSetBuilder<Decoration>(), doc = v.state.doc, here = blockAt(this.cols, this.unit, doc.lineAt(v.state.selection.main.head).number - 1)
    for (const { from, to } of v.visibleRanges) for (let at = from; at <= to;) {
      const l = doc.lineAt(at), i = l.number - 1, n = this.cols[i] ?? 0
      if (n) b.add(l.from, l.from, Decoration.line({ class: 'deep', attributes: { style: `--n:${n};--w:${this.unit}${here && i >= here.from && i <= here.to ? `;--on:${here.level};--lit:var(--pair-${colorOf(here.level)})` : ''}` } }))
      at = l.to + 1
    }
    return b.finish()
  }
}, { decorations: p => p.decorations })

export const rainbow = (p: { brackets: boolean; guides: boolean; bands: boolean }): Extension => [
  p.brackets ? brackets : [],
  p.guides || p.bands ? [levels, EditorView.editorAttributes.of({ class: `${p.guides ? 'guides' : ''} ${p.bands ? 'bands' : ''}` })] : [],
]
