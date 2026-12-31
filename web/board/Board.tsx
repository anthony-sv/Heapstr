import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointer } from 'react'
import { getStroke } from 'perfect-freehand'
import type { Case, Shape } from '../../shared/shape.ts'
import { parseHex, toHex } from '../color.ts'
import type { Rgb } from '../color.ts'
import type { Toolchain } from '../../shared/types.ts'
import { bendAt, bendTo, curveOf, follow, naturalBend, nearArrow, snap } from './arrows.ts'
import type { P } from './arrows.ts'
import { contains, cornersOf, fromCorners, KINDS, outline, SIDES, spanning, strokeOf, textArea, touches } from './shapes.ts'
import type { Kind, Look } from './shapes.ts'
import { Calculator } from './Calculator.tsx'
import { CodeBlock, pickTool } from './CodeBlock.tsx'
import { newHeap, newQueue, newStack } from './seqs.ts'
import { freeName, newString, otherStrings } from './strings.ts'
import { bounds, box, caseToObjs, covers, drawOrder, dropErased, emptyBoard, fromLocal, isErased, isInk, MARK, objsToCase, outer, place, placeBelow, rub, syncSizes, textToObjs, toLocal, turnOf, turnSvg, uid } from './model.ts'
import type { ArrowObj, BoardData, InkObj, Obj, ShapeObj, StrokeObj, View, CodeObj, ImageObj } from './model.ts'
import { ArrayView, drag, GraphView, GridView, ObjectBar, pressing, TextView, VarsView } from './objects.tsx'
import { rotateAbout, scaleAbout, stretchShape, tidyAngle } from './transform.ts'
import type { Tool } from './objects.tsx'
import { newFlow } from './flow.ts'
import { newMask } from './masks.ts'
import { newTrie } from './tries.ts'
import { isStructure, newDsu, newPoints, newTree, replace, syncTrees } from './structures.ts'
import { newSet } from './sets.ts'
import { newPlot } from './plots.ts'
import { StructureBar, StructureView } from './Structures.tsx'
import { Dock, Glass, Orb } from '../Dock.tsx'
import { Icon } from '../icons.tsx'
import { droppedAddress, fetchPicture, isPicture, pictureAddress, startSize, upload } from './images.ts'
import type { IconName } from '../icons.tsx'
import { canPickPixel, ColorPicker, pickPixel } from '../ColorPicker.tsx'
import { renderLabel } from '../markdown.ts'
import { markColor as markPaint, penColor, PENS, recentColors, usedColor, useTheme } from '../theme.ts'

export type BoardHandle = {
  /** draws a test; `keep` leaves the test already there in place, as your own, and draws this one beside it */
  show: (c: Case, shape: Shape, how?: { keep?: boolean; label?: string }) => void; read: () => Case; /** steps through a program, in a code block of its own */ step: (code: string, input: string, tool: Toolchain) => void; openCalculator: () => void }

type Item = { label: string; icon: IconName; run: () => void; /** a line above it */ apart?: boolean }
const ItemLabel = ({ i }: { i: Item }) => <><Icon name={i.icon} size={17} />{i.label}</>

function ContextMenu({ at, label, items, close }: { at: { x: number; y: number }; label: string; items: Item[]; close: (back?: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  useLayoutEffect(() => {
    // Open towards the inside when there's no room below or to the right.
    const el = ref.current!, p = el.offsetParent as HTMLElement
    setPos({ x: at.x + el.offsetWidth > p.clientWidth ? Math.max(0, at.x - el.offsetWidth) : at.x, y: Math.max(0, Math.min(at.y, p.clientHeight - el.offsetHeight - 8)) })
    el.querySelector('button')?.focus()
  }, [at])
  return (
    <div ref={ref} className="menu context" role="menu" aria-label={label} style={{ left: pos.x, top: pos.y }} onPointerDown={e => e.stopPropagation()} onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
      onKeyDown={e => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (e.key === 'Escape') { e.stopPropagation(); close(true) }
        if (!step) return
        e.preventDefault()
        const all = [...ref.current!.querySelectorAll('button')]
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
      }}>
      {items.map(i => <button key={i.label} role="menuitem" className={i.apart ? 'apart' : undefined} onClick={() => { close(true); i.run() }}><ItemLabel i={i} /></button>)}
    </div>
  )
}

const TOOLS: [Tool, string, string][] = [['select', 'Select', 'V'], ['pen', 'Pen', 'P'], ['arrow', 'Arrow', 'A'], ['shape', 'Figure', 'S'], ['text', 'Text', 'T'], ['rub', 'Eraser', 'E'], ['pan', 'Pan', 'H']]

export const strokePath = (points: number[][], last = true, hl = false) => {
  const p = getStroke(points, hl ? { size: MARK * 2, thinning: 0, smoothing: 0.6, streamline: 0.5, simulatePressure: false, last } : { size: 4.5, thinning: 0.4, smoothing: 0.6, streamline: 0.45, simulatePressure: true, last })
  if (!p.length) return ''
  return p.reduce((d, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return `${d}${x!.toFixed(1)} ${y!.toFixed(1)} ${((x! + a!) / 2).toFixed(1)} ${((y! + b!) / 2).toFixed(1)} ` }, `M${p[0]![0]} ${p[0]![1]}Q`) + 'Z'
}

const Paint = ({ c, mark, label, on, pick }: { c: string; mark: boolean; label: string; on: boolean; pick: () => void }) => (
  <button type="button" className={`orb paint${on ? ' on' : ''}`} style={{ '--c': mark ? markPaint(c) : penColor(c) } as React.CSSProperties} aria-label={label} aria-pressed={on} onClick={pick}><span className="orb-face" /></button>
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

const Ink = memo(function Ink({ s, selected, live, onDown }: { s: StrokeObj; selected: boolean; /** still being drawn */ live: boolean; onDown: (e: RPointer, s: InkObj) => void }) {
  useTheme()
  const d = useMemo(() => strokePath(s.points, !live, s.hl), [s.points, s.hl, live])
  const b = box(s), pad = MARK + 6
  const area = { x: b.x - s.x - pad, y: b.y - s.y - pad, width: b.w + pad * 2, height: b.h + pad * 2 }
  return (
    <g data-id={s.id} transform={`translate(${s.x} ${s.y})`} className={s.locked ? 'locked' : undefined}>
      {s.cuts && (
        <mask id={`cut-${s.id}`} maskUnits="userSpaceOnUse" {...area}>
          <rect {...area} fill="#fff" />
          {s.cuts.map((c, i) => <path key={i} d={`M${c.p[0]!.join(' ')}L${(c.p.length > 1 ? c.p.slice(1) : c.p).map(q => q.join(' ')).join(' ')}`} fill="none" stroke="#000" strokeWidth={c.r * 2} strokeLinecap="round" strokeLinejoin="round" />)}
        </mask>
      )}
      <path d={d} fill={s.hl ? markPaint(s.color) : penColor(s.color)} mask={s.cuts && `url(#cut-${s.id})`} className={selected ? 'sel' : ''} onPointerDown={e => onDown(e, s)} />
    </g>
  )
})

/** Text on a figure or arrow. Safe to inject: renderLabel never passes raw HTML through. */
const Label = memo(function Label({ text }: { text: string }) {
  const html = useMemo(() => renderLabel(text), [text])
  return <div className="ink-label"><span dangerouslySetInnerHTML={{ __html: html }} /></div>
})
/** Where that text is centred, and how wide it may get, in board coordinates. */
function labelSpot(o: ArrowObj | ShapeObj): { x: number; y: number; w: number } {
  if (o.type === 'arrow') { const m = curveOf(o).mid; return { x: o.x + m[0], y: o.y + m[1], w: 260 } }
  const t = textArea(o)
  return { x: o.x + t.x + t.w / 2, y: o.y + t.y + t.h / 2, w: t.w }
}

function LabelEditor({ o, done }: { o: ArrowObj | ShapeObj; done: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null), at = labelSpot(o)
  const grow = (t: HTMLTextAreaElement) => { const l = t.value.split('\n'); t.rows = l.length; t.cols = Math.max(8, ...l.map(r => r.length + 2)) }
  useEffect(() => { const t = setTimeout(() => { ref.current?.focus({ preventScroll: true }); ref.current?.select() }); return () => clearTimeout(t) }, [])
  useLayoutEffect(() => grow(ref.current!), [])
  return <textarea ref={ref} className="note editing label-edit" style={{ left: at.x, top: at.y }} defaultValue={o.text} maxLength={400} aria-label={o.type === 'arrow' ? 'Text on the arrow' : 'Text in the figure'} title="Enter to finish, Shift+Enter for a new line. $math$ works."
    onPointerDown={e => e.stopPropagation()} onInput={e => grow(e.currentTarget)}
    onKeyDown={e => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); /* so shortcuts work straight away; leaving the field saves it */ e.currentTarget.closest<HTMLElement>('.board')!.focus({ preventScroll: true }) } }}
    onBlur={e => done(e.target.value.trim())} />
}

const Arrow = memo(function Arrow({ o, selected, typing, onDown, born }: { o: ArrowObj; selected: boolean; /** its text is being edited */ typing: boolean; onDown: (e: RPointer, s: InkObj) => void; /** just added: a solid line draws itself from its start */ born?: boolean }) {
  useTheme()
  const c = useMemo(() => curveOf(o), [o])
  const draws = born && !o.line
  return (
    <g data-id={o.id} transform={`translate(${o.x} ${o.y})`} className={`arrow-ink${selected ? ' sel' : ''}${o.locked ? ' locked' : ''}`} style={{ '--c': penColor(o.color) } as React.CSSProperties} onPointerDown={e => onDown(e, o)}>
      <path d={c.line} className="arrow-hit" />
      <path d={c.line} className={`arrow-line${draws ? ' draws' : ''}`} style={strokeOf(o, 3.2)} pathLength={draws ? 1 : undefined} />
      {c.heads.map((h, i) => <path key={i} d={h} className={`arrow-head${o.tip === 'open' ? ' open' : ''}`} style={o.tip === 'open' ? { strokeWidth: strokeOf(o, 3.2).strokeWidth } : undefined} />)}
      {o.text && !typing && <foreignObject x={c.mid[0] - 130} y={c.mid[1] - 100} width={260} height={200}><Label text={o.text} /></foreignObject>}
    </g>
  )
})

const Figure = memo(function Figure({ o, selected, typing, onDown }: { o: ShapeObj; selected: boolean; typing: boolean; onDown: (e: RPointer, s: InkObj) => void }) {
  useTheme()
  const d = useMemo(() => outline(o), [o]), t = textArea(o)
  return (
    <g data-id={o.id} transform={`translate(${o.x} ${o.y})`} className={`figure${o.fill ? ' filled' : ''}${selected ? ' sel' : ''}${o.locked ? ' locked' : ''}`} style={{ '--c': penColor(o.color) } as React.CSSProperties} onPointerDown={e => onDown(e, o)}>
      <path d={d} className="figure-hit" />
      <path d={d} className="figure-line" style={strokeOf(o)} />
      {o.text && !typing && <foreignObject x={t.x} y={t.y} width={Math.max(1, t.w)} height={Math.max(1, t.h)}><Label text={o.text} /></foreignObject>}
    </g>
  )
})

const LINES: [string, Look['line'], string][] = [['Solid', undefined, 'M2 12h24'], ['Dashed', 'dashed', 'M3 12h4.500M12 12h4.500M21 12h4.500'], ['Dotted', 'dotted', 'M3 12h.01M8.500 12h.01M14 12h.01M19.500 12h.01M25 12h.01']]
const TIPS: [string, ArrowObj['tip'], string][] = [['Filled head', undefined, 'M2 12h14M15 6.500l10 5.500-10 5.500z'], ['Open head', 'open', 'M2 12h23M16 5.500l9 6.500-9 6.500'], ['Dot', 'dot', 'M2 12h14M16 12a4.500 4.500 0 109 0 4.500 4.500 0 10-9 0z']]
const ENDS: [string, ArrowObj['head'], string][] = [['Head at the end', 'end', 'M2 12h23M18 6l7 6-7 6'], ['Heads at both ends', 'both', 'M3 12h22M18 6l7 6-7 6M10 6l-7 6 7 6'], ['No head', 'none', 'M3 12h22']]
/** A choice drawn as the line it makes. */
const Choice = ({ label, d, on, pick, fill, width = 2.4 }: { label: string; d: string; on: boolean; pick: () => void; fill?: boolean; width?: number }) => (
  <button type="button" className={`pill line${on ? ' on' : ''}`} aria-label={label} title={label} aria-pressed={on} onClick={pick}>
    <svg width={28} height={24} viewBox="0 0 28 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  </button>
)

const ICON_OF: Record<Tool, IconName> = { select: 'select', pen: 'pen', mark: 'pen', arrow: 'arrow', shape: 'shapes', text: 'text', erase: 'erase', rub: 'erase', pan: 'pan' }
const isMark = (o: Obj) => o.type === 'stroke' && !!o.hl
const KIND_NAME: Record<Kind, string> = { rect: 'Rectangle', ellipse: 'Circle', triangle: 'Triangle', diamond: 'Diamond', polygon: 'Regular polygon', free: 'Your own, corner by corner' }

const INSERT: [string, IconName, (at: { x: number; y: number }) => Obj][] = [
  ['Array', 'array', at => ({ id: uid(), ...at, type: 'array', name: 'a', str: false, cells: ['3', '1', '4', '1', '5'], pointers: [], marks: [] })],
  ['String', 'string', newString],
  ['Stack', 'stack', newStack],
  ['Queue', 'queue', newQueue],
  ['Heap', 'heap', newHeap],
  ['Graph', 'graph', at => caseToObjs({ edges: { k: 'graph', n: 5, directed: false, edges: [[1, 2], [2, 3], [3, 4], [4, 1], [3, 5]] } }, at, false)[0]!],
  ['Tree', 'tree', at => caseToObjs({ edges: { k: 'graph', n: 7, directed: false, edges: [[1, 2], [1, 3], [2, 4], [2, 5], [3, 6], [3, 7]] } }, at, false)[0]!],
  ['Grid', 'grid', at => ({ id: uid(), ...at, type: 'grid', name: 'g', nums: false, rows: Array.from({ length: 4 }, () => Array(6).fill('.')), palette: '.#', marks: [] })],
  ['DP table', 'table', at => ({ id: uid(), ...at, type: 'grid', name: 'dp', nums: true, rows: Array.from({ length: 4 }, () => Array(6).fill('0')), palette: '', marks: [] })],
  ['Segment tree', 'segtree', newTree],
  ['Union-find', 'sets', newDsu],
  ['Set', 'braces', newSet],
  ['Points', 'points', newPoints],
  ['Trie', 'trie', newTrie],
  ['Flow network', 'flow', newFlow],
  ['Bitmasks', 'bits', newMask],
  ['Plot', 'plot', newPlot],
]
/** The second row of the + tray. */
const MORE = ['Segment tree', 'Union-find', 'Set', 'Points', 'Trie', 'Flow network', 'Bitmasks', 'Plot']

/** Things that take typing and clicks for themselves. */
const WIDGET = 'input, textarea, select, .cm-editor'

export const Board = forwardRef<BoardHandle, { tools: Toolchain[] | null; initial: BoardData | null; onSave: (b: BoardData) => void; onMakeTest: () => void; canMakeTest: boolean; /** start zoomed to fit, when the board's size has changed */ fitFirst?: boolean; /** how far Fit may zoom in */ fitMax?: number; /** tells the person what went wrong, such as a picture that couldn't be added */ onError?: (text: string) => void }>(
  function Board({ tools, initial, onSave, onMakeTest, canMakeTest, fitFirst, fitMax = 1.1, onError = console.warn }, handle) {
    const [data, setData] = useState<BoardData>(() => (initial && Array.isArray(initial.objs) ? initial : emptyBoard()))
    const [tool, setTool] = useState<Tool>('select')
    useTheme()
    const [color, setColorRaw] = useState(() => parseHex(localStorage.getItem('pen') ?? '') ?? PENS[0]!)
    // The highlighter keeps a colour of its own: the pen's is usually too dark or too pale for it.
    const [markColor, setMarkColor] = useState(() => parseHex(localStorage.getItem('mark') ?? '') ?? PENS[2]!)
    const [recent, setRecent] = useState(recentColors)
    const [picking, setPicking] = useState(false)
    const [sel, setSel] = useState<string | null>(null)
    /** a string pointed at in the list for joining */
    const [hinted, setHinted] = useState<string | null>(null)
    /** several things picked at once, by drawing a box around them or with Shift+click */
    const [group, setGroup] = useState<string[]>([])
    /** the box being drawn, in screen coordinates within the board */
    /** the angle shown while turning something */
    const [angle, setAngle] = useState<number | null>(null)
    const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
    // Picking one thing on its own ends a group.
    useEffect(() => { if (sel) setGroup([]) }, [sel])
    const [live, setLive] = useState<InkObj | null>(null)
    // What was just added grows in and what was just removed fades out, so a change can be followed. Opening a board shows it still.
    const [born, setBorn] = useState<ReadonlySet<string>>(() => new Set())
    const [ghosts, setGhosts] = useState<Obj[]>([])
    const drawing = useRef<string | undefined>(undefined)
    drawing.current = live?.id
    const [inserting, setInserting] = useState(false)
    const [calculating, setCalculating] = useState(false)
    const lastAnswer = useRef('')
    /** something being dragged out of the dock */
    const [ghost, setGhost] = useState<{ icon: IconName; x: number; y: number } | null>(null)
    const [menu, setMenu] = useState<{ x: number; y: number; on?: string } | null>(null)
    const [size, setSizeRaw] = useState(() => { const v = Number(localStorage.getItem('eraser')); return v >= 6 && v <= 160 ? v : 28 })
    const setSize = (v: number) => { const s = Math.max(6, Math.min(160, v)); setSizeRaw(s); localStorage.setItem('eraser', String(s)) }
    const erasing = tool === 'rub' || tool === 'erase'
    const inking = tool === 'pen' || tool === 'mark' || tool === 'arrow' || tool === 'shape'
    const { view, objs } = data
    const selected = objs.find(o => o.id === sel && !o.locked)
    const grouped = objs.filter(o => group.includes(o.id) && !o.locked)
    const many = grouped.length > 1
    const picked = (id: string) => sel === id || (many && group.includes(id))
    /** One thing becomes the usual selection, with its own tools; more become a group. */
    const choose = (ids: string[]) => { if (ids.length === 1) setSel(ids[0]!); else { setSel(null); setGroup(ids) } }
    /** a drawing or arrow picked with the select tool, which the palette then recolours */
    const inked = tool === 'select' && isInk(selected) ? selected : null
    const inkColor = tool === 'mark' ? markColor : color
    const shownColor = inked?.color ?? inkColor
    const marking = inked ? isMark(inked) : tool === 'mark'
    const custom = !PENS.includes(shownColor)
    const [kind, setKind] = useState<Kind>('rect')
    const [sides, setSides] = useState(5)
    const [filled, setFilled] = useState(false)
    /** what new figures and arrows look like; a selected one shows and changes its own */
    const [look, setLook] = useState<Look>({})
    const [heads, setHeads] = useState<Pick<ArrowObj, 'head' | 'tip'>>({ head: 'end' })
    const lined = inked && inked.type !== 'stroke' ? inked : null
    const pointed = lined?.type === 'arrow' ? lined : null
    const restyle = (l: Look) => (lined ? change({ ...lined, ...l }) : setLook({ ...look, ...l }))
    const rehead = (h: Partial<typeof heads>) => (pointed ? change({ ...pointed, ...h }) : setHeads({ ...heads, ...h }))
    const shownLook: Look = lined ?? look, shownHeads = pointed ?? heads
    /** the figure or arrow whose text is being typed */
    const [typing, setTyping] = useState<string | null>(null)
    const written = objs.find((o): o is ArrowObj | ShapeObj => o.id === typing && (o.type === 'shape' || o.type === 'arrow'))
    const write = (id: string) => { setSel(id); setTyping(id) }
    const wrote = (id: string, text: string) => {
      setTyping(null)
      const now = cur.current.objs.find(o => o.id === id)
      if ((now?.type === 'shape' || now?.type === 'arrow') && text !== (now.text ?? '')) change({ ...now, text: text || undefined })
    }
    /** corners placed so far of a free polygon, in board coordinates */
    const [corners, setCorners] = useState<P[]>([])
    // Picking another tool keeps what was drawn, as long as it's a shape already.
    useEffect(() => closeShape(), [tool, kind])
    const lastCorner = useRef({ t: 0, x: 0, y: 0 })
    useEffect(() => { if (!corners.length) setLive(null) }, [corners.length])
    const freeShape = (pts: P[], id: string): ShapeObj => ({ id, type: 'shape', kind: 'free', color, ...look, ...(filled ? { fill: true } : {}), ...fromCorners(pts) })
    const closeShape = () => {
      setCorners([])
      setLive(null)
      if (corners.length < 3) return
      setRecent(usedColor(color))
      setObjs([...cur.current.objs, freeShape(corners, uid())])
    }
    const recolouring = useRef<ReturnType<typeof setTimeout>>(undefined)
    const setColor = (c: string) => {
      if (inked) {
        // Dragging through the picker is one undo step, not hundreds.
        change({ ...inked, color: c }, true)
        clearTimeout(recolouring.current)
        recolouring.current = setTimeout(() => { if (gesture.current) commit() }, 400)
      } else if (tool === 'mark') { setMarkColor(c); localStorage.setItem('mark', c) }
      else { setColorRaw(c); localStorage.setItem('pen', c) }
    }
    const ring = useRef<HTMLDivElement>(null)
    const root = useRef<HTMLDivElement>(null)
    /** How tall a structure's tools are, facts included, so they go where they cover nothing. */
    const barBox = useRef<HTMLDivElement>(null)
    const [barSize, setBarSize] = useState({ id: '', w: 0, h: 0 })
    useLayoutEffect(() => {
      const el = barBox.current
      // Squeezed in beside something it is another shape, which says nothing about how much room it wants.
      if (!el || !sel || el.dataset.tight) return
      if (barSize.id !== sel || Math.abs(el.offsetHeight - barSize.h) > 4 || Math.abs(el.offsetWidth - barSize.w) > 4) setBarSize({ id: sel, w: el.offsetWidth, h: el.offsetHeight })
    })
    const cur = useRef(data)
    const past = useRef<Obj[][]>([]), future = useRef<Obj[][]>([])
    const gesture = useRef<Obj[] | null>(null)
    const space = useRef(false)

    const moved = useCallback((before: Obj[], after: Obj[]) => {
      if (before === after || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const had = new Set(before.map(o => o.id)), has = new Set(after.map(o => o.id))
      // Something drawn by hand already appeared as it was drawn.
      const added = after.filter(o => !had.has(o.id) && o.id !== drawing.current).map(o => o.id)
      const gone = before.filter(o => !has.has(o.id) && o.type !== 'code' && !(o.type === 'text' && !o.text.trim()))
      if (added.length) {
        setBorn(b => new Set([...b, ...added]))
        setTimeout(() => setBorn(b => new Set([...b].filter(id => !added.includes(id)))), 450)
      }
      if (gone.length && gone.length <= 200) {
        setGhosts(g => [...g, ...gone])
        setTimeout(() => setGhosts(g => g.filter(o => !gone.includes(o))), 220)
      }
    }, [])
    const put = useCallback((next: BoardData) => { moved(cur.current.objs, next.objs); cur.current = next; setData(next); onSave(next) }, [onSave, moved])
    /** A transient change belongs to a gesture that becomes one undo step on commit. */
    const setObjs = useCallback((objs: Obj[], transient = false) => {
      if (transient) gesture.current ??= cur.current.objs
      else { past.current = [...past.current.slice(-99), gesture.current ?? cur.current.objs]; gesture.current = null; future.current = [] }
      put({ ...cur.current, objs: follow(syncTrees(syncSizes(objs))) })
    }, [put])
    const commit = useCallback(() => setObjs(cur.current.objs), [setObjs])
    const change = (o: Obj, transient?: boolean) => setObjs(replace(cur.current.objs, o), transient)
    const remove = (id: string) => {
      // Typing still in progress becomes its own undo step, so undoing a delete brings it all back.
      if (gesture.current) commit()
      setObjs(cur.current.objs.filter(q => q.id !== id))
      setSel(s => (s === id ? null : s))
    }
    const removeAll = (ids: string[]) => {
      if (gesture.current) commit()
      setObjs(cur.current.objs.filter(q => !ids.includes(q.id)))
      setSel(null)
      setGroup([])
    }
    const add = (...o: Obj[]) => { setObjs([...cur.current.objs, ...o]); setSel(o.length === 1 ? o[0]!.id : null) }
    const measured = (o: Obj) => {
      const el = o.type === 'text' ? root.current?.querySelector<HTMLElement>(`[data-id="${o.id}"]`) : null
      return el ? { x: o.x, y: o.y, w: el.offsetWidth, h: el.offsetHeight } : box(o)
    }
    /** The space it takes on the board, turned and grown. */
    const shown = (o: Obj) => outer(o, measured)
    /** A point on the board in the object's own coordinates, as if it weren't turned or grown. */
    const local = (o: Obj, p: { x: number; y: number }) => { const l = toLocal(turnOf(o, measured), [p.x, p.y]); return { x: l[0], y: l[1] } }
    const lifts = () => cur.current.objs.map(o => o.lift ?? 0)
    const copyAll = (list: Obj[]) => {
      const made = list.map(o => ({ ...structuredClone(o), id: uid(), x: o.x + 26, y: o.y + 26, live: undefined, ...(o.type === 'arrow' ? { from: undefined, to: undefined } : {}) }) as Obj)
      add(...made)
      choose(made.map(o => o.id))
    }
    const copy = (o: Obj) => add({ ...structuredClone(o), id: uid(), x: o.x + 26, y: o.y + 26, live: undefined, ...(o.type === 'arrow' ? { from: undefined, to: undefined } : {}) } as Obj)
    const undo = useCallback((back: boolean) => {
      const from = back ? past : future, to = back ? future : past
      const prev = from.current.pop()
      if (!prev) return
      to.current.push(cur.current.objs)
      setSel(null)
      setGroup([])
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
      const b = bounds(objs, o => outer(o, size)), r = root.current!.getBoundingClientRect()
      if (!b) return setView(emptyBoard().view)
      // Leave room for the toolbars, except on a phone, where there is none to spare.
      const small = r.width < 600, side = small ? 34 : 80, top = small ? 24 : 62
      const z = Math.min(fitMax, Math.max(0.25, Math.min((r.width - (small ? 50 : 150)) / Math.max(1, b.w), (r.height - (small ? 90 : 200)) / Math.max(1, b.h))))
      setView({ z, x: Math.max(side, (r.width - b.w * z) / 2) - b.x * z, y: Math.max(top, top + (r.height - (small ? 48 : 160) - b.h * z) / 2) - b.y * z })
    }, [setView, fitMax])
    const center = () => { const r = root.current!.getBoundingClientRect(); const p = toWorld(r.left + r.width / 2, r.top + r.height / 2); return { x: Math.round(p.x - 120), y: Math.round(p.y - 50) } }

    useEffect(() => { if (fitFirst && cur.current.objs.length) fit(cur.current.objs) }, [])

    const [stepping, setStepping] = useState({ id: '', n: 0 })
    useImperativeHandle(handle, () => ({
      show(c, shape, how = {}) {
        const old = cur.current.objs.filter(o => o.live)
        // Keeping turns the last test into ordinary objects, which the next test leaves alone.
        const keep = how.keep ? cur.current.objs.map(o => { if (!o.live) return o; const { live: _, ...own } = o; return own as Obj }) : cur.current.objs.filter(o => !o.live)
        const was = bounds(old), rest = bounds(keep)
        const below = rest ? { x: rest.x, y: rest.y + rest.h + 70 } : { x: 0, y: 0 }
        const at = how.keep && was && rest ? { x: rest.x + rest.w + 120, y: was.y } : was ? { x: was.x, y: was.y } : below
        // A caption says which test it is, so several can sit side by side.
        const draw = (p: { x: number; y: number }): Obj[] => [
          ...(how.label ? [{ id: uid(), type: 'text' as const, x: p.x, y: p.y, text: `**${how.label}**`, live: true }] : []),
          ...caseToObjs(c, how.label ? { x: p.x, y: p.y + 48 } : p, true, shape),
        ]
        let made = draw(at)
        // A bigger test in the last one's place would land on your notes around it: it goes under everything instead.
        if (at !== below && covers(made, keep)) made = draw(below)
        setSel(null)
        setObjs([...keep, ...made])
        fit(how.keep ? [...old, ...made] : made)
      },
      read: () => objsToCase(cur.current.objs),
      openCalculator: () => setCalculating(true),
      step(code, input, t) {
        const old = cur.current.objs.find((o): o is CodeObj => o.type === 'code' && !!o.test), rest = bounds(cur.current.objs.filter(o => o !== old))
        const o: CodeObj = { id: old?.id ?? uid(), x: old?.x ?? (rest ? Math.round(rest.x + rest.w + 90) : 0), y: old?.y ?? (rest ? rest.y : 0), w: old?.w ?? 560, h: old?.h ?? 440, type: 'code', test: true, toolchain: t.id, lang: t.lang, codes: { [t.lang]: code }, input }
        setObjs(old ? cur.current.objs.map(q => (q === old ? o : q)) : [...cur.current.objs, o])
        setSel(o.id)
        setTool('select')
        setStepping(s => ({ id: o.id, n: s.n + 1 }))
        // The block grows while it plays, so make room for that.
        fit([{ ...o, w: Math.max(o.w, 780), h: Math.max(o.h, 480) }])
      },
    }), [fit, setObjs])

    useEffect(() => {
      const el = root.current!
      const wheel = (e: WheelEvent) => {
        // The calculator and the list for joining strings scroll on their own.
        if ((e.target as HTMLElement).closest('.calculator, .join-pop')) { if (e.ctrlKey || e.metaKey) e.preventDefault(); return }
        // A code block you are working in scrolls its own text. A button that switches itself off loses the focus, so the last click counts too.
        const block = (e.target as HTMLElement).closest('.code-block')
        if (!e.ctrlKey && !e.metaKey && block && (block.contains(document.activeElement) || block === working)) return
        e.preventDefault()
        const v = cur.current.view
        if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY)
        else setView({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) })
      }
      let working: Element | null = null
      const press = (e: PointerEvent) => {
        const on = e.target as HTMLElement
        working = on.closest('.code-head') && !on.closest('button, select') ? null : on.closest('.code-block')
      }
      el.addEventListener('wheel', wheel, { passive: false })
      el.addEventListener('pointerdown', press, true)
      return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', press, true) }
    }, [setView, zoomAt])

    useEffect(() => {
      const up = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false }
      window.addEventListener('keyup', up)
      return () => window.removeEventListener('keyup', up)
    }, [])

    const onKey = (e: React.KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest(`${WIDGET}, .calculator`)) return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); undo(k === 'z' && !e.shiftKey); return }
      if ((e.ctrlKey || e.metaKey) && k === 'd' && many) { e.preventDefault(); return copyAll(grouped) }
      if ((e.ctrlKey || e.metaKey) && k === 'd' && selected) { e.preventDefault(); return copy(selected) }
      if ((e.ctrlKey || e.metaKey) && k === 'a') { e.preventDefault(); setTool('select'); return choose(cur.current.objs.filter(o => !o.locked).map(o => o.id)) }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space' && t.tagName !== 'BUTTON') { e.preventDefault(); space.current = true }
      if ((k === 'delete' || k === 'backspace') && many) { e.preventDefault(); return removeAll(grouped.map(o => o.id)) }
      if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); remove(sel) }
      if (k === 'enter' && lined && t.tagName !== 'BUTTON') { e.preventDefault(); return write(lined.id) }
      if (k === 'i' && inking && canPickPixel) return void pickPixel().then(h => h && setColor(h))
      if (k === 'escape' && corners.length) { setCorners([]); setLive(null); return }
      if (k === 'escape') { setMenu(null); setPicking(false); setSel(null); setGroup([]); setTool('select'); setInserting(false) }
      if (k === 'f') fit(cur.current.objs)
      if (k === '=') { e.preventDefault(); return setCalculating(!calculating) }
      if (k === 'c') { e.preventDefault(); addCode() }
      if (erasing && (k === '[' || k === ']')) setSize(size + (k === ']' ? 6 : -6))
      // E again swaps between rubbing out parts and deleting whole things.
      if (k === 'e' && erasing) return setTool(tool === 'rub' ? 'erase' : 'rub')
      if (corners.length) {
        if (k === 'enter') { e.preventDefault(); return closeShape() }
        if (k === 'backspace') { e.preventDefault(); return setCorners(c => c.slice(0, -1)) }
      }
      // P again swaps between the pen and the highlighter.
      if (k === 'p' && (tool === 'pen' || tool === 'mark')) return setTool(tool === 'pen' ? 'mark' : 'pen')
      const hit = TOOLS.find(q => q[2].toLowerCase() === k)
      if (hit) setTool(hit[0])
    }

    /** Adds something new in a free spot, zooming out if that spot is out of view. */
    const insert = (o: Obj) => {
      const put = place(o, cur.current.objs)
      add(put)
      setTool('select')
      reveal(put)
    }
    /** Zooms out when something new is partly out of view. */
    const reveal = (o: Obj) => {
      const b = outer(o), v = cur.current.view, r = root.current!
      if ((b.x + b.w) * v.z + v.x > r.clientWidth || b.x * v.z + v.x < 0 || (b.y + b.h) * v.z + v.y > r.clientHeight - 110) fit(cur.current.objs)
    }
    /** Adds things that already have their place, zooming out if some of them are out of view. */
    const putAll = (made: Obj[]) => {
      add(...made)
      setTool('select')
      const b = bounds(made)!, v = cur.current.view, r = root.current!
      if ((b.x + b.w) * v.z + v.x > r.clientWidth || (b.y + b.h) * v.z + v.y > r.clientHeight || b.x * v.z + v.x < 0 || b.y * v.z + v.y < 0) fit(cur.current.objs)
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

    /** A picture arrives after it has been kept, which takes a moment; `at` is its middle, if it has a place. */
    const addPicture = async (keep: Promise<string>, at?: { x: number; y: number }) => {
      try {
        const src = await keep, size = await startSize(src)
        const o: ImageObj = { id: uid(), type: 'image', src, ...size, x: 0, y: 0 }
        if (at) add({ ...o, x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2) })
        else { const c = center(); insert({ ...o, x: c.x, y: c.y }) }
        setTool('select')
      } catch (err) { onError((err as Error).message) }
    }
    const filePicker = useRef<HTMLInputElement>(null), pickAt = useRef<{ x: number; y: number } | undefined>(undefined)
    const choosePicture = (at?: { x: number; y: number }) => { pickAt.current = at; filePicker.current!.click() }
    const onDrop = (e: React.DragEvent) => {
      const files = [...e.dataTransfer.files].filter(isPicture), address = files.length ? null : droppedAddress(e.dataTransfer)
      if (!files.length && !address) return
      e.preventDefault()
      const p = toWorld(e.clientX, e.clientY)
      if (address) return void addPicture(fetchPicture(address), p)
      // Several at once go side by side.
      files.forEach((f, i) => void addPicture(upload(f), { x: p.x + i * 40, y: p.y + i * 40 }))
    }
    const onPaste = (e: React.ClipboardEvent) => {
      if ((e.target as HTMLElement).closest(`${WIDGET}, .calculator`)) return
      const file = [...e.clipboardData.files].find(isPicture)
      if (file) { e.preventDefault(); return void addPicture(upload(file)) }
      const address = pictureAddress(e.clipboardData.getData('text/plain'))
      if (address) { e.preventDefault(); return void addPicture(fetchPicture(address)) }
      const text = e.clipboardData.getData('text/plain')
      if (!text.trim()) return
      e.preventDefault()
      try { add(...textToObjs(text, center())) } catch { add({ id: uid(), ...center(), type: 'text', text: text.slice(0, 500) }) }
      setTool('select')
    }

    const pan = (e: RPointer) => {
      const v = cur.current.view
      drag(e, 1, (dx, dy) => setView({ ...cur.current.view, x: v.x + dx, y: v.y + dy }), moved => { if (!moved) { setSel(null); setGroup([]) } })
    }
    /** Drawing a box on an empty part of the board picks everything it touches. Shift adds to what was picked. */
    const lasso = (e: RPointer) => {
      const r = root.current!.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top
      const before = e.shiftKey ? (many ? group : sel ? [sel] : []) : []
      let last: string[] = before
      drag(e, 1, (_dx, _dy, ev) => {
        const x1 = ev.clientX - r.left, y1 = ev.clientY - r.top, b = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }
        setBand(b)
        const v = cur.current.view, l = (b.x - v.x) / v.z, t = (b.y - v.y) / v.z, rr = l + b.w / v.z, bb = t + b.h / v.z
        const hit = cur.current.objs.filter(o => {
          if (o.locked) return false
          const q = shown(o)
          return q.x <= rr && q.x + q.w >= l && q.y <= bb && q.y + q.h >= t
        }).map(o => o.id)
        last = [...before, ...hit.filter(id => !before.includes(id))]
        setSel(null)
        setGroup(last)
      }, moved => {
        setBand(null)
        if (!moved) { if (!e.shiftKey) { setSel(null); setGroup([]) } return }
        if (last.length === 1) setSel(last[0]!)
      })
    }
    /** Moves everything in the group together, as one undo step. */
    const moveGroup = (e: RPointer, from?: Obj) => {
      const ids = new Set(grouped.map(o => o.id)), base = new Map(grouped.map(o => [o.id, o]))
      drag(e, cur.current.view.z, (dx, dy) => setObjs(cur.current.objs.map(q => {
        const b = base.get(q.id)
        if (!b) return q
        // An arrow keeps its ends on things that move with it, and lets go of the rest.
        const keep = b.type === 'arrow' ? { from: b.from && ids.has(b.from.id) ? b.from : undefined, to: b.to && ids.has(b.to.id) ? b.to : undefined } : {}
        return { ...b, x: b.x + dx, y: b.y + dy, ...keep } as Obj
      }), true), moved => {
        // A click without moving picks just that one.
        if (!moved) return from && setSel(from.id)
        commit()
        const eat = (ev: MouseEvent) => ev.stopPropagation()
        window.addEventListener('click', eat, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', eat, { capture: true }))
      })
    }
    const eraseAt = (cx: number, cy: number) => {
      const w = toWorld(cx, cy), words = document.elementFromPoint(cx, cy)?.closest('.ink-label')?.closest<SVGElement>('[data-id]')?.dataset.id
      const left = cur.current.objs.filter(o => { const p = local(o, w); return o.locked || (o.id === words ? false : o.type === 'arrow' ? !nearArrow(o, p.x, p.y, 8) : o.type === 'shape' ? !touches(o, p.x, p.y, 8) : o.type !== 'stroke' || !o.points.some(q => Math.hypot(q[0]! + o.x - p.x, q[1]! + o.y - p.y) < 10 / cur.current.view.z + 4 && !isErased(o, q[0]! + o.x, q[1]! + o.y))) })
      if (left.length !== cur.current.objs.length) setObjs(left, true)
    }

    const onDown = (e: RPointer<HTMLDivElement>) => {
      pressing(0)
      const onWidget = (e.target as HTMLElement).closest(WIDGET)
      if (!onWidget) root.current!.focus({ preventScroll: true })
      setInserting(false)
      setMenu(null)
      if (e.button === 1 || tool === 'pan' || space.current) { e.preventDefault(); return pan(e) }
      if (e.button !== 0) return
      if (tool === 'shape') {
        setPicking(false)
        const w = toWorld(e.clientX, e.clientY), a: P = [w.x, w.y]
        if (kind === 'free') {
          const first = corners[0]
          // Pointer events don't count clicks, so a double click is worked out here.
          const last = lastCorner.current, twice = corners.length > 0 && e.timeStamp - last.t < 450 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 8
          lastCorner.current = { t: e.timeStamp, x: e.clientX, y: e.clientY }
          if (first && corners.length > 2 && (twice || Math.hypot(first[0] - a[0], first[1] - a[1]) < 13 / cur.current.view.z)) return closeShape()
          return twice ? undefined : setCorners([...corners, a])
        }
        const make = (ev: PointerEvent, id: string): ShapeObj => {
          const b = toWorld(ev.clientX, ev.clientY)
          return { id, type: 'shape', kind, color, ...look, ...spanning(a, [b.x, b.y], ev.shiftKey), ...(kind === 'polygon' ? { sides } : {}), ...(filled ? { fill: true } : {}) }
        }
        return drag(e, 1, (_x, _y, ev) => setLive(make(ev, 'live')), (moved, ev) => {
          setLive(null)
          const o = make(ev, uid())
          if (!moved || (o.w < 8 && o.h < 8)) return
          setRecent(usedColor(color))
          setObjs([...cur.current.objs, o])
        })
      }
      if (tool === 'arrow') {
        setPicking(false)
        const at = (ev: { clientX: number; clientY: number }) => { const p = toWorld(ev.clientX, ev.clientY); return snap([p.x, p.y], cur.current.objs, measured) }
        const a = at(e)
        const make = (b: ReturnType<typeof snap>): ArrowObj => ({ id: 'live', type: 'arrow', x: 0, y: 0, a: a.at, b: b.at, from: a.hold, to: b.hold, color, ...look, ...heads, bend: naturalBend(a.at, b.at, a.hold, b.hold, cur.current.objs) })
        return drag(e, 1, (_x, _y, ev) => setLive(make(at(ev))), (moved, ev) => {
          setLive(null)
          const o = make(at(ev))
          if (!moved || Math.hypot(o.a[0] - o.b[0], o.a[1] - o.b[1]) < 10) return
          setRecent(usedColor(color))
          setObjs([...cur.current.objs, { ...o, id: uid() }])
        })
      }
      if (tool === 'pen' || tool === 'mark') {
        setPicking(false)
        const start = toWorld(e.clientX, e.clientY)
        let s: StrokeObj = { id: uid(), type: 'stroke', x: 0, y: 0, color: inkColor, ...(tool === 'mark' ? { hl: true } : {}), points: [[start.x, start.y, e.pressure]] }
        setLive(s)
        const move = (ev: PointerEvent) => {
          const evs = ev.getCoalescedEvents?.() ?? []
          s = { ...s, points: [...s.points, ...(evs.length ? evs : [ev]).map(q => { const p = toWorld(q.clientX, q.clientY); return [p.x, p.y, q.pressure] })] }
          setLive(s)
        }
        const up = () => {
          for (const n of ['pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(n, n === 'pointermove' ? move : up)
          setLive(null)
          setRecent(usedColor(inkColor))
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
      // Fingers move the board; a mouse or a pen draws a box to pick things.
      if (e.pointerType === 'touch') return pan(e)
      lasso(e)
    }

    const onObject = (e: RPointer, o: Obj) => {
      if (e.button !== 0 || space.current || tool === 'pan' || inking) return
      if (tool === 'erase') { e.stopPropagation(); return remove(o.id) }
      if (tool !== 'select') return
      e.stopPropagation()
      if (!(e.target as HTMLElement).closest(WIDGET)) root.current!.focus({ preventScroll: true })
      setInserting(false)
      if (e.shiftKey && !(e.target as HTMLElement).closest(WIDGET)) {
        const now = many ? group : sel ? [sel] : []
        return choose(now.includes(o.id) ? now.filter(id => id !== o.id) : [...now, o.id])
      }
      pressing(0)
      if (many && group.includes(o.id)) return moveGroup(e, o)
      setSel(o.id)
      drag(e, cur.current.view.z, (dx, dy) => { const now = cur.current.objs.find(q => q.id === o.id); if (now) change({ ...now, x: o.x + dx, y: o.y + dy, ...(now.type === 'arrow' ? { from: undefined, to: undefined } : {}) } as Obj, true) }, moved => {
        if (!moved) return
        commit()
        // Swallow the click that follows a drag so it doesn't also toggle a cell.
        const eat = (ev: MouseEvent) => ev.stopPropagation()
        window.addEventListener('click', eat, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', eat, { capture: true }))
      })
    }

    // Stable, so drawing or erasing one stroke doesn't redraw the others.
    const onInk = useRef<(e: RPointer, s: InkObj) => void>(() => {})
    onInk.current = (e, s) => {
      if (tool !== 'select') return
      const p = local(s, toWorld(e.clientX, e.clientY))
      if (s.type !== 'stroke' || !isErased(s, p.x, p.y)) onObject(e, s)
    }
    const inkDown = useCallback((e: RPointer, s: InkObj) => onInk.current(e, s), [])

    /** Everything that can be put on the board; used by the + button and the right-click menu. */
    const items = (at?: { x: number; y: number }, middle = false): Item[] => {
      const put = (o: Obj) => {
        if (!at) return insert(o)
        const b = box(o), m = middle ? 0.5 : 0
        add({ ...o, x: Math.round(o.x + at.x - b.x - b.w * m), y: Math.round(o.y + at.y - b.y - b.h * m) })
        setTool('select')
      }
      return [
        ...INSERT.map(([label, icon, make]): Item => ({ label, icon, run: () => { const o = make(at ?? center()); put(o.type === 'array' && o.str ? { ...o, name: freeName(cur.current.objs.flatMap(q => (q.type === 'array' ? [q.name] : []))) } : o) } })),
        { label: 'Note', icon: 'text', run: () => put({ id: uid(), ...(at ?? center()), type: 'text', text: '' }) },
        { label: 'Code', icon: 'code', run: () => addCode(at && middle ? { x: Math.round(at.x - 280), y: Math.round(at.y - 220) } : at) },
        { label: 'Picture', icon: 'image', run: () => choosePicture(at && (middle ? at : { x: at.x + 200, y: at.y + 150 })) },
      ]
    }
    /** Click to add in a free spot, or drag out of the dock to choose the spot. */
    // Notes are left out: the Text tool beside them does the same.
    const adds = (more: boolean) => items().filter(i => i.label !== 'Note' && MORE.includes(i.label) === more).map(i => (
      <Orb key={i.label} icon={i.icon} label={i.label} hint={i.label === 'Code' ? 'C' : undefined} text tint onClick={() => { i.run(); setInserting(false) }}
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
    /** Double-click a figure or arrow, or anywhere inside an empty figure, to type in it. */
    const onDouble = (e: React.MouseEvent) => {
      const t = e.target as HTMLElement
      if (tool !== 'select' || t.closest(`${WIDGET}, .obj, .glass, .objbar, .menu, button`)) return
      const id = t.closest('.grip') ? sel : t.closest<HTMLElement>('[data-id]')?.dataset.id, p = toWorld(e.clientX, e.clientY)
      const o = id ? objs.find(q => q.id === id) : drawOrder(objs).reverse().find(q => { const l = local(q, p); return q.type === 'shape' && !q.locked && contains(q, l.x, l.y) })
      if (o?.type === 'shape' || o?.type === 'arrow') write(o.id)
    }
    const onMenu = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest(WIDGET)) return
      e.preventDefault()
      const r = root.current!.getBoundingClientRect()
      setInserting(false)
      setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, on: under(e) })
    }
    /** What was right-clicked. Locked things ignore the mouse, so those are found by position. */
    const under = (e: React.MouseEvent): string | undefined => {
      const w = toWorld(e.clientX, e.clientY), id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
      // The topmost of the two wins, so a locked thing lying on another can still be unlocked.
      return drawOrder(cur.current.objs).reverse().find(o => {
        const p = local(o, w)
        if (o.type === 'stroke' && isErased(o, p.x, p.y)) return false
        if (!o.locked) return o.id === id
        if (o.type === 'arrow') return nearArrow(o, p.x, p.y, 9)
        if (o.type === 'shape') return touches(o, p.x, p.y, 9)
        if (o.type === 'stroke') return o.points.some(q => Math.hypot(q[0]! + o.x - p.x, q[1]! + o.y - p.y) < (o.hl ? MARK : 9))
        const b = measured(o)
        return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
      })?.id
    }
    /** An answer from the calculator: a list becomes an array, anything else a note. */
    const putAnswer = (what: string, value: string) => {
      const list = /^-?\d+( -?\d+)+$/.test(value) ? value.split(' ') : []
      // Answers go one under the other, as long as the last one is still there.
      const last = cur.current.objs.find(o => o.id === lastAnswer.current), b = last && measured(last), at = b ? { x: b.x, y: Math.ceil(b.y + Math.max(b.h, box(last).h) + 41) } : center(), id = uid()
      lastAnswer.current = id
      insert(list.length && list.length <= 120 ? { id, ...at, type: 'array', name: 'a', str: false, cells: list, pointers: [], marks: [] } : { id, ...at, type: 'text', text: `${what} = ${value}`.replace(': =', ':') })
    }
    const actions = (o: Obj): Item[] => [
      ...(o.locked ? [] : [
        { label: 'Bring to front', icon: 'front', run: () => change({ ...o, lift: Math.max(0, ...lifts()) + 1 }) },
        { label: 'Send to back', icon: 'back', run: () => change({ ...o, lift: Math.min(0, ...lifts()) - 1 }) },
        { label: 'Duplicate', icon: 'copy', run: () => copy(o) },
      ] satisfies Item[]),
      // Locking a code block would also stop you from running it.
      ...(o.type === 'code' ? [] : [{ label: o.locked ? 'Unlock' : 'Lock', icon: o.locked ? 'unlock' : 'lock', run: () => { change({ ...o, locked: !o.locked || undefined }); setSel(null) } }] satisfies Item[]),
      ...(o.locked ? [] : [{ label: 'Delete', icon: 'trash', run: () => remove(o.id) }] satisfies Item[]),
    ]
    // Neighbouring ink shares one drawing surface; highlights need their own, because they are blended.
    const layers: (Exclude<Obj, InkObj> | InkObj[])[] = []
    for (const o of drawOrder(live ? [...objs, live] : objs)) {
      const top = layers.at(-1)
      if (!isInk(o)) layers.push(o)
      else if (Array.isArray(top) && isMark(top[0]!) === isMark(o)) top.push(o)
      else layers.push([o])
    }
    /** Corner handles: free polygons move one corner, the rest resize from the opposite one. Shift keeps it even. */
    const stretch = (o: ShapeObj, i: number) => (e: RPointer) => {
      if (e.button !== 0) return
      e.stopPropagation()
      const pts = cornersOf(o).map(([x, y]): P => [x + o.x, y + o.y])
      const far: P = [o.x + (i === 0 || i === 3 ? o.w : 0), o.y + (i < 2 ? o.h : 0)]
      drag(e, 1, (_x, _y, ev) => {
        const w = local(o, toWorld(ev.clientX, ev.clientY)), p: P = [w.x, w.y]
        change({ ...o, ...(o.kind === 'free' ? fromCorners(pts.map((q, k) => (k === i ? p : q))) : spanning(far, p, ev.shiftKey)) }, true)
      }, moved => { if (moved) commit() })
    }
    const grab = (o: ArrowObj, end: 'a' | 'b' | 'mid') => (e: RPointer) => {
      if (e.button !== 0) return
      e.stopPropagation()
      drag(e, 1, (_x, _y, ev) => {
        const w = toWorld(ev.clientX, ev.clientY), p: P = [w.x, w.y]
        const now = cur.current.objs.find((q): q is ArrowObj => q.id === o.id && q.type === 'arrow')
        if (!now) return
        if (end === 'mid') return change({ ...now, bend: bendTo(now, p) }, true)
        const s = snap(p, cur.current.objs, measured), at: P = [s.at[0] - now.x, s.at[1] - now.y]
        change(end === 'a' ? { ...now, a: at, from: s.hold } : { ...now, b: at, to: s.hold }, true)
      }, moved => { if (moved) commit() })
    }
    const bar = selected && shown(selected)
    const testable = canMakeTest && objs.some(o => !isInk(o) && o.type !== 'text' && o.type !== 'code' && !isStructure(o))
    /** The tools of what is picked go where they don't cover it: below or above, beside, or else along the top of the board. */
    const clear = (): { left: number; top: number; maxWidth?: number; short?: boolean } | null => {
      if (!bar || !selected) return null
      const W = root.current?.clientWidth ?? 900, H = root.current?.clientHeight ?? 600
      const l = bar.x * view.z + view.x, r = l + bar.w * view.z, t = bar.y * view.z + view.y, b = t + bar.h * view.z
      const known = barSize.id === selected.id, wide = Math.min(W - 24, 620, known ? barSize.w : 620), left = Math.max(12, Math.min(l, W - 12 - wide)), tall = known ? barSize.h : isInk(selected) ? 40 : W < 900 ? 130 : 100
      // Below an arrow there are no buttons to stay clear of. A grid has its column numbers on top.
      const under = b + (selected.type === 'arrow' ? 16 : 60), over = t - (selected.type === 'grid' ? 26 : 12) - tall
      const below = under + tall <= H - 92 ? { left, top: Math.max(62, under) } : null, above = over >= 62 ? { left, top: over } : null
      // An arrow that hangs down has its tools below it, so they don't cover what it connects.
      const lower = isStructure(selected) || selected.type === 'graph' || (selected.type === 'arrow' && curveOf(selected).mid[1] > Math.max(selected.a[1], selected.b[1]))
      // Of the two sides, the one where the tools cover fewer other things; when it's a tie, the usual one.
      const covered = (at: { left: number; top: number }) => objs.filter(o => {
        if (o.id === selected.id || isInk(o)) return false
        const q = shown(o), x = q.x * view.z + view.x, y = q.y * view.z + view.y
        return x < at.left + wide && at.left < x + q.w * view.z && y < at.top + tall && at.top < y + q.h * view.z
      }).length
      const sides = (lower ? [below, above] : [above, below]).filter(s => s !== null)
      if (sides.length) return sides.reduce((a, s) => (covered(s) < covered(a) ? s : a))
      if (W - r >= 300) return { left: r + 16, top: Math.max(62, t), maxWidth: W - r - 28 }
      if (l >= 300) return { left: 12, top: Math.max(62, t), maxWidth: l - 28 }
      return { left: 200, top: 10, maxWidth: W - 212 - (testable ? 130 : 0), short: true }
    }
    const spot = clear()
    /** The frame with handles, around the one picked thing or around a group. Arrows have their own handles, and code blocks their header. */
    const framed = tool === 'select' && !many && selected && selected.type !== 'arrow' && selected.type !== 'code' ? selected : null
    const frame = tool !== 'select' ? null : many ? { b: bounds(grouped, shown)!, rot: 0, s: 1 } : framed ? { b: measured(framed), rot: framed.rot ?? 0, s: framed.scale ?? 1 } : null
    const moveOne = (e: RPointer, o: Obj) => drag(e, cur.current.view.z, (dx, dy) => {
      const now = cur.current.objs.find(q => q.id === o.id)
      if (now) change({ ...now, x: o.x + dx, y: o.y + dy } as Obj, true)
    }, moved => { if (moved) commit() })
    const frameDrag = (e: RPointer, what: 'move' | 'turn' | number) => {
      if (e.button !== 0 || !frame) return
      e.stopPropagation()
      e.preventDefault()
      root.current!.focus({ preventScroll: true })
      pressing(0)
      if (what === 'move') return many ? moveGroup(e) : framed && moveOne(e, framed)
      const base = many ? grouped : [framed!], { b, rot, s: grown } = frame
      const t = { c: [b.x + b.w / 2, b.y + b.h / 2] as P, rot, s: grown }
      const apply = (f: (o: Obj) => Obj) => { const by = new Map(base.map(o => [o.id, f(o)])); setObjs(cur.current.objs.map(q => by.get(q.id) ?? q), true) }
      if (what === 'turn') {
        const s0 = toWorld(e.clientX, e.clientY), a0 = Math.atan2(s0.y - t.c[1], s0.x - t.c[0])
        return drag(e, 1, (_x, _y, ev) => {
          const p = toWorld(ev.clientX, ev.clientY), goal = rot + ((Math.atan2(p.y - t.c[1], p.x - t.c[0]) - a0) * 180) / Math.PI
          // Shift turns in steps of 15°; otherwise it settles on square angles when close to them.
          const near = Math.round(goal / 90) * 90, to = ev.shiftKey ? Math.round(goal / 15) * 15 : Math.abs(goal - near) < 4 ? near : goal
          setAngle(Math.round(tidyAngle(to)))
          apply(o => rotateAbout(o, t.c, to - rot, measured))
        }, moved => { setAngle(null); if (moved) commit() })
      }
      const i = what, corner = (k: number): P => [k === 1 || k === 2 ? b.x + b.w : b.x, k >= 2 ? b.y + b.h : b.y]
      const A = fromLocal(t, corner((i + 2) % 4)), C = fromLocal(t, corner(i)), D = [C[0] - A[0], C[1] - A[1]], dd = D[0]! ** 2 + D[1]! ** 2 || 1
      drag(e, 1, (_x, _y, ev) => {
        const w = toWorld(ev.clientX, ev.clientY)
        // A figure stretches freely, like when it was drawn; everything else keeps its proportions.
        if (!many && framed?.type === 'shape') return apply(o => stretchShape(o as ShapeObj, i, [w.x, w.y], ev.shiftKey))
        const k = Math.max(0.05, ((w.x - A[0]) * D[0]! + (w.y - A[1]) * D[1]!) / dd)
        apply(o => scaleAbout(o, A, k, measured))
      }, moved => { if (moved) commit() })
    }
    const straighten = () => { if (framed?.rot) change({ ...framed, rot: undefined } as Obj) }
    const groupBox = (() => {
      if (!many) return null
      const b = bounds(grouped, shown)!, pad = 10 / view.z
      return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }
    })()
    const menuOn = menu?.on ? objs.find(o => o.id === menu.on) : undefined
    return (
      <div ref={root} className={`board tool-${tool}`} tabIndex={0} aria-label="Whiteboard" onPointerDown={onDown} onKeyDown={onKey} onPaste={onPaste} onContextMenu={onMenu} onDoubleClick={onDouble}
        onDragOver={e => { const t = e.dataTransfer.types; if (t.includes('Files') || t.includes('text/uri-list')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }} onDrop={onDrop}
        onPointerMove={e => {
          if (corners.length) { const w = toWorld(e.clientX, e.clientY); setLive(freeShape([...corners, [w.x, w.y]], 'live')) }
          if (tool === 'rub' && ring.current) { const r = root.current!.getBoundingClientRect(); ring.current.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px` } }}
        onPointerLeave={() => { if (ring.current) ring.current.style.translate = '-999px 0' }}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${28 * view.z}px ${28 * view.z}px` }}>
        <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {groupBox && (
            // Under everything, so the gaps between the things in it can be grabbed to move them all.
            <div className="group-box" style={{ left: groupBox.x, top: groupBox.y, width: groupBox.w, height: groupBox.h, borderWidth: 1.5 / view.z, borderRadius: 10 / view.z }}
              onPointerDown={e => { if (e.button === 0 && tool === 'select' && !space.current) { e.stopPropagation(); root.current!.focus({ preventScroll: true }); moveGroup(e) } }} />
          )}
          {layers.map(o => {
            if (Array.isArray(o)) return (
              <svg key={`ink-${o[0]!.id}`} className={`ink${isMark(o[0]!) ? ' marks' : ''}`} width={1} height={1} overflow="visible">
                {o.map(s => { const t = turnOf(s), b = born.has(s.id); const el = (s.type === 'shape' ? <Figure key={s.id} o={s} selected={picked(s.id)} typing={typing === s.id} onDown={inkDown} /> : s.type === 'arrow' ? <Arrow key={s.id} o={s} selected={picked(s.id)} typing={typing === s.id} onDown={inkDown} born={b} /> : <Ink key={s.id} s={s} selected={picked(s.id)} live={s === live} onDown={inkDown} />); return t || b ? <g key={s.id} className={b ? 'ink-born' : undefined} transform={t ? turnSvg(t) : undefined}>{el}</g> : el })}
              </svg>
            )
            const t = o.type === 'code' ? null : turnOf(o, measured)
            const where = { left: o.x, top: o.y, ...(t ? { transform: `rotate(${t.rot}deg) scale(${t.s})`, transformOrigin: `${t.c[0] - o.x}px ${t.c[1] - o.y}px` } : {}) }
            if (o.type === 'code') return (
              <div key={o.id} data-id={o.id} className={`obj${picked(o.id) ? ' sel' : ''}${o.locked ? ' locked' : ''}${born.has(o.id) ? ' born' : ''}`} style={{ left: o.x, top: o.y }} onPointerDown={e => onObject(e, o)}>
                <CodeBlock o={o} objs={objs} picked={sel} put={putAll} tools={tools} tool={tool} zoom={view.z} change={change} commit={() => { if (gesture.current) commit() }} remove={() => remove(o.id)} select={() => setSel(o.id)} start={stepping.id === o.id ? stepping.n : undefined} started={() => setStepping(s => ({ ...s, id: '' }))} />
              </div>
            )
            if (o.type === 'image') return (
              <div key={o.id} data-id={o.id} className={`obj picture${picked(o.id) ? ' sel' : ''}${o.locked ? ' locked' : ''}${born.has(o.id) ? ' born' : ''}`} style={{ ...where, width: o.w, height: o.h }} onPointerDown={e => onObject(e, o)}>
                {o.src ? <img src={o.src} alt="" draggable={false} /> : <span className="picture-gone">Picture</span>}
              </div>
            )
            const p = { tool, zoom: view.z * (o.scale ?? 1), change, commit, remove: () => remove(o.id), select: () => { setSel(o.id); root.current!.focus({ preventScroll: true }) } }
            return (
              <div key={o.id} data-id={o.id} className={`obj${picked(o.id) ? ' sel' : ''}${o.locked ? ' locked' : ''}${born.has(o.id) ? ' born' : ''}${hinted === o.id ? ' pointed' : ''}`} style={where} onPointerDownCapture={() => pressing(o.rot ?? 0)} onPointerDown={e => onObject(e, o)}>
                {o.type === 'array' ? <ArrayView o={o} {...p} /> : o.type === 'grid' ? <GridView o={o} {...p} /> : o.type === 'graph' ? <GraphView o={o} {...p} /> :
                  isStructure(o) ? <StructureView o={o} {...p} selected={sel === o.id} /> : o.type === 'vars' ? <VarsView o={o} {...p} /> : <TextView o={o} {...p} />}
              </div>
            )
          })}
          {/* Just removed: drawn once more, fading, and out of the way of the pointer. */}
          {ghosts.map(o => {
            const none = () => {}
            if (isInk(o)) {
              const t = turnOf(o)
              const el = o.type === 'shape' ? <Figure o={o} selected={false} typing={false} onDown={none} /> : o.type === 'arrow' ? <Arrow o={o} selected={false} typing={false} onDown={none} /> : <Ink s={o} selected={false} live={false} onDown={none} />
              return <svg key={`ghost-${o.id}`} className={`ink ghost${isMark(o) ? ' marks' : ''}`} width={1} height={1} overflow="visible" aria-hidden="true">{t ? <g transform={turnSvg(t)}>{el}</g> : el}</svg>
            }
            const t = turnOf(o, measured)
            const where = { left: o.x, top: o.y, ...(t ? { transform: `rotate(${t.rot}deg) scale(${t.s})`, transformOrigin: `${t.c[0] - o.x}px ${t.c[1] - o.y}px` } : {}) }
            if (o.type === 'image') return <div key={`ghost-${o.id}`} className="obj picture ghost" style={{ ...where, width: o.w, height: o.h }} aria-hidden="true">{o.src && <img src={o.src} alt="" draggable={false} />}</div>
            if (o.type === 'code') return null
            const p = { tool, zoom: view.z * (o.scale ?? 1), change: none, commit: none, remove: none, select: none }
            return (
              <div key={`ghost-${o.id}`} className="obj ghost" style={where} aria-hidden="true">
                {o.type === 'array' ? <ArrayView o={o} {...p} /> : o.type === 'grid' ? <GridView o={o} {...p} /> : o.type === 'graph' ? <GraphView o={o} {...p} /> :
                  isStructure(o) ? <StructureView o={o} {...p} selected={false} /> : o.type === 'vars' ? <VarsView o={o} {...p} /> : <TextView o={o} {...p} />}
              </div>
            )
          })}
          {inked?.type === 'shape' && inked.kind === 'free' && (
            <svg className="ink" width={1} height={1} overflow="visible">
              <g transform={turnSvg(turnOf(inked))}><g transform={`translate(${inked.x} ${inked.y})`}>
                {(inked.kind === 'free' ? cornersOf(inked) : []).map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={6.5 / view.z} className="grip" onPointerDown={stretch(inked, i)} />)}
              </g></g>
            </svg>
          )}
          {corners.length > 0 && (
            <svg className="ink" width={1} height={1} overflow="visible">{corners.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={(i ? 4.5 : 7) / view.z} className={`grip${i ? ' mid' : ''}`} style={{ pointerEvents: 'none' }} />)}</svg>
          )}
          {inked?.type === 'arrow' && (
            <svg className="ink" width={1} height={1} overflow="visible">
              <g transform={`translate(${inked.x} ${inked.y})`}>
                {([['a', curveOf(inked).start, 'Start of the arrow'], ['mid', curveOf(inked).at(bendAt(inked)), 'Drag to bend'], ['b', curveOf(inked).end, 'End of the arrow']] as const).map(([k, p, label]) => <circle key={k} cx={p[0]} cy={p[1]} r={(k === 'mid' ? 6 : 7) / view.z} className={`grip ${k}`} onPointerDown={grab(inked, k)}><title>{label}</title></circle>)}
              </g>
            </svg>
          )}
          {written && <LabelEditor key={written.id} o={written} done={text => wrote(written.id, text)} />}
        </div>

        {tool === 'select' && selected && spot && selected.type !== 'text' && selected.type !== 'code' && selected.type !== 'image' && (
          <div ref={barBox} className="objbar-at" data-tight={spot.maxWidth ? true : undefined} style={{ left: spot.left, top: spot.top, ...(spot.maxWidth ? { maxWidth: spot.maxWidth } : {}) }}>
            {isStructure(selected) ? <StructureBar key={selected.id} o={selected} change={change} commit={() => { if (gesture.current) commit() }} remove={() => remove(selected.id)} short={spot.short} />
              : <ObjectBar o={selected} strings={selected.type === 'array' && selected.str ? otherStrings(objs, selected.id) : []} point={setHinted} change={change} commit={() => { if (gesture.current) commit() }} remove={() => remove(selected.id)} add={(...made) => {
                const put: Obj[] = []
                for (const o of made) put.push(placeBelow(o, [...cur.current.objs, ...put]))
                add(...put)
                reveal(put.at(-1)!)
              }} write={() => write(selected.id)} short={spot.short} />}
          </div>
        )}

        {corners.length > 2 && (
          // Beside the first corner, on the side away from the shape.
          <button type="button" className="finish-at primary" title="Or click the first corner, or double-click the last one" onPointerDown={e => e.stopPropagation()} onClick={() => { closeShape(); root.current!.focus({ preventScroll: true }) }}
            style={{ left: corners[0]![0] * view.z + view.x, top: corners[0]![1] * view.z + view.y + (corners[0]![1] * corners.length > corners.reduce((s, c) => s + c[1], 0) ? 36 : -36) }}>Finish <kbd>Enter</kbd></button>
        )}

        {!objs.length && !live && (
          <div className="board-empty">
            <p>Think here.</p>
            <span>Draw, or add an array, a graph or a picture with + in the dock. Pasting works too.</span>
          </div>
        )}

        <input ref={filePicker} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={e => {
          const files = [...e.target.files ?? []], at = pickAt.current
          e.target.value = ''
          files.forEach((f, i) => void addPicture(upload(f), at && { x: at.x + i * 40, y: at.y + i * 40 }))
        }} />
        {band && <div className="band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
        {frame && (() => {
          const { b, rot, s: grown } = frame, z = view.z, pad = 6
          return (
            <div className={`frame${many ? ' many' : ''}`} style={{ left: (b.x + b.w / 2) * z + view.x, top: (b.y + b.h / 2) * z + view.y, width: b.w * grown * z + pad * 2, height: b.h * grown * z + pad * 2, transform: `translate(-50%, -50%) rotate(${rot}deg)` }}>
              {['n', 'e', 's', 'w'].map(side => <i key={side} className={`frame-edge ${side}`} onPointerDown={e => frameDrag(e, 'move')} />)}
              {[0, 1, 2, 3].map(k => <i key={k} className={`frame-corner c${k}`} title={framed?.type === 'shape' ? 'Drag to resize. Shift keeps the proportions' : 'Drag to resize'} onPointerDown={e => frameDrag(e, k)} />)}
              <div className="frame-tools" onPointerDown={e => e.stopPropagation()}>
                <button type="button" aria-label="Move" title="Drag to move" onPointerDown={e => frameDrag(e, 'move')}><Icon name="pan" size={15} /></button>
                <button type="button" aria-label="Turn" title={framed ? 'Drag to turn. Shift turns in steps of 15°. Double-click to straighten' : 'Drag to turn. Shift turns in steps of 15°'} onPointerDown={e => frameDrag(e, 'turn')} onDoubleClick={straighten}><Icon name="rotate" size={15} /></button>
              </div>
              {angle !== null && <span className="frame-angle" style={{ transform: `rotate(${-rot}deg)` }}>{angle}°</span>}
            </div>
          )
        })()}
        {groupBox && tool === 'select' && (
          <div className="group-bar" style={{ left: Math.max(12, groupBox.x * view.z + view.x), top: Math.max(62, groupBox.y * view.z + view.y - 46) }} onPointerDown={e => e.stopPropagation()}>
            <span>{grouped.length} picked</span>
            <button type="button" title="Duplicate (Ctrl D)" onClick={() => copyAll(grouped)}><Icon name="copy" size={15} />Duplicate</button>
            <button type="button" title="Delete (Delete)" onClick={() => removeAll(grouped.map(o => o.id))}><Icon name="trash" size={15} />Delete</button>
          </div>
        )}
        {tool === 'rub' && <div ref={ring} className="ring" style={{ width: size, height: size, margin: -size / 2 }} />}
        {menu && <ContextMenu at={menu} label={menu.on ? 'Object' : 'Insert'} items={menuOn ? actions(menuOn) : [...items(toWorld(menu.x + root.current!.getBoundingClientRect().left, menu.y + root.current!.getBoundingClientRect().top)), { label: 'Calculator', icon: 'calculator', apart: true, run: () => setCalculating(true) }]} close={back => { setMenu(null); if (back) root.current!.focus({ preventScroll: true }) }} />}

        <div className="board-dock">
          {(inking || inked) && picking && <ColorPicker key={inked?.id ?? tool} value={custom ? shownColor : getComputedHex(shownColor)} onChange={setColor} />}
          {tool === 'shape' && (
            <Dock label="Figures" className="options figures">
              {KINDS.map(k => <button key={k} type="button" className={`pill${kind === k ? ' on' : ''}`} aria-label={KIND_NAME[k]} aria-pressed={kind === k} title={KIND_NAME[k]} onClick={() => setKind(k)}><Icon name={k} size={19} /></button>)}
              <i />
              {kind === 'polygon' && <span className="steps"><button type="button" className="pill" aria-label="Fewer sides" disabled={sides <= SIDES.min} onClick={() => setSides(sides - 1)}>−</button>{sides} sides<button type="button" className="pill" aria-label="More sides" disabled={sides >= SIDES.max} onClick={() => setSides(sides + 1)}>+</button></span>}
              {kind === 'free' && <span className="steps">{corners.length > 2 ? <button type="button" className="pill on" onClick={closeShape}>Finish</button> : 'Click each corner'}</span>}
              <button type="button" className={`pill${filled ? ' on' : ''}`} aria-pressed={filled} onClick={() => setFilled(!filled)}>Fill</button>
            </Dock>
          )}
          {(tool === 'arrow' || pointed) && (
            <Dock label="Arrow heads" className="options figures">
              {ENDS.map(([label, v, d]) => <Choice key={label} label={label} d={d} on={shownHeads.head === v} pick={() => rehead({ head: v })} />)}
              {shownHeads.head !== 'none' && <><i />{TIPS.map(([label, v, d]) => <Choice key={label} label={label} d={d} fill={v !== 'open'} on={shownHeads.tip === v} pick={() => rehead({ tip: v })} />)}</>}
            </Dock>
          )}
          {(inking || inked) && (
            <Dock label="Colours" className="options">
              {(tool === 'pen' || tool === 'mark') && <>
                <button type="button" className={`pill${tool === 'pen' ? ' on' : ''}`} aria-pressed={tool === 'pen'} title="Write and draw (P)" onClick={() => setTool('pen')}>Pen</button>
                <button type="button" className={`pill${tool === 'mark' ? ' on' : ''}`} aria-pressed={tool === 'mark'} title="Mark things without covering them (P)" onClick={() => setTool('mark')}>Highlighter</button>
                <i />
              </>}
              {PENS.map((c, k) => <Paint key={c} c={c} mark={marking} label={`Pen colour ${k + 1}`} on={c === shownColor} pick={() => setColor(c)} />)}
              <i />
              <div className="dock-set recent">{recent.map(c => <Paint key={c} c={c} mark={marking} label={`Your colour ${c}`} on={c === shownColor} pick={() => setColor(c)} />)}</div>
              <button type="button" className={`orb paint any${custom && !recent.includes(shownColor) ? ' on' : ''}`} style={{ '--c': custom ? penColor(shownColor) : 'transparent' } as React.CSSProperties} aria-label="Choose any colour" title="Choose any colour" aria-expanded={picking} onClick={() => setPicking(!picking)}><span className="orb-face" /></button>
              {(tool === 'arrow' || tool === 'shape' || lined) && <>
                <i />
                <div className="looks">
                  {LINES.map(([label, v, d]) => <Choice key={label} label={label} d={d} on={shownLook.line === v} pick={() => restyle({ line: v })} />)}
                  <Choice label="Thick" d="M4 12h20" width={6} on={!!shownLook.thick} pick={() => restyle({ thick: !shownLook.thick || undefined })} />
                </div>
              </>}
            </Dock>
          )}
          {erasing && (
            <Dock label="Eraser options" className="options">
              <button type="button" className={`pill${tool === 'rub' ? ' on' : ''}`} aria-pressed={tool === 'rub'} title="Rub out parts of drawings (E)" onClick={() => setTool('rub')}>Part</button>
              <button type="button" className={`pill${tool === 'erase' ? ' on' : ''}`} aria-pressed={tool === 'erase'} title="Delete whatever you click (E)" onClick={() => setTool('erase')}>Whole</button>
              {tool === 'rub' && <input className="eraser-size" type="range" min={6} max={160} value={size} aria-label="Eraser size" title={`Size ${size}. Use [ and ]`} onChange={e => setSize(e.target.valueAsNumber)} />}
            </Dock>
          )}
          {inserting && <Dock label="Add to the board" className="options tray" grow={0.16}><div className="tray-row">{adds(false)}</div><div className="tray-row">{adds(true)}</div></Dock>}
          <Dock label="Whiteboard tools">
            {TOOLS.map(([t, label, key]) => <Orb key={t} icon={ICON_OF[t]} label={label} hint={key} on={tool === t || (t === 'rub' && erasing) || (t === 'pen' && tool === 'mark')} onClick={() => setTool(t)} />)}
            <i />
            <Orb icon="plus" label="Add to the board" tint expanded={inserting} onClick={() => setInserting(!inserting)} />
            <i />
            <Orb icon="calculator" label="Calculator" hint="=" on={calculating} onClick={() => setCalculating(!calculating)} />
            <Orb icon="undo" label="Undo" hint="Ctrl Z" disabled={!past.current.length} onClick={() => undo(true)} />
            <Orb icon="redo" label="Redo" hint="Ctrl Shift Z" disabled={!future.current.length} onClick={() => undo(false)} />
          </Dock>
        </div>
        {ghost && <div className="ghost" style={{ translate: `${ghost.x}px ${ghost.y}px` }}><Icon name={ghost.icon} size={24} /></div>}

        {calculating && <Calculator onPut={putAnswer} onClose={() => { setCalculating(false); root.current!.focus({ preventScroll: true }) }} />}

        <Glass className="board-view" onPointerDown={e => e.stopPropagation()}>
          <div className="view-row">
            <button aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2)}>−</button>
            <button title="Back to 100%" aria-label={`Zoom ${Math.round(view.z * 100)}%. Back to 100%`} onClick={() => zoomAt(1 / view.z)}>{Math.round(view.z * 100)}%</button>
            <button aria-label="Zoom in" onClick={() => zoomAt(1.2)}>+</button>
            <button className="fit" title="Zoom to fit (F)" disabled={!objs.length} onClick={() => fit(cur.current.objs)}><Icon name="fit" size={16} />Fit</button>
          </div>
        </Glass>
        {testable && <button className="make-test" onPointerDown={e => e.stopPropagation()} onClick={onMakeTest}>Add board as test</button>}
      </div>
    )
  },
)
