import { indentUnit, syntaxTree } from '@codemirror/language'
import { searchPanelOpen } from '@codemirror/search'
import type { Extension } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'
import type { ViewUpdate } from '@codemirror/view'
import { highlightTree, tagHighlighter } from '@lezer/highlight'
import { mapAt, runs } from '../shared/minimap.ts'
import { COLORS } from './codeColors.ts'
import { wrongPlaces } from './cppHelp.ts'
import { matches } from './find.ts'
import { onTheme } from './theme.ts'

// The whole file in small beside the code. It shows where you are, what the search found and what won't compile, and a
// click or a drag takes you there.

const WIDE = 92, PAD = 7, ROW = 3, NARROW = 460
const painter = tagHighlighter(COLORS.map(c => ({ tag: c.tag, class: c.color })))

class Minimap {
  view: EditorView
  dom = document.createElement('div')
  canvas = document.createElement('canvas')
  seen = document.createElement('div')
  probe = document.createElement('i')
  inks = new Map<string, string>()
  marks: { line: number; ink: string }[] = []
  frame = 0
  stale = true
  drawnAt = -1
  off: () => void
  resized: ResizeObserver
  scrolled = () => this.later(false)
  constructor(view: EditorView) {
    this.view = view
    this.dom.className = 'minimap'; this.seen.className = 'minimap-seen'
    this.dom.setAttribute('aria-hidden', 'true')
    this.dom.append(this.canvas, this.seen, this.probe)
    view.scrollDOM.append(this.dom)
    view.scrollDOM.addEventListener('scroll', this.scrolled, { passive: true })
    this.dom.addEventListener('pointerdown', e => this.grab(e))
    this.off = onTheme(() => { this.inks.clear(); this.later(true) })
    this.resized = new ResizeObserver(() => this.later(true)); this.resized.observe(view.scrollDOM)
    this.mark()
    this.later(true)
  }
  update(u: ViewUpdate) {
    const asked = u.transactions.some(t => t.effects.length)
    if (u.docChanged || u.selectionSet || asked) this.mark()
    if (u.docChanged || u.selectionSet || asked || syntaxTree(u.startState) !== syntaxTree(u.state)) this.later(true)
    else if (u.geometryChanged) this.later(false)
  }
  destroy() {
    cancelAnimationFrame(this.frame); this.off(); this.resized.disconnect()
    this.view.scrollDOM.removeEventListener('scroll', this.scrolled); this.dom.remove()
  }
  later(stale: boolean) {
    this.stale ||= stale
    this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.draw() })
  }
  /** Lines worth seeing from afar. The ones that matter most are drawn last. */
  mark() {
    const { state } = this.view, line = (at: number) => state.doc.lineAt(at).number - 1
    this.marks = [
      { line: line(state.selection.main.head), ink: '--accent' },
      ...(searchPanelOpen(state) ? matches(state).all.map(m => ({ line: line(m.from), ink: '--amber' })) : []),
      ...wrongPlaces(state).map(at => ({ line: line(at), ink: '--bad' })),
    ]
  }
  /** A canvas can't read the page's colour names, so an element does it once for each. */
  ink(name: string) {
    let c = this.inks.get(name)
    if (!c) { this.probe.style.color = `var(${name})`; c = getComputedStyle(this.probe).color; this.inks.set(name, c) }
    return c
  }
  place() {
    const { scrollDOM: s, state } = this.view, at = (y: number) => {
      const b = this.view.lineBlockAtHeight(Math.max(0, y - this.view.documentPadding.top))
      return state.doc.lineAt(b.from).number - 1 + Math.min(1, Math.max(0, (y - this.view.documentPadding.top - b.top) / b.height))
    }
    const first = at(s.scrollTop), range = s.scrollHeight - s.clientHeight
    return mapAt({ lines: state.doc.lines, row: ROW, room: s.clientHeight, first, shown: at(s.scrollTop + s.clientHeight) - first, progress: range > 0 ? s.scrollTop / range : 0 })
  }
  draw() {
    const { scrollDOM: s, state } = this.view, room = s.clientHeight, hidden = this.view.dom.clientWidth < NARROW
    this.dom.style.display = hidden ? 'none' : ''
    if (hidden || !room) return
    const m = this.place()
    this.dom.style.height = `${room}px`
    this.seen.style.top = `${m.top}px`; this.seen.style.height = `${m.height}px`
    if (!this.stale && this.drawnAt === m.offset) return
    this.stale = false; this.drawnAt = m.offset
    const dpr = devicePixelRatio || 1, g = this.canvas.getContext('2d')!, w = Math.round(WIDE * dpr), h = Math.round(room * dpr)
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.canvas.style.height = `${room}px` }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, WIDE, room)
    const { doc } = state, a = Math.floor(m.offset / ROW), b = Math.min(doc.lines, a + Math.ceil(room / ROW) + 1), tab = state.facet(indentUnit).length
    const from = doc.line(a + 1).from, to = doc.line(b).to, spans: { from: number; to: number; ink: string }[] = []
    highlightTree(syntaxTree(state), painter, (from, to, cls) => spans.push({ from, to, ink: cls.split(' ').at(-1)! }), from, to)
    let k = 0
    for (let n = a; n < b; n++) {
      const line = doc.line(n + 1), y = n * ROW - m.offset
      for (const r of runs(line.text, tab, WIDE)) {
        // A run of letters can have several colours, as in "f(x)".
        for (let i = 0; i < r.len;) {
          const at = line.from + r.from + i
          while (k < spans.length && spans[k]!.to <= at) k++
          const p = spans[k], inside = p && p.from <= at, end = Math.min(r.len, (p ? (inside ? p.to : p.from) : Infinity) - line.from - r.from)
          g.fillStyle = this.ink(inside ? p.ink : '--code-name'); g.globalAlpha = .75
          g.fillRect(PAD + r.at + i, y, end - i, 2)
          i = end
        }
      }
    }
    for (const x of this.marks) { const y = x.line * ROW - m.offset; if (y < -ROW || y > room) continue; g.fillStyle = this.ink(x.ink); g.globalAlpha = .28; g.fillRect(0, y - .5, WIDE, ROW); g.globalAlpha = 1; g.fillRect(0, y - .5, 3, ROW) }
    g.globalAlpha = 1
  }
  grab(e: PointerEvent) {
    if (e.button !== 0) return
    // The code keeps the cursor.
    e.preventDefault(); e.stopPropagation()
    const s = this.view.scrollDOM, y = e.clientY - this.dom.getBoundingClientRect().top, m = this.place(), range = s.scrollHeight - s.clientHeight
    if (y < m.top || y > m.top + m.height) {
      const line = Math.min(this.view.state.doc.lines, Math.max(1, Math.floor((y + m.offset) / ROW) + 1)), b = this.view.lineBlockAt(this.view.state.doc.line(line).from)
      s.scrollTop = b.top + b.height / 2 - s.clientHeight / 2
    }
    const start = s.scrollTop, travel = Math.min(s.clientHeight, this.view.state.doc.lines * ROW) - m.height
    this.dom.setPointerCapture(e.pointerId); this.dom.classList.add('held')
    const move = (x: PointerEvent) => { if (travel > 0) s.scrollTop = start + (x.clientY - e.clientY) * range / travel }
    const done = () => { this.dom.removeEventListener('pointermove', move); this.dom.classList.remove('held') }
    this.dom.addEventListener('pointermove', move)
    this.dom.addEventListener('lostpointercapture', done, { once: true })
  }
}
const map = ViewPlugin.fromClass(Minimap, { provide: p => EditorView.scrollMargins.of(v => (v.plugin(p)?.dom.offsetWidth ? { right: WIDE } : null)) })
export const minimap = (on: boolean): Extension => (on ? map : [])
