import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointer } from 'react'
import { getStroke } from 'perfect-freehand'
import type { Case, Shape } from '../../shared/shape.ts'
import { parseHex, toHex } from '../color.ts'
import type { Rgb } from '../color.ts'
import type { Toolchain } from '../../shared/types.ts'
import { CodeBlock, pickTool } from './CodeBlock.tsx'
import { bounds, box, caseToObjs, dropErased, emptyBoard, isErased, objsToCase, place, rub, syncSizes, textToObjs, uid } from './model.ts'
import type { BoardData, Obj, StrokeObj, View } from './model.ts'
import { ArrayView, drag, GraphView, GridView, ObjectBar, TextView, VarsView } from './objects.tsx'
import type { Tool } from './objects.tsx'
import { Dock, Glass, Orb } from '../Dock.tsx'
import { Icon } from '../icons.tsx'
import type { IconName } from '../icons.tsx'
import { canPickPixel, ColorPicker, pickPixel } from '../ColorPicker.tsx'
import { penColor, PENS, recentColors, usedColor } from '../theme.ts'

export type BoardHandle = { show: (c: Case, shape: Shape) => void; read: () => Case }

type Item = { label: string; icon: IconName; run: () => void }
const ItemLabel = ({ i }: { i: Item }) => <><Icon name={i.icon} size={17} />{i.label}</>

function ContextMenu({ at, items, close }: { at: { x: number; y: number }; items: Item[]; close: (back?: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  useLayoutEffect(() => {
    // Open towards the inside when there's no room below or to the right.
    const el = ref.current!, p = el.offsetParent as HTMLElement
    setPos({ x: at.x + el.offsetWidth > p.clientWidth ? Math.max(0, at.x - el.offsetWidth) : at.x, y: Math.max(0, Math.min(at.y, p.clientHeight - el.offsetHeight - 8)) })
    el.querySelector('button')?.focus()
  }, [at])
  return (
    <div ref={ref} className="menu context" role="menu" aria-label="Insert" style={{ left: pos.x, top: pos.y }} onPointerDown={e => e.stopPropagation()} onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
      onKeyDown={e => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (e.key === 'Escape') { e.stopPropagation(); close(true) }
        if (!step) return
        e.preventDefault()
        const all = [...ref.current!.querySelectorAll('button')]
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
      }}>
      {items.map(i => <button key={i.label} role="menuitem" onClick={() => { close(true); i.run() }}><ItemLabel i={i} /></button>)}
    </div>
  )
}

const TOOLS: [Tool, string, string][] = [['select', 'Select', 'V'], ['pen', 'Pen', 'P'], ['text', 'Text', 'T'], ['rub', 'Eraser', 'E'], ['pan', 'Pan', 'H']]

export const strokePath = (points: number[][], last = true) => {
  const p = getStroke(points, { size: 4.5, thinning: 0.4, smoothing: 0.6, streamline: 0.45, simulatePressure: true, last })
  if (!p.length) return ''
  return p.reduce((d, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return `${d}${x!.toFixed(1)} ${y!.toFixed(1)} ${((x! + a!) / 2).toFixed(1)} ${((y! + b!) / 2).toFixed(1)} ` }, `M${p[0]![0]} ${p[0]![1]}Q`) + 'Z'
}

const Paint = ({ c, label, on, pick }: { c: string; label: string; on: boolean; pick: () => void }) => (
  <button type="button" className={`orb paint${on ? ' on' : ''}`} style={{ '--c': penColor(c) } as React.CSSProperties} aria-label={label} aria-pressed={on} onClick={pick}><span className="orb-face" /></button>
)
/** What a preset looks like right now, so the picker opens on the colour you see. */
function getComputedHex(preset: string): string {
  const el = document.createElement('i')
  el.style.color = penColor(preset)
  document.body.append(el)
  const n = getComputedStyle(el).color.match(/\d+/g)
  el.remove()
  return n ? toHex(n.slice(0, 3).map(Number) as Rgb) : preset
}

const Ink = memo(function Ink({ s, selected, onDown }: { s: StrokeObj; selected: boolean; onDown: (e: RPointer, s: StrokeObj) => void }) {
  const d = useMemo(() => strokePath(s.points), [s.points])
  const b = box(s), pad = 8
  const area = { x: b.x - s.x - pad, y: b.y - s.y - pad, width: b.w + pad * 2, height: b.h + pad * 2 }
  return (
    <g transform={`translate(${s.x} ${s.y})`}>
      {s.cuts && (
        <mask id={`cut-${s.id}`} maskUnits="userSpaceOnUse" {...area}>
          <rect {...area} fill="#fff" />
          {s.cuts.map((c, i) => <path key={i} d={`M${c.p[0]!.join(' ')}L${(c.p.length > 1 ? c.p.slice(1) : c.p).map(q => q.join(' ')).join(' ')}`} fill="none" stroke="#000" strokeWidth={c.r * 2} strokeLinecap="round" strokeLinejoin="round" />)}
        </mask>
      )}
      <path d={d} fill={penColor(s.color)} mask={s.cuts && `url(#cut-${s.id})`} className={selected ? 'sel' : ''} onPointerDown={e => onDown(e, s)} />
    </g>
  )
})

const INSERT: [string, IconName, (at: { x: number; y: number }) => Obj][] = [
  ['Array', 'array', at => ({ id: uid(), ...at, type: 'array', name: 'a', str: false, cells: ['3', '1', '4', '1', '5'], pointers: [], marks: [] })],
  ['Graph', 'graph', at => caseToObjs({ edges: { k: 'graph', n: 5, directed: false, edges: [[1, 2], [2, 3], [3, 4], [4, 1], [3, 5]] } }, at, false)[0]!],
  ['Tree', 'tree', at => caseToObjs({ edges: { k: 'graph', n: 7, directed: false, edges: [[1, 2], [1, 3], [2, 4], [2, 5], [3, 6], [3, 7]] } }, at, false)[0]!],
  ['Grid', 'grid', at => ({ id: uid(), ...at, type: 'grid', name: 'g', nums: false, rows: Array.from({ length: 4 }, () => Array(6).fill('.')), palette: '.#', marks: [] })],
  ['DP table', 'table', at => ({ id: uid(), ...at, type: 'grid', name: 'dp', nums: true, rows: Array.from({ length: 4 }, () => Array(6).fill('0')), palette: '', marks: [] })],
]

/** Things that take typing and clicks for themselves. */
const WIDGET = 'input, textarea, select, .cm-editor'

export const Board = forwardRef<BoardHandle, { tools: Toolchain[] | null; initial: BoardData | null; onSave: (b: BoardData) => void; onMakeTest: () => void; canMakeTest: boolean; /** start zoomed to fit, when the board's size has changed */ fitFirst?: boolean; /** how far Fit may zoom in */ fitMax?: number }>(
  function Board({ tools, initial, onSave, onMakeTest, canMakeTest, fitFirst, fitMax = 1.1 }, handle) {
    const [data, setData] = useState<BoardData>(() => (initial && Array.isArray(initial.objs) ? initial : emptyBoard()))
    const [tool, setTool] = useState<Tool>('select')
    const [color, setColorRaw] = useState(() => parseHex(localStorage.getItem('pen') ?? '') ?? PENS[0]!)
    const setColor = (c: string) => { setColorRaw(c); localStorage.setItem('pen', c) }
    const [recent, setRecent] = useState(recentColors)
    const [picking, setPicking] = useState(false)
    const custom = !PENS.includes(color)
    const [sel, setSel] = useState<string | null>(null)
    const [live, setLive] = useState<StrokeObj | null>(null)
    const [inserting, setInserting] = useState(false)
    /** something being dragged out of the dock */
    const [ghost, setGhost] = useState<{ icon: IconName; x: number; y: number } | null>(null)
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
    const [size, setSizeRaw] = useState(() => { const v = Number(localStorage.getItem('eraser')); return v >= 6 && v <= 160 ? v : 28 })
    const setSize = (v: number) => { const s = Math.max(6, Math.min(160, v)); setSizeRaw(s); localStorage.setItem('eraser', String(s)) }
    const erasing = tool === 'rub' || tool === 'erase'
    const ring = useRef<HTMLDivElement>(null)
    const root = useRef<HTMLDivElement>(null)
    const cur = useRef(data)
    const past = useRef<Obj[][]>([]), future = useRef<Obj[][]>([])
    const gesture = useRef<Obj[] | null>(null)
    const space = useRef(false)

    const put = useCallback((next: BoardData) => { cur.current = next; setData(next); onSave(next) }, [onSave])
    /** A transient change belongs to a gesture that becomes one undo step on commit. */
    const setObjs = useCallback((objs: Obj[], transient = false) => {
      if (transient) gesture.current ??= cur.current.objs
      else { past.current = [...past.current.slice(-99), gesture.current ?? cur.current.objs]; gesture.current = null; future.current = [] }
      put({ ...cur.current, objs: syncSizes(objs) })
    }, [put])
    const commit = useCallback(() => setObjs(cur.current.objs), [setObjs])
    const change = (o: Obj, transient?: boolean) => setObjs(cur.current.objs.map(q => (q.id === o.id ? o : q)), transient)
    const remove = (id: string) => {
      // Typing still in progress becomes its own undo step, so undoing a delete brings it all back.
      if (gesture.current) commit()
      setObjs(cur.current.objs.filter(q => q.id !== id))
      setSel(s => (s === id ? null : s))
    }
    const add = (...o: Obj[]) => { setObjs([...cur.current.objs, ...o]); setSel(o.length === 1 ? o[0]!.id : null) }
    const undo = useCallback((back: boolean) => {
      const from = back ? past : future, to = back ? future : past
      const prev = from.current.pop()
      if (!prev) return
      to.current.push(cur.current.objs)
      setSel(null)
      put({ ...cur.current, objs: prev })
    }, [put])
    const setView = useCallback((v: View) => put({ ...cur.current, view: v }), [put])
    const toWorld = (cx: number, cy: number) => {
      const r = root.current!.getBoundingClientRect(), v = cur.current.view
      return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }
    }
    const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
      const r = root.current!.getBoundingClientRect(), v = cur.current.view
      const x = (cx ?? r.left + r.width / 2) - r.left, y = (cy ?? r.top + r.height / 2) - r.top
      const z = Math.min(3, Math.max(0.2, v.z * factor))
      setView({ z, x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z })
    }, [setView])
    const fit = useCallback((objs: Obj[]) => {
      // Rendered notes are sized by the browser, so ask it rather than estimating.
      const size = (o: Obj) => {
        const el = o.type === 'text' ? root.current!.querySelector<HTMLElement>(`[data-id="${o.id}"]`) : null
        return el ? { x: o.x, y: o.y, w: el.offsetWidth, h: el.offsetHeight } : box(o)
      }
      const b = bounds(objs, size), r = root.current!.getBoundingClientRect()
      if (!b) return setView(emptyBoard().view)
      // Leave room for the toolbars, except on a phone, where there is none to spare.
      const small = r.width < 600, side = small ? 34 : 80, top = small ? 24 : 62
      const z = Math.min(fitMax, Math.max(0.25, Math.min((r.width - (small ? 50 : 150)) / Math.max(1, b.w), (r.height - (small ? 90 : 200)) / Math.max(1, b.h))))
      setView({ z, x: Math.max(side, (r.width - b.w * z) / 2) - b.x * z, y: Math.max(top, top + (r.height - (small ? 48 : 160) - b.h * z) / 2) - b.y * z })
    }, [setView, fitMax])
    const center = () => { const r = root.current!.getBoundingClientRect(); const p = toWorld(r.left + r.width / 2, r.top + r.height / 2); return { x: Math.round(p.x - 120), y: Math.round(p.y - 50) } }

    useEffect(() => { if (fitFirst && cur.current.objs.length) fit(cur.current.objs) }, [])

    useImperativeHandle(handle, () => ({
      show(c, shape) {
        const old = cur.current.objs.filter(o => o.live), keep = cur.current.objs.filter(o => !o.live)
        const was = bounds(old), rest = bounds(keep)
        const at = was ? { x: was.x, y: was.y } : rest ? { x: rest.x, y: rest.y + rest.h + 70 } : { x: 0, y: 0 }
        const made = caseToObjs(c, at, true, shape)
        setSel(null)
        setObjs([...keep, ...made])
        fit(made)
      },
      read: () => objsToCase(cur.current.objs),
    }), [fit, setObjs])

    useEffect(() => {
      const el = root.current!
      const wheel = (e: WheelEvent) => {
        // A code block you are working in scrolls its own text.
        if (!e.ctrlKey && !e.metaKey && (e.target as HTMLElement).closest('.code-block')?.contains(document.activeElement)) return
        e.preventDefault()
        const v = cur.current.view
        if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY)
        else setView({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) })
      }
      el.addEventListener('wheel', wheel, { passive: false })
      return () => el.removeEventListener('wheel', wheel)
    }, [setView, zoomAt])

    useEffect(() => {
      const up = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false }
      window.addEventListener('keyup', up)
      return () => window.removeEventListener('keyup', up)
    }, [])

    const onKey = (e: React.KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest(WIDGET)) return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); undo(k === 'z' && !e.shiftKey); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space' && t.tagName !== 'BUTTON') { e.preventDefault(); space.current = true }
      if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); remove(sel) }
      if (k === 'i' && tool === 'pen' && canPickPixel) return void pickPixel().then(h => h && setColor(h))
      if (k === 'escape') { setMenu(null); setPicking(false); setSel(null); setTool('select'); setInserting(false) }
      if (k === 'f') fit(cur.current.objs)
      if (k === 'c') { e.preventDefault(); addCode() }
      if (erasing && (k === '[' || k === ']')) setSize(size + (k === ']' ? 6 : -6))
      // E again swaps between rubbing out parts and deleting whole things.
      if (k === 'e' && erasing) return setTool(tool === 'rub' ? 'erase' : 'rub')
      const hit = TOOLS.find(q => q[2].toLowerCase() === k)
      if (hit) setTool(hit[0])
    }

    /** Adds something new in a free spot, zooming out if that spot is out of view. */
    const insert = (o: Obj) => {
      const put = place(o, cur.current.objs)
      add(put)
      setTool('select')
      const b = box(put), v = cur.current.view, r = root.current!
      if ((b.x + b.w) * v.z + v.x > r.clientWidth || b.x * v.z + v.x < 0) fit(cur.current.objs)
    }
    const addCode = (spot?: { x: number; y: number }) => {
      const t = pickTool(tools, localStorage.getItem('toolchain'))
      const w = 560, h = 440, r = root.current!.getBoundingClientRect()
      const p = toWorld(r.left + r.width / 2, r.top + r.height / 2)
      const at = spot ?? { x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2) }
      const o: Obj = { id: uid(), ...at, type: 'code', toolchain: t?.id ?? '', lang: t?.lang ?? 'cpp', codes: {}, input: '', w, h }
      if (spot) { add(o); setTool('select') } else insert(o)
      setTimeout(() => root.current?.querySelector<HTMLElement>(`[data-id="${o.id}"] .cm-content`)?.focus({ preventScroll: true }))
    }

    const onPaste = (e: React.ClipboardEvent) => {
      if ((e.target as HTMLElement).closest(WIDGET)) return
      const text = e.clipboardData.getData('text/plain')
      if (!text.trim()) return
      e.preventDefault()
      try { add(...textToObjs(text, center())) } catch { add({ id: uid(), ...center(), type: 'text', text: text.slice(0, 500) }) }
      setTool('select')
    }

    const pan = (e: RPointer) => {
      const v = cur.current.view
      drag(e, 1, (dx, dy) => setView({ ...cur.current.view, x: v.x + dx, y: v.y + dy }), moved => { if (!moved) setSel(null) })
    }
    const eraseAt = (cx: number, cy: number) => {
      const p = toWorld(cx, cy)
      const left = cur.current.objs.filter(o => o.type !== 'stroke' || !o.points.some(q => Math.hypot(q[0]! + o.x - p.x, q[1]! + o.y - p.y) < 10 / cur.current.view.z + 4 && !isErased(o, q[0]! + o.x, q[1]! + o.y)))
      if (left.length !== cur.current.objs.length) setObjs(left, true)
    }

    const onDown = (e: RPointer<HTMLDivElement>) => {
      const onWidget = (e.target as HTMLElement).closest(WIDGET)
      if (!onWidget) root.current!.focus({ preventScroll: true })
      setInserting(false)
      setMenu(null)
      if (e.button === 1 || tool === 'pan' || space.current) { e.preventDefault(); return pan(e) }
      if (e.button !== 0) return
      if (tool === 'pen') {
        setPicking(false)
        const start = toWorld(e.clientX, e.clientY)
        let s: StrokeObj = { id: uid(), type: 'stroke', x: 0, y: 0, color, points: [[start.x, start.y, e.pressure]] }
        setLive(s)
        const move = (ev: PointerEvent) => {
          const evs = ev.getCoalescedEvents?.() ?? []
          s = { ...s, points: [...s.points, ...(evs.length ? evs : [ev]).map(q => { const p = toWorld(q.clientX, q.clientY); return [p.x, p.y, q.pressure] })] }
          setLive(s)
        }
        const up = () => {
          for (const n of ['pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(n, n === 'pointermove' ? move : up)
          setLive(null)
          setRecent(usedColor(color))
          setObjs([...cur.current.objs, { ...s, points: s.points.map(p => p.map(v => Math.round(v * 100) / 100)) }])
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        return
      }
      if (tool === 'rub') {
        const base = cur.current.objs
        const r = size / 2 / cur.current.view.z
        const start = toWorld(e.clientX, e.clientY)
        const path = [[start.x, start.y]]
        const apply = () => { const next = rub(base, path, r); if (next.some((o, i) => o !== base[i])) setObjs(next, true) }
        const move = (ev: PointerEvent) => {
          const evs = ev.getCoalescedEvents?.() ?? []
          for (const q of evs.length ? evs : [ev]) {
            const p = toWorld(q.clientX, q.clientY), z = path.at(-1)!
            if (Math.hypot(p.x - z[0]!, p.y - z[1]!) > 1) path.push([p.x, p.y])
          }
          apply()
        }
        const up = () => {
          for (const n of ['pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(n, n === 'pointermove' ? move : up)
          if (gesture.current) setObjs(dropErased(cur.current.objs))
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        return apply()
      }
      if (tool === 'text') {
        e.preventDefault()
        add({ id: uid(), ...toWorld(e.clientX, e.clientY), type: 'text', text: '' })
        return setTool('select')
      }
      if (tool === 'erase') {
        eraseAt(e.clientX, e.clientY)
        return drag(e, 1, (_x, _y, ev) => eraseAt(ev.clientX, ev.clientY), () => { if (gesture.current) commit() })
      }
      pan(e)
    }

    const onObject = (e: RPointer, o: Obj) => {
      if (e.button !== 0 || space.current || tool === 'pan' || tool === 'pen') return
      if (tool === 'erase') { e.stopPropagation(); return remove(o.id) }
      if (tool !== 'select') return
      e.stopPropagation()
      if (!(e.target as HTMLElement).closest(WIDGET)) root.current!.focus({ preventScroll: true })
      setSel(o.id)
      setInserting(false)
      drag(e, cur.current.view.z, (dx, dy) => { const now = cur.current.objs.find(q => q.id === o.id); if (now) change({ ...now, x: o.x + dx, y: o.y + dy }, true) }, moved => {
        if (!moved) return
        commit()
        // Swallow the click that follows a drag so it doesn't also toggle a cell.
        const eat = (ev: MouseEvent) => ev.stopPropagation()
        window.addEventListener('click', eat, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', eat, { capture: true }))
      })
    }

    // Stable, so drawing or erasing one stroke doesn't redraw the others.
    const onInk = useRef<(e: RPointer, s: StrokeObj) => void>(() => {})
    onInk.current = (e, s) => {
      if (tool !== 'select') return
      const p = toWorld(e.clientX, e.clientY)
      if (!isErased(s, p.x, p.y)) onObject(e, s)
    }
    const inkDown = useCallback((e: RPointer, s: StrokeObj) => onInk.current(e, s), [])

    /** Everything that can be put on the board; used by the + button and the right-click menu. */
    const items = (at?: { x: number; y: number }, middle = false): Item[] => {
      const put = (o: Obj) => {
        if (!at) return insert(o)
        const b = box(o), m = middle ? 0.5 : 0
        add({ ...o, x: Math.round(o.x + at.x - b.x - b.w * m), y: Math.round(o.y + at.y - b.y - b.h * m) })
        setTool('select')
      }
      return [
        ...INSERT.map(([label, icon, make]): Item => ({ label, icon, run: () => put(make(at ?? center())) })),
        { label: 'Note', icon: 'text', run: () => put({ id: uid(), ...(at ?? center()), type: 'text', text: '' }) },
        { label: 'Code', icon: 'code', run: () => addCode(at && middle ? { x: Math.round(at.x - 280), y: Math.round(at.y - 220) } : at) },
      ]
    }
    /** Click to add in a free spot, or drag out of the dock to choose the spot. */
    // Notes are left out: the Text tool beside them does the same.
    const adds = items().filter(i => i.label !== 'Note').map(i => (
      <Orb key={i.label} icon={i.icon} label={i.label} hint={i.label === 'Code' ? 'C' : undefined} tint onClick={() => { i.run(); setInserting(false) }}
        onPointerDown={e => {
          if (e.button !== 0) return
          const r = root.current!.getBoundingClientRect()
          drag(e, 1, (_x, _y, ev) => setGhost({ icon: i.icon, x: ev.clientX - r.left, y: ev.clientY - r.top }), (moved, ev) => {
            setGhost(null)
            if (!moved) return
            const under = document.elementFromPoint(ev.clientX, ev.clientY)
            if (!under || !root.current!.contains(under) || under.closest('.glass')) return
            items(toWorld(ev.clientX, ev.clientY), true).find(q => q.label === i.label)!.run()
            setInserting(false)
          })
        }} />
    ))
    const onMenu = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest(WIDGET)) return
      e.preventDefault()
      const r = root.current!.getBoundingClientRect()
      setInserting(false)
      setMenu({ x: e.clientX - r.left, y: e.clientY - r.top })
    }

    const { view, objs } = data
    const selected = objs.find(o => o.id === sel)
    const strokes = objs.filter(o => o.type === 'stroke')
    const bar = selected && box(selected)
    return (
      <div ref={root} className={`board tool-${tool}`} tabIndex={0} aria-label="Whiteboard" onPointerDown={onDown} onKeyDown={onKey} onPaste={onPaste} onContextMenu={onMenu}
        onPointerMove={e => { if (tool === 'rub' && ring.current) { const r = root.current!.getBoundingClientRect(); ring.current.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px` } }}
        onPointerLeave={() => { if (ring.current) ring.current.style.translate = '-999px 0' }}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${28 * view.z}px ${28 * view.z}px` }}>
        <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {objs.map(o => {
            if (o.type === 'stroke') return null
            if (o.type === 'code') return (
              <div key={o.id} data-id={o.id} className={`obj${sel === o.id ? ' sel' : ''}`} style={{ left: o.x, top: o.y }} onPointerDown={e => onObject(e, o)}>
                <CodeBlock o={o} tools={tools} tool={tool} zoom={view.z} change={change} commit={() => { if (gesture.current) commit() }} remove={() => remove(o.id)} select={() => setSel(o.id)} />
              </div>
            )
            const p = { tool, zoom: view.z, change, commit, remove: () => remove(o.id), select: () => { setSel(o.id); root.current!.focus({ preventScroll: true }) } }
            return (
              <div key={o.id} data-id={o.id} className={`obj${sel === o.id ? ' sel' : ''}`} style={{ left: o.x, top: o.y }} onPointerDown={e => onObject(e, o)}>
                {o.type === 'array' ? <ArrayView o={o} {...p} /> : o.type === 'grid' ? <GridView o={o} {...p} /> : o.type === 'graph' ? <GraphView o={o} {...p} /> :
                  o.type === 'vars' ? <VarsView o={o} {...p} /> : <TextView o={o} {...p} />}
              </div>
            )
          })}
          <svg className="ink" width={1} height={1} overflow="visible">
            {strokes.map(s => <Ink key={s.id} s={s} selected={sel === s.id} onDown={inkDown} />)}
            {live && <path d={strokePath(live.points, false)} fill={penColor(live.color)} />}
          </svg>
        </div>

        {tool === 'select' && selected && bar && selected.type !== 'text' && selected.type !== 'code' && (
          <div className="objbar-at" style={{ left: Math.max(12, bar.x * view.z + view.x), top: selected.type === 'graph'
              ? Math.max(62, Math.min((bar.y + bar.h) * view.z + view.y + 16, (root.current?.clientHeight ?? 600) - 140))
              : Math.max(62, bar.y * view.z + view.y - (selected.type === 'stroke' || selected.type === 'vars' ? 46 : 96)),
          }}>
            <ObjectBar o={selected} change={o => change(o)} remove={() => remove(selected.id)} add={o => add(o)} />
          </div>
        )}

        {!objs.length && !live && (
          <div className="board-empty">
            <p>Think here.</p>
            <span>Draw, or drag an array or a graph up from the dock. Pasting one works too.</span>
          </div>
        )}

        {tool === 'rub' && <div ref={ring} className="ring" style={{ width: size, height: size, margin: -size / 2 }} />}
        {menu && <ContextMenu at={menu} items={items(toWorld(menu.x + root.current!.getBoundingClientRect().left, menu.y + root.current!.getBoundingClientRect().top))} close={back => { setMenu(null); if (back) root.current!.focus({ preventScroll: true }) }} />}

        <div className="board-dock">
          {tool === 'pen' && picking && <ColorPicker value={custom ? color : getComputedHex(color)} onChange={setColor} />}
          {tool === 'pen' && (
            <Dock label="Pen colours" className="options">
              {PENS.map((c, k) => <Paint key={c} c={c} label={`Pen colour ${k + 1}`} on={c === color} pick={() => setColor(c)} />)}
              <i />
              {recent.map(c => <Paint key={c} c={c} label={`Your colour ${c}`} on={c === color} pick={() => setColor(c)} />)}
              <button type="button" className={`orb paint any${custom && !recent.includes(color) ? ' on' : ''}`} style={{ '--c': custom ? penColor(color) : 'transparent' } as React.CSSProperties} aria-label="Choose any colour" title="Choose any colour" aria-expanded={picking} onClick={() => setPicking(!picking)}><span className="orb-face" /></button>
            </Dock>
          )}
          {erasing && (
            <Dock label="Eraser options" className="options">
              <button type="button" className={`pill${tool === 'rub' ? ' on' : ''}`} aria-pressed={tool === 'rub'} title="Rub out parts of drawings (E)" onClick={() => setTool('rub')}>Part</button>
              <button type="button" className={`pill${tool === 'erase' ? ' on' : ''}`} aria-pressed={tool === 'erase'} title="Delete whatever you click (E)" onClick={() => setTool('erase')}>Whole</button>
              {tool === 'rub' && <input className="eraser-size" type="range" min={6} max={160} value={size} aria-label="Eraser size" title={`Size ${size}. Use [ and ]`} onChange={e => setSize(e.target.valueAsNumber)} />}
            </Dock>
          )}
          {inserting && <Dock label="Add to the board" className="options">{adds}</Dock>}
          <Dock label="Whiteboard tools">
            {TOOLS.map(([t, label, key]) => <Orb key={t} icon={t === 'rub' ? 'erase' : t} label={label} hint={key} on={tool === t || (t === 'rub' && erasing)} onClick={() => setTool(t)} />)}
            <i />
            <div className="dock-set adds">{adds}</div>
            <div className="only-narrow"><Orb icon="plus" label="Add" tint expanded={inserting} onClick={() => setInserting(!inserting)} /></div>
            <i />
            <Orb icon="undo" label="Undo" hint="Ctrl Z" disabled={!past.current.length} onClick={() => undo(true)} />
            <Orb icon="redo" label="Redo" hint="Ctrl Shift Z" disabled={!future.current.length} onClick={() => undo(false)} />
          </Dock>
        </div>
        {ghost && <div className="ghost" style={{ translate: `${ghost.x}px ${ghost.y}px` }}><Icon name={ghost.icon} size={24} /></div>}

        <Glass className="board-view" onPointerDown={e => e.stopPropagation()}>
          <div className="view-row">
            <button aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2)}>−</button>
            <button title="Back to 100%" aria-label={`Zoom ${Math.round(view.z * 100)}%. Back to 100%`} onClick={() => zoomAt(1 / view.z)}>{Math.round(view.z * 100)}%</button>
            <button aria-label="Zoom in" onClick={() => zoomAt(1.2)}>+</button>
            <button className="fit" title="Zoom to fit (F)" disabled={!objs.length} onClick={() => fit(cur.current.objs)}><Icon name="fit" size={16} />Fit</button>
          </div>
        </Glass>
        {canMakeTest && objs.some(o => !['stroke', 'text', 'code'].includes(o.type)) && <button className="make-test" onPointerDown={e => e.stopPropagation()} onClick={onMakeTest}>Add board as test</button>}
      </div>
    )
  },
)
