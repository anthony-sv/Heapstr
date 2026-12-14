import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { PointerEvent as RPointer } from 'react'
import { getStroke } from 'perfect-freehand'
import type { Case, Shape } from '../../shared/shape.ts'
import { bounds, box, caseToObjs, emptyBoard, objsToCase, syncSizes, textToObjs, uid } from './model.ts'
import type { BoardData, Obj, StrokeObj, View } from './model.ts'
import { ArrayView, drag, GraphView, GridView, ObjectBar, TextView, VarsView } from './objects.tsx'
import type { Tool } from './objects.tsx'
import { Icon } from '../icons.tsx'

export type BoardHandle = { show: (c: Case, shape: Shape) => void; read: () => Case }

const COLORS = ['#e8ecf8', '#5eb0ff', '#ffb547', '#4fd69c', '#ff7a86']
const TOOLS: [Tool, string, string][] = [['select', 'Select', 'V'], ['pen', 'Pen', 'P'], ['text', 'Text', 'T'], ['erase', 'Eraser', 'E'], ['pan', 'Pan', 'H']]

const strokePath = (points: number[][], last = true) => {
  const p = getStroke(points, { size: 4.5, thinning: 0.4, smoothing: 0.6, streamline: 0.45, simulatePressure: true, last })
  if (!p.length) return ''
  return p.reduce((d, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return `${d}${x!.toFixed(1)} ${y!.toFixed(1)} ${((x! + a!) / 2).toFixed(1)} ${((y! + b!) / 2).toFixed(1)} ` }, `M${p[0]![0]} ${p[0]![1]}Q`) + 'Z'
}

const INSERT: [string, (at: { x: number; y: number }) => Obj][] = [
  ['Array', at => ({ id: uid(), ...at, type: 'array', name: 'a', str: false, cells: ['3', '1', '4', '1', '5'], pointers: [], marks: [] })],
  ['Graph', at => caseToObjs({ edges: { k: 'graph', n: 5, directed: false, edges: [[1, 2], [2, 3], [3, 4], [4, 1], [3, 5]] } }, at, false)[0]!],
  ['Tree', at => caseToObjs({ edges: { k: 'graph', n: 7, directed: false, edges: [[1, 2], [1, 3], [2, 4], [2, 5], [3, 6], [3, 7]] } }, at, false)[0]!],
  ['Grid', at => ({ id: uid(), ...at, type: 'grid', name: 'g', nums: false, rows: Array.from({ length: 4 }, () => Array(6).fill('.')), palette: '.#', marks: [] })],
  ['DP table', at => ({ id: uid(), ...at, type: 'grid', name: 'dp', nums: true, rows: Array.from({ length: 4 }, () => Array(6).fill('0')), palette: '', marks: [] })],
]

export const Board = forwardRef<BoardHandle, { initial: BoardData | null; onSave: (b: BoardData) => void; onMakeTest: () => void; canMakeTest: boolean }>(
  function Board({ initial, onSave, onMakeTest, canMakeTest }, handle) {
    const [data, setData] = useState<BoardData>(() => (initial && Array.isArray(initial.objs) ? initial : emptyBoard()))
    const [tool, setTool] = useState<Tool>('select')
    const [color, setColor] = useState(COLORS[0]!)
    const [sel, setSel] = useState<string | null>(null)
    const [live, setLive] = useState<StrokeObj | null>(null)
    const [inserting, setInserting] = useState(false)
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
    const remove = (id: string) => { setObjs(cur.current.objs.filter(q => q.id !== id)); setSel(s => (s === id ? null : s)) }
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
      const z = Math.min(1.1, Math.max(0.25, Math.min((r.width - 150) / Math.max(1, b.w), (r.height - 200) / Math.max(1, b.h))))
      setView({ z, x: Math.max(80, (r.width - b.w * z) / 2) - b.x * z, y: Math.max(90, (r.height - b.h * z) / 2) - b.y * z })
    }, [setView])
    const center = () => { const r = root.current!.getBoundingClientRect(); const p = toWorld(r.left + r.width / 2, r.top + r.height / 2); return { x: Math.round(p.x - 120), y: Math.round(p.y - 50) } }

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
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); undo(k === 'z' && !e.shiftKey); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space' && t.tagName !== 'BUTTON') { e.preventDefault(); space.current = true }
      if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); remove(sel) }
      if (k === 'escape') { setSel(null); setTool('select'); setInserting(false) }
      if (k === 'f') fit(cur.current.objs)
      const hit = TOOLS.find(q => q[2].toLowerCase() === k)
      if (hit) setTool(hit[0])
    }

    const onPaste = (e: React.ClipboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return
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
      const left = cur.current.objs.filter(o => o.type !== 'stroke' || !o.points.some(q => Math.hypot(q[0]! + o.x - p.x, q[1]! + o.y - p.y) < 10 / cur.current.view.z + 4))
      if (left.length !== cur.current.objs.length) setObjs(left, true)
    }

    const onDown = (e: RPointer<HTMLDivElement>) => {
      const onWidget = (e.target as HTMLElement).closest('input, textarea')
      if (!onWidget) root.current!.focus({ preventScroll: true })
      setInserting(false)
      if (e.button === 1 || tool === 'pan' || space.current) { e.preventDefault(); return pan(e) }
      if (e.button !== 0) return
      if (tool === 'pen') {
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
          setObjs([...cur.current.objs, { ...s, points: s.points.map(p => p.map(v => Math.round(v * 100) / 100)) }])
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        return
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
      if (!(e.target as HTMLElement).closest('input, textarea')) root.current!.focus({ preventScroll: true })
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

    const { view, objs } = data
    const selected = objs.find(o => o.id === sel)
    const strokes = objs.filter(o => o.type === 'stroke')
    const bar = selected && box(selected)
    return (
      <div ref={root} className={`board tool-${tool}`} tabIndex={0} aria-label="Whiteboard" onPointerDown={onDown} onKeyDown={onKey} onPaste={onPaste}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${28 * view.z}px ${28 * view.z}px` }}>
        <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {objs.map(o => {
            if (o.type === 'stroke') return null
            const p = { tool, zoom: view.z, change, commit, remove: () => remove(o.id), select: () => { setSel(o.id); root.current!.focus({ preventScroll: true }) } }
            return (
              <div key={o.id} data-id={o.id} className={`obj${sel === o.id ? ' sel' : ''}`} style={{ left: o.x, top: o.y }} onPointerDown={e => onObject(e, o)}>
                {o.type === 'array' ? <ArrayView o={o} {...p} /> : o.type === 'grid' ? <GridView o={o} {...p} /> : o.type === 'graph' ? <GraphView o={o} {...p} /> :
                  o.type === 'vars' ? <VarsView o={o} {...p} /> : <TextView o={o} {...p} />}
              </div>
            )
          })}
          <svg className="ink" width={1} height={1} overflow="visible">
            {strokes.map(s => <path key={s.id} d={strokePath(s.points)} fill={s.color} transform={`translate(${s.x} ${s.y})`} className={sel === s.id ? 'sel' : ''} onPointerDown={e => tool === 'select' && onObject(e, s)} />)}
            {live && <path d={strokePath(live.points, false)} fill={live.color} />}
          </svg>
        </div>

        {tool === 'select' && selected && bar && selected.type !== 'text' && (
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
            <span>Draw, or paste an array, edge list or grid to get one you can edit.</span>
          </div>
        )}

        <div className="board-tools" onPointerDown={e => e.stopPropagation()}>
          {TOOLS.map(([t, label, key]) => <button key={t} className={tool === t ? 'on' : ''} aria-pressed={tool === t} aria-label={label} title={`${label} (${key})`} onClick={() => setTool(t)}><Icon name={t} /></button>)}
          <i />
          <div className="insert">
            <button aria-label="Insert" title="Insert" aria-expanded={inserting} className={inserting ? 'on' : ''} onClick={() => setInserting(!inserting)}><Icon name="plus" /></button>
            {inserting && <div className="menu">{INSERT.map(([label, make]) => <button key={label} onClick={() => { add(make(center())); setInserting(false); setTool('select') }}>{label}</button>)}</div>}
          </div>
          <button aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.current.length} onClick={() => undo(true)}><Icon name="undo" /></button>
          <button aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.current.length} onClick={() => undo(false)}><Icon name="redo" /></button>
          {tool === 'pen' && <><i />{COLORS.map((c, k) => <button key={c} className={`swatch${c === color ? ' on' : ''}`} aria-label={`Pen colour ${k + 1}`} onClick={() => setColor(c)}><b style={{ background: c }} /></button>)}</>}
        </div>

        <div className="board-view" onPointerDown={e => e.stopPropagation()}>
          <button aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2)}>−</button>
          <button title="Back to 100%" aria-label={`Zoom ${Math.round(view.z * 100)}%. Back to 100%`} onClick={() => zoomAt(1 / view.z)}>{Math.round(view.z * 100)}%</button>
          <button aria-label="Zoom in" onClick={() => zoomAt(1.2)}>+</button>
          <button className="fit" title="Zoom to fit (F)" disabled={!objs.length} onClick={() => fit(cur.current.objs)}><Icon name="fit" size={16} />Fit</button>
        </div>
        {canMakeTest && objs.some(o => o.type !== 'stroke' && o.type !== 'text') && <button className="make-test" onPointerDown={e => e.stopPropagation()} onClick={onMakeTest}>Add board as test</button>}
      </div>
    )
  },
)
