import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as RKey, MouseEvent as RMouse } from 'react'
import katex from 'katex'
import { toTex } from '../../shared/plottex.ts'
import './mathfield.css'

// A text box whose text is drawn as math while you type. The text stays plain, such as sin(x)/x: a real input lies
// unseen on top and takes the keys, and the drawing below shows its cursor and selection where they belong in the math.

/** TeX made by Heapstr itself, never text from a page, so the two commands that mark its pieces are allowed. */
const draw = (tex: string, marked = false) =>
  katex.renderToString(`\\displaystyle ${tex}`, { throwOnError: false, errorColor: 'var(--bad)', strict: false, output: marked ? 'html' : 'htmlAndMathml', trust: c => c.command === '\\htmlData' || c.command === '\\htmlClass', maxExpand: 2000 })

export function Tex({ tex, className, at }: { tex: string; className?: string; at?: { left: number; top: number } }) {
  const html = useMemo(() => draw(tex), [tex])
  return <span className={className} style={at} dangerouslySetInnerHTML={{ __html: html }} />
}

type Piece = { a: number; b: number; leaf: boolean; x: number; y: number; w: number; h: number }
type Spot = { x: number; y: number; h: number }
/** Where the cursor stands at place `p` of the text. */
function spotOf(p: number, pieces: Piece[]): Spot | null {
  const left = (q: Piece) => ({ x: q.x, y: q.y, h: q.h }), right = (q: Piece) => ({ x: q.x + q.w, y: q.y, h: q.h })
  const empty = pieces.find(q => q.a === p && q.b === p)
  if (empty) return { x: empty.x + empty.w / 2, y: empty.y, h: empty.h }
  const ends = pieces.find(q => q.b === p)
  if (ends) return right(ends)
  const starts = pieces.find(q => q.a === p)
  if (starts) return left(starts)
  const inside = pieces.find(q => q.leaf && q.a < p && p < q.b)
  if (inside) return { ...left(inside), x: inside.x + inside.w * (p - inside.a) / (inside.b - inside.a) }
  // In the letters of sqrt( or sum(, which aren't drawn as letters.
  const around = pieces.filter(q => !q.leaf && q.a < p && p < q.b).sort((m, n) => n.a - m.a)[0]
  const before = pieces.filter(q => q.b <= p && q.a < q.b && (!around || q.a >= around.a)).sort((m, n) => n.b - m.b)[0]
  return before ? right(before) : around ? left(around) : pieces[0] ? left(pieces[0]) : null
}
const same = (m: Spot | null, n: Spot | null) => !!m && !!n && Math.abs(m.x - n.x) < 0.6 && Math.abs(m.y - n.y) < 0.6

export function MathField({ label, value, set, done, bad, max = 200 }: { label: string; value: string; set: (v: string) => void; done: () => void; bad?: boolean; max?: number }) {
  const input = useRef<HTMLInputElement>(null), art = useRef<HTMLSpanElement>(null), view = useRef<HTMLSpanElement>(null)
  const [focus, setFocus] = useState(false), [sel, setSel] = useState<[number, number]>([0, 0])
  const [marks, setMarks] = useState<{ caret: Spot | null; picked: Piece[] }>({ caret: null, picked: [] })
  const html = useMemo(() => draw(toTex(value, { at: true, edit: focus }), true), [value, focus])

  /** Every drawn piece, measured in the field's own pixels, whatever the board's zoom. */
  const pieces = (): Piece[] => {
    const box = art.current!, r = box.getBoundingClientRect(), k = r.width ? box.offsetWidth / r.width : 1
    return [...box.querySelectorAll<HTMLElement>('[data-a]')].map(e => {
      const q = e.getBoundingClientRect()
      return { a: Number(e.dataset.a), b: Number(e.dataset.b), leaf: !!e.dataset.leaf, x: (q.left - r.left) * k, y: (q.top - r.top) * k, w: q.width * k, h: q.height * k }
    })
  }
  useLayoutEffect(() => {
    if (!focus) return
    const all = pieces(), caret = spotOf(sel[1], all), chosen = all.filter(q => q.a >= sel[0] && q.b <= sel[1] && q.b > q.a)
    setMarks({ caret, picked: sel[0] === sel[1] ? [] : chosen.filter(q => !chosen.some(r => r !== q && r.a <= q.a && r.b >= q.b)) })
    const v = view.current!
    if (caret && caret.x < v.scrollLeft + 4) v.scrollLeft = caret.x - 20
    else if (caret && caret.x > v.scrollLeft + v.clientWidth - 4) v.scrollLeft = caret.x - v.clientWidth + 20
  }, [html, focus, sel[0], sel[1]])

  const read = () => { const e = input.current; if (e) setSel([e.selectionStart ?? 0, e.selectionEnd ?? 0]) }
  const choose = (a: number, b = a) => { input.current!.setSelectionRange(Math.min(a, b), Math.max(a, b), b < a ? 'backward' : 'forward'); read() }
  /** The browser's own typing, so Ctrl+Z takes it back. */
  const type = (text: string) => document.execCommand(text ? 'insertText' : 'delete', false, text || undefined)
  const nearest = (x: number, y: number, all: Piece[], ok: (s: Spot) => boolean = () => true) => {
    let best = -1, far = Infinity
    for (let p = 0; p <= value.length; p++) {
      const s = spotOf(p, all)
      if (!s || !ok(s)) continue
      const d = Math.abs(s.x - x) + 2 * Math.max(0, s.y - y, y - s.y - s.h)
      if (d < far - 0.6) { far = d; best = p }
    }
    return best
  }
  const placeAt = (e: { clientX: number; clientY: number }) => {
    const box = art.current!, r = box.getBoundingClientRect(), k = r.width ? box.offsetWidth / r.width : 1
    return Math.max(0, nearest((e.clientX - r.left) * k, (e.clientY - r.top) * k, pieces()))
  }
  const press = (e: RMouse<HTMLInputElement>) => {
    e.preventDefault()
    if (e.button) return
    const p = placeAt(e), from = e.shiftKey && focus ? input.current!.selectionStart ?? p : p
    input.current!.focus()
    if (e.detail > 1) return choose(0, value.length)
    choose(from, p)
    const move = (m: MouseEvent) => choose(from, placeAt(m)), up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up) }
    addEventListener('mousemove', move); addEventListener('mouseup', up)
  }
  const keys = (e: RKey<HTMLInputElement>) => {
    e.stopPropagation()
    const t = e.currentTarget, a = t.selectionStart ?? 0, b = t.selectionEnd ?? 0, plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
    if (e.key === 'Enter' || e.key === 'Escape') return t.blur()
    if (e.key === '(' && (a < b || !/[\w.π(|]/.test(value[b] ?? '')) && value.length + 2 <= max) { e.preventDefault(); const mid = value.slice(a, b); type(`(${mid})`); return choose(a + 1, a + 1 + mid.length) }
    if (e.key === ')' && a === b && value[a] === ')' && value.split('(').length <= value.split(')').length) { e.preventDefault(); return choose(a + 1) }
    if (e.key === 'Backspace' && plain && a === b && value.slice(a - 1, a + 1) === '()') { e.preventDefault(); choose(a - 1, a + 1); type(''); return }
    if (!plain || !e.key.startsWith('Arrow')) return
    const all = pieces(), now = spotOf(b, all)
    if (!now) return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const dir = e.key === 'ArrowUp' ? -1 : 1, mid = (s: Spot) => s.y + s.h / 2, p = nearest(now.x, mid(now) + dir * now.h, all, s => (mid(s) - mid(now)) * dir > now.h * 0.4)
      if (p >= 0) { e.preventDefault(); choose(p) }
    } else if (a === b) {
      // Past what isn't drawn, such as the comma in sum(k, 1, …), in one step.
      const dir = e.key === 'ArrowLeft' ? -1 : 1
      let p = b + dir
      while (p > 0 && p < value.length && same(spotOf(p, all), now)) p += dir
      while (dir < 0 && p > 0 && same(spotOf(p - 1, all), spotOf(p, all))) p--
      if (p >= 0 && p <= value.length) { e.preventDefault(); choose(p) }
    }
  }
  return (
    <span className={`mathfield${focus ? ' on' : ''}`} data-bad={bad && !focus ? '' : undefined}>
      <span className="mathfield-view" ref={view}>
        <span className="mathfield-art" aria-hidden="true">
          {focus && marks.picked.map((q, i) => <i key={i} className="mathfield-pick" style={{ left: q.x, top: q.y, width: q.w, height: q.h }} />)}
          <span ref={art} dangerouslySetInnerHTML={{ __html: html }} />
          {focus && sel[0] === sel[1] && <i key={`${sel[1]} ${value}`} className="mathfield-caret" style={marks.caret ? { left: marks.caret.x, top: marks.caret.y, height: marks.caret.h } : undefined} />}
        </span>
      </span>
      <input ref={input} aria-label={label} aria-invalid={bad || undefined} title={focus ? undefined : value} spellCheck={false} autoComplete="off" maxLength={max} value={value}
        onChange={e => { set(e.target.value); read() }} onSelect={read} onFocus={() => { setFocus(true); read() }} onBlur={() => { setFocus(false); done() }} onMouseDown={press} onKeyDown={keys} />
    </span>
  )
}
