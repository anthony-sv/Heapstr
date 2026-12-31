import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as RPointer } from 'react'
import { CELL, R } from './model.ts'
import type { Obj } from './model.ts'
import { Cell, drag } from './objects.tsx'
import type { Tool } from './objects.tsx'
import { compress, dropPoint, dsuFacts, forest, hullOf, isInt, join, lineAcross, MAX_LEAVES, OPS, pathOf, PLANE, pointFacts, ROW, toggleEdge, treeOf, UNIT } from './structures.ts'
import type { DsuObj, PointsObj, SegObj, Structure, XY } from './structures.ts'
import { FlowView, MaskView, moreTools, TrieView } from './MoreStructures.tsx'
import { SetView, setTools } from './Sets.tsx'
import { PlotView, plotTools } from './Plots.tsx'
import { SeqView, seqTools } from './Seqs.tsx'
import './structures.css'

export type ViewProps<T> = {
  o: T; tool: Tool; zoom: number
  /** it was already selected, so a click means something inside it */
  selected: boolean
  change: (next: T, transient?: boolean) => void; commit: () => void; select: () => void
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The entries that just changed, for a moment, so an edit can be followed to everything it touched. */
function useFresh(values: Record<string, string>): Set<string> {
  const was = useRef(values)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const sig = JSON.stringify(values)
  useEffect(() => {
    const old = was.current
    was.current = values
    const now = Object.keys(values).filter(k => k in old && old[k] !== values[k])
    if (!now.length) return
    setFresh(new Set(now))
    const t = setTimeout(() => setFresh(new Set()), 1100)
    return () => clearTimeout(t)
  }, [sig])
  return fresh
}

function TreeView({ o, tool, zoom, change, commit, select }: ViewProps<SegObj>) {
  const t = treeOf(o), n = o.cells.length, base = o.base ?? 1, top = t.rows * ROW
  // Named after the kind of tree, so switching to another one doesn't count as an edit.
  const key = (id: number) => `${o.op}${o.fenwick ? ' fenwick' : ''} ${n} ${id}`
  const fresh = useFresh(Object.fromEntries(t.bars.map(b => [key(b.id), b.value])))
  const range = (l: number, r: number, transient?: boolean) => change({ ...o, q: [Math.min(l, r), Math.max(l, r)] }, transient)
  const toggle = (l: number, r: number) => (o.q && o.q[0] === l && o.q[1] === r ? change({ ...o, q: undefined }) : range(l, r))
  const onLeaf = (e: RPointer, i: number) => {
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    select()
    const twice = e.detail > 1
    drag(e, zoom, dx => range(i, clamp(i + Math.round(dx / CELL), 0, n - 1), true), moved => { if (moved) commit(); else if (!twice) toggle(i, i) })
  }
  const leaf = new Map(t.bars.filter(b => b.leaf).map(b => [b.l, b]))
  const edit = (i: number, v: string) => { if (isInt(v)) change({ ...o, cells: o.cells.map((c, j) => (j === i ? v : c)) }) }
  return (
    <div className="seg" style={{ width: n * CELL + 1, height: top + CELL + 22 + (o.q ? 34 : 0) }}>
      <span className="side-name" style={{ top: 0, height: 33 }}>{o.op}</span>
      {t.bars.map(b => {
        const wide = (b.r - b.l + 1) * CELL
        if (b.leaf) {
          // A leaf that ends early hangs on a line down from its parent.
          const level = Math.floor(Math.log2(b.id)), gap = t.rows - level
          return gap > 0 ? <div key={b.id} className="seg-stem" style={{ left: b.l * CELL + CELL / 2, top: level * ROW - 7, height: gap * ROW + 7 }} /> : null
        }
        return (
          <div key={b.id} className={`seg-bar${b.use ? ` ${b.use}` : ''}${fresh.has(key(b.id)) ? ' fresh' : ''}${wide < 80 ? ' narrow' : ''}`} style={{ left: b.l * CELL + 3, top: b.row * ROW, width: wide - 5 }} data-long={b.value.length * 9.2 > wide - 12 || undefined}
            title={`Node ${b.id} covers ${b.l + base} to ${b.r + base}: ${b.value}`} onClick={() => tool === 'select' && toggle(b.l, b.r)}><i>{b.id}</i>{b.value}</div>
        )
      })}
      <div className="seg-leaves" style={{ top }}>
        {o.cells.map((c, i) => {
          const b = leaf.get(i), inside = o.q && i >= o.q[0] && i <= o.q[1]
          return (
            <div key={i} className={`slot${b?.use === 'take' ? ' take' : inside ? ' within' : ''}`} onPointerDown={e => onLeaf(e, i)}>
              <Cell className={`cell${b && fresh.has(key(b.id)) ? ' fresh' : ''}`} value={c} label={`Cell ${i + base}`} onCommit={v => edit(i, v)} />
              <span className="idx">{i + base}</span>
            </div>
          )
        })}
      </div>
      {o.q && <div className="seg-result" style={{ top: top + CELL + 28 }}>{o.op}({o.q[0] + base}..{o.q[1] + base}) = {t.result}<span>{t.used} {t.used === 1 ? 'node' : 'nodes'} used</span></div>}
    </div>
  )
}

function DsuView({ o, tool, zoom, change, select }: ViewProps<DsuObj>) {
  const [pull, setPull] = useState<{ from: number; to?: number; x: number; y: number } | null>(null)
  const { at, table, w } = forest(o)
  const fresh = useFresh(Object.fromEntries([...o.parent.map((p, i) => [`p${i}`, String(p)]), ...o.size.map((s, i) => [`s${i}`, String(s)])]))
  const path = new Set(o.pick ? pathOf(o.parent, o.pick) : [])
  const onNode = (e: RPointer, id: number) => {
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    select()
    const a = at[id - 1]!
    let target: number | undefined
    drag(e, zoom, (dx, dy) => {
      const x = a.x + dx, y = a.y + dy, k = at.findIndex((p, i) => i !== id - 1 && Math.hypot(p.x - x, p.y - y) < R * 1.4)
      target = k < 0 ? undefined : k + 1
      setPull({ from: id, to: target, x, y })
    }, moved => {
      setPull(null)
      if (!moved) return change({ ...o, pick: o.pick === id ? undefined : id })
      const next = target ? join(o, id, target) : o
      if (next !== o) change({ ...next, pick: undefined })
    })
  }
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
    return { x1: a.x + ux * R, y1: a.y + uy * R, x2: b.x - ux * (R + 2), y2: b.y - uy * (R + 2) }
  }
  return (
    <div className="dsu" style={{ width: w, height: table + 2 * CELL + 22 }}>
      <svg overflow="visible" width={1} height={1}>
        <defs>{['', 'on'].map(k => <marker key={k} id={`up${k}-${o.id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth={k ? 5 : 7} markerHeight={k ? 5 : 7} orient="auto"><path d="M0 0L8 4L0 8z" className={`arrow ${k}`} /></marker>)}</defs>
        {o.parent.map((p, i) => {
          if (p === i + 1 || !at[p - 1]) return null
          const on = path.has(i + 1)
          return <line key={i} {...line(at[i]!, at[p - 1]!)} className={`edge${on ? ' on' : ''}`} markerEnd={`url(#up${on ? 'on' : ''}-${o.id})`} />
        })}
        {pull && <line x1={at[pull.from - 1]!.x} y1={at[pull.from - 1]!.y} x2={pull.x} y2={pull.y} className="edge linking" />}
      </svg>
      {at.map((p, i) => (
        <div key={i} className={`node${o.parent[i] === i + 1 ? ' top' : ''}${path.has(i + 1) ? ' on' : ''}${pull?.to === i + 1 ? ' goal' : ''}`}
          style={{ left: p.x - R, top: p.y - R, width: R * 2, height: R * 2 }} onPointerDown={e => onNode(e, i + 1)}>{i + 1}</div>
      ))}
      {([['parent', o.parent, 'p'], ['size', o.size, 's']] as const).map(([label, v, k], row) => (
        <div key={label} className="dsu-table" style={{ top: table + row * CELL }}>
          <span className="side-name">{label}</span>
          {v.map((x, i) => <div key={i} className={`cell${k === 's' && o.parent[i] !== i + 1 ? ' dim' : ''}${k === 'p' && path.has(i + 1) ? ' on' : ''}${fresh.has(`${k}${i}`) ? ' fresh' : ''}`}>{x}</div>)}
        </div>
      ))}
      <div className="dsu-table" style={{ top: table + 2 * CELL }}>{o.parent.map((_, i) => <span key={i} className="idx">{i + 1}</span>)}</div>
    </div>
  )
}

const ticks = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

function PlaneView({ o, tool, zoom, selected, change, commit, select }: ViewProps<PointsObj>) {
  const [link, setLink] = useState<{ from: number; x: number; y: number } | null>(null)
  const plane = useRef<HTMLDivElement>(null), ready = useRef(false)
  const w = (o.x1 - o.x0) * UNIT, h = (o.y1 - o.y0) * UNIT
  const px = (p: XY): XY => [(p[0] - o.x0) * UNIT, (o.y1 - p[1]) * UNIT]
  const inside = (x: number, y: number): XY => [clamp(Math.round(x), o.x0, o.x1), clamp(Math.round(y), o.y0, o.y1)]
  const hull = o.hull ? hullOf(o.pts) : [], corner = new Set(hull.map(String))
  const onDot = (e: RPointer, i: number) => {
    if (tool === 'erase') { e.stopPropagation(); return change(dropPoint(o, i)) }
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    select()
    const p = o.pts[i]!, [x, y] = px(p)
    if (e.shiftKey) {
      let to = -1
      return drag(e, zoom, (dx, dy) => {
        to = o.pts.findIndex((q, k) => k !== i && Math.hypot(px(q)[0] - x - dx, px(q)[1] - y - dy) < UNIT * 0.6)
        setLink({ from: i, x: x + dx, y: y + dy })
      }, () => { setLink(null); if (to >= 0) change(toggleEdge(o, i, to)) })
    }
    drag(e, zoom, (dx, dy) => change({ ...o, pick: i, pts: o.pts.map((q, k) => (k === i ? inside(p[0] + dx / UNIT, p[1] - dy / UNIT) : q)) }, true),
      moved => (moved ? commit() : change({ ...o, pick: o.pick === i ? undefined : i })))
  }
  const onSize = (e: RPointer) => {
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    select()
    const to = (k: 0 | 1, v: number) => { const least = Math.max(PLANE.min, ...o.pts.map(p => p[k])); return clamp(v, least, Math.max(least, PLANE.max + (k ? o.y0 : o.x0))) }
    // The origin stays where it is: the top edge moves instead.
    drag(e, zoom, (dx, dy) => {
      const x1 = to(0, o.x1 + Math.round(dx / UNIT)), y1 = to(1, o.y1 - Math.round(dy / UNIT))
      change({ ...o, x1, y1, y: o.y - (y1 - o.y1) * UNIT }, true)
    }, moved => { if (moved) commit() })
  }
  const step = (a: number, b: number) => (b - a > 24 ? 5 : 1)
  const zero = px([clamp(0, o.x0, o.x1), clamp(0, o.y0, o.y1)])
  return (
    <div ref={plane} className="plane" style={{ width: w, height: h }} onPointerDown={() => { ready.current = selected }}
      onClick={e => {
        if (tool !== 'select' || !ready.current || (e.target as HTMLElement).closest('.plane-dot, .plane-size')) return
        const r = plane.current!.getBoundingClientRect(), p = inside(o.x0 + (e.clientX - r.left) / zoom / UNIT, o.y1 - (e.clientY - r.top) / zoom / UNIT)
        if (!o.pts.some(q => q[0] === p[0] && q[1] === p[1])) change({ ...o, pts: [...o.pts, p], pick: undefined })
      }}>
      <svg overflow="visible" width={w} height={h}>
        {ticks(o.x0, o.x1).map(x => <line key={`x${x}`} x1={px([x, 0])[0]} x2={px([x, 0])[0]} y1={0} y2={h} className="plane-line" />)}
        {ticks(o.y0, o.y1).map(y => <line key={`y${y}`} y1={px([0, y])[1]} y2={px([0, y])[1]} x1={0} x2={w} className="plane-line" />)}
        <line x1={0} x2={w} y1={zero[1]} y2={zero[1]} className="plane-axis" /><line x1={zero[0]} x2={zero[0]} y1={0} y2={h} className="plane-axis" />
        {ticks(o.x0, o.x1).filter(x => x % step(o.x0, o.x1) === 0).map(x => <text key={x} x={px([x, 0])[0]} y={h + 16} textAnchor="middle" className="plane-tick">{x}</text>)}
        {ticks(o.y0, o.y1).filter(y => y % step(o.y0, o.y1) === 0).map(y => <text key={y} x={-8} y={px([0, y])[1] + 4} textAnchor="end" className="plane-tick">{y}</text>)}
        {hull.length > 1 && <path d={`M${hull.map(p => px(p).join(' ')).join('L')}Z`} className="plane-hull" />}
        {o.edges.map(([a, b], i) => {
          const p = o.pts[a], q = o.pts[b], ends = p && q && (o.lines ? lineAcross(o, p, q) : [p, q] as const)
          if (!ends) return null
          const [s, t] = [px(ends[0]), px(ends[1])]
          return <line key={i} x1={s[0]} y1={s[1]} x2={t[0]} y2={t[1]} className="plane-edge" />
        })}
        {link && <line x1={px(o.pts[link.from]!)[0]} y1={px(o.pts[link.from]!)[1]} x2={link.x} y2={link.y} className="plane-edge wip" />}
      </svg>
      {o.pts.map((p, i) => (
        <div key={i} className={`plane-dot${corner.has(String(p)) ? ' corner' : ''}${o.pick === i ? ' on' : ''}`} style={{ left: px(p)[0], top: px(p)[1] }} title={`Point ${i + 1}: (${p[0]}, ${p[1]})`} onPointerDown={e => onDot(e, i)}>
          <span>{o.pick === i ? `(${p[0]}, ${p[1]})` : i + 1}</span>
        </div>
      ))}
      <div className="plane-size" title="Drag to resize" onPointerDown={onSize} />
    </div>
  )
}

export function StructureView({ o, ...p }: Omit<ViewProps<Structure>, 'change'> & { change: (next: Obj, transient?: boolean) => void }) {
  switch (o.type) {
    case 'seg': return <TreeView o={o} {...p} />
    case 'dsu': return <DsuView o={o} {...p} />
    case 'points': return <PlaneView o={o} {...p} />
    case 'trie': return <TrieView o={o} {...p} />
    case 'flow': return <FlowView o={o} {...p} />
    case 'mask': return <MaskView o={o} {...p} />
    case 'set': return <SetView o={o} {...p} />
    case 'plot': return <PlotView o={o} {...p} />
    case 'seq': return <SeqView o={o} {...p} />
  }
}

/** The tools for whichever structure is selected. */
export function StructureBar({ o, change, commit, remove, short }: { o: Structure; change: (o: Obj, transient?: boolean) => void; /** ends a run of transient changes */ commit: () => void; remove: () => void; /** leave out the hint where room is tight */ short?: boolean }) {
  const b = (label: string, run: () => void, title?: string, on?: boolean) => <button key={label} onClick={run} title={title} aria-pressed={on}>{label}</button>
  let tools: React.ReactNode, facts: string[], hint: string
  if (o.type === 'seg') {
    const n = o.cells.length, base = o.base ?? 1, t = treeOf(o)
    tools = <>
      {!o.fenwick && OPS.map(op => b(op[0]!.toUpperCase() + op.slice(1), () => change({ ...o, op }), undefined, o.op === op))}
      {b(o.fenwick ? 'Segment tree' : 'Fenwick tree', () => change({ ...o, op: 'sum', fenwick: !o.fenwick || undefined }), o.fenwick ? undefined : 'The same cells as a Fenwick tree (binary indexed tree) of sums')}
      {!o.source && b(base ? 'Count from 0' : 'Count from 1', () => change({ ...o, base: base ? 0 : 1 }))}
      {n < MAX_LEAVES && b('+ Cell', () => change({ ...o, cells: [...o.cells, '0'] }))}
      {n > 1 && b('− Cell', () => change({ ...o, cells: o.cells.slice(0, -1), q: o.q && [Math.min(o.q[0], n - 2), Math.min(o.q[1], n - 2)] }))}
      {o.q && b('Clear range', () => change({ ...o, q: undefined }))}
    </>
    facts = [o.source ? `follows ${o.source.name}` : `n ${n}`, `${t.bars.length} nodes`, ...(o.q && !o.fenwick ? [`${t.used} used`, `${t.passed} passed through`] : [])]
    hint = 'Drag over the cells to ask for a range. Double-click a cell to change it.'
  } else if (o.type === 'dsu') {
    const n = o.parent.length, lone = o.parent[n - 1] === n && o.size[n - 1] === 1
    tools = <>
      {o.pick && pathOf(o.parent, o.pick).length > 2 && b(`Find ${o.pick} and compress`, () => change(compress(o, o.pick!)), 'Hangs everything on the way straight under the root')}
      {b('Union by size', () => change({ ...o, plain: !o.plain || undefined }), o.plain ? "Off: the dragged one's set goes under the other" : 'On: the smaller set goes under the larger', !o.plain)}
      {n < 40 && b('+ Element', () => change({ ...o, parent: [...o.parent, n + 1], size: [...o.size, 1] }))}
      {n > 1 && lone && b('− Element', () => change({ ...o, pick: o.pick === n ? undefined : o.pick, parent: o.parent.slice(0, -1), size: o.size.slice(0, -1) }))}
      {b('Split all', () => change({ ...o, pick: undefined, parent: o.parent.map((_, i) => i + 1), size: o.size.map(() => 1) }), 'Puts every element back in a set of its own')}
    </>
    facts = dsuFacts(o)
    hint = 'Drag one element onto another to join their sets. Click one to find its root.'
  } else if (o.type === 'points') {
    const negative = o.x0 < 0, half = PLANE.max / 2
    const canFlip = negative ? o.pts.every(p => p[0] >= 0 && p[1] >= 0) : o.pts.every(p => p[0] <= half && p[1] <= half)
    tools = <>
      {b('Convex hull', () => change({ ...o, hull: !o.hull || undefined }), undefined, !!o.hull)}
      {o.edges.length > 0 && b('Endless lines', () => change({ ...o, lines: !o.lines || undefined }), 'Extends the lines past their points', !!o.lines)}
      {canFlip && b('Negative side', () => {
        const x1 = negative ? o.x1 : Math.min(o.x1, half), y1 = negative ? o.y1 : Math.min(o.y1, half)
        const x0 = negative ? 0 : -x1, y0 = negative ? 0 : -y1
        change({ ...o, x0, y0, x1, y1, x: o.x + (x0 - o.x0) * UNIT, y: o.y - (y1 - o.y1) * UNIT })
      }, 'Shows coordinates below zero too', negative)}
      {o.pick !== undefined && b('Remove point', () => change(dropPoint(o, o.pick!)))}
      {o.edges.length > 0 && b('Clear lines', () => change({ ...o, edges: [] }))}
    </>
    facts = pointFacts(o)
    hint = 'Click the grid to add a point. Shift+drag between points for a line.'
  } else if (o.type === 'set') ({ tools, facts, hint } = setTools(o, change, commit, b))
  else if (o.type === 'seq') ({ tools, facts, hint } = seqTools(o, change, b))
  else if (o.type === 'plot') ({ tools, facts, hint } = plotTools(o, change, commit, b))
  else ({ tools, facts, hint } = moreTools(o, change, commit, b))
  return (
    <div className={`objbar${short ? ' short' : ''}`} onPointerDown={e => e.stopPropagation()}>
      <div className="objtools">{tools}<button onClick={remove}>Delete</button></div>
      {!short && <div className="facts"><span>{hint}</span></div>}
      <div className="facts">{facts.map(f => <span key={f}>{f}</span>)}</div>
    </div>
  )
}
