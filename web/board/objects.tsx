import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointer, ReactNode } from 'react'
import { numeric, setFrom } from './sets.ts'
import { arrayFacts, CELL, distances, graphFacts, layout, prefixSums, R, sortCells, uid } from './model.ts'
import { renderNote } from '../markdown.ts'
import { SIDES } from './shapes.ts'
import { flowFrom } from './flow.ts'
import { seqFrom } from './seqs.ts'
import { Field } from './MoreStructures.tsx'
import { Join } from './Join.tsx'
import type { Other } from './Join.tsx'
import { extended, foundIn, letterCounts, palindromes, partOf, power, prefixFunction, reversed, rotated, stringFacts, suffixArray, without, zFunction } from './strings.ts'
import { canTree, pointsFrom, treeFrom } from './structures.ts'
import { suffixes, trieFrom } from './tries.ts'
import type { ArrayObj, GraphObj, GridObj, Obj, TextObj, VarsObj } from './model.ts'

export type Tool = 'select' | 'pen' | /** highlighter */ 'mark' | 'arrow' | 'shape' | 'text' | 'erase' | 'rub' | 'pan'
type Props<T> = {
  o: T
  tool: Tool
  zoom: number
  /** transient changes are merged into the gesture's undo step */
  change: (next: T, transient?: boolean) => void
  commit: () => void
  remove: () => void
  select: () => void
}

/** Tracks a drag in board units. A pointer that barely moves counts as a click. */
/** How far the object being pressed is turned, so moving a part of it follows its own directions. Used once. */
let turnedBy = 0
export const pressing = (deg: number) => { turnedBy = deg }
export function drag(e: RPointer, zoom: number, move: (dx: number, dy: number, ev: PointerEvent) => void, end: (moved: boolean, ev: PointerEvent) => void) {
  const { clientX: x0, clientY: y0 } = e
  const a = (-turnedBy * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  turnedBy = 0
  let moved = false
  const onMove = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return
    moved = true
    const dx = (ev.clientX - x0) / zoom, dy = (ev.clientY - y0) / zoom
    move(dx * cos - dy * sin, dx * sin + dy * cos, ev)
  }
  const onUp = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    end(moved, ev)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

export function Cell({ value, className, onCommit, editable = true, label, onClick, style }: {
  value: string; className: string; onCommit: (v: string) => void; editable?: boolean; label: string; onClick?: (e: React.MouseEvent) => void; style?: React.CSSProperties
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = (save: boolean) => { if (save && draft !== null && draft.trim() && draft.trim() !== value) onCommit(draft.trim()); setDraft(null) }
  if (draft !== null) return (
    <input className={`${className} editing`} style={style} value={draft} aria-label={label} autoFocus onFocus={e => e.target.select()}
      onChange={e => setDraft(e.target.value)} onBlur={() => done(true)} onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false) }} />
  )
  return (
    <div className={className} style={style} role="button" tabIndex={0} aria-label={`${label}: ${value}`} title={value.length > 4 ? value : undefined}
      data-long={value.length > 4 || undefined} onClick={onClick} onDoubleClick={() => editable && setDraft(value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setDraft(value) } }}>{value}</div>
  )
}

export const Name = ({ value, onCommit }: { value: string; onCommit: (v: string) => void }) => (
  <Cell className="obj-name" value={value} label="Name" onCommit={v => /^[A-Za-z]\w*$/.test(v) && onCommit(v)} />
)

export function ArrayView({ o, tool, zoom, change, commit }: Props<ArrayObj>) {
  const set = (i: number, v: string) => change({ ...o, cells: o.str && v.length > 1 ? [...o.cells.slice(0, i), ...v, ...o.cells.slice(i + 1)] : o.cells.map((c, j) => (j === i ? v : c)) })
  const n = o.cells.length, up = o.tall === 'up'
  const part = partOf(o), found = new Set(foundIn(o).found.flatMap(([a, b]) => Array.from({ length: b - a }, (_, k) => a + k)))
  return (
    <div className={`arr${o.tall ? ' tall' : ''}`}>
      <Name value={o.name} onCommit={name => change({ ...o, name })} />
      <div className="cells" style={up ? { flexDirection: 'column-reverse' } : undefined}>
        {o.cells.map((c, i) => (
          <div key={i} className="slot">
            <Cell className={`cell${o.marks.includes(i) ? ' marked' : part && i > part[0] && i < part[1] ? ' part' : ''}${found.has(i) ? ' found' : ''}`} value={c} label={`${o.name}[${i + (o.base ?? 1)}]`} onCommit={v => set(i, v)}
              onClick={() => tool === 'select' && change({ ...o, marks: o.marks.includes(i) ? o.marks.filter(x => x !== i) : [...o.marks, i] })} />
            <span className="idx">{i + (o.base ?? 1)}</span>
          </div>
        ))}
      </div>
      {o.pointers.map((p, k) => {
        const stack = o.pointers.slice(0, k).filter(q => q.i === p.i).length
        return (
          <div key={k} className="ptr" style={o.tall ? { left: CELL + 24 + stack * 22, top: ((up ? n - 1 - p.i : p.i) + 0.5) * CELL } : { left: p.i * CELL + CELL / 2 + stack * 20, top: CELL + 24 }} title="Drag to move. Double-click to remove."
            onDoubleClick={() => change({ ...o, pointers: o.pointers.filter((_, j) => j !== k) })}
            onPointerDown={e => {
              if (tool !== 'select') return
              e.stopPropagation()
              drag(e, zoom, (dx, dy) => change({
                ...o, pointers: o.pointers.map((q, j) => (j === k ? { ...q, i: Math.max(0, Math.min(o.cells.length - 1, Math.round(p.i + (o.tall ? (up ? -dy : dy) : dx) / CELL))) } : q)),
              }, true), moved => { if (moved) commit() })
            }}>{p.name}</div>
        )
      })}
    </div>
  )
}

export function GridView({ o, tool, change }: Props<GridObj>) {
  const set = (r: number, c: number, v: string) => change({ ...o, rows: o.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) })
  return (
    <div className="arr">
      <Name value={o.name} onCommit={name => change({ ...o, name })} />
      <div className="gridhead">{o.rows[0]?.map((_, c) => <span key={c} className="idx">{o.fields?.[c] ?? c + 1}</span>)}</div>
      {o.rows.map((row, r) => (
        <div key={r} className="cells">
          {row.map((v, c) => {
            const key = `${r},${c}`
            return <Cell key={c} className={`cell${!o.nums ? ' ch' : ''}${!o.nums && v === '#' ? ' wall' : ''}${o.marks.includes(key) ? ' marked' : ''}`} value={v}
              label={`${o.name}[${r + 1}][${c + 1}]`} editable={o.nums} onCommit={x => set(r, c, x)}
              onClick={() => {
                if (tool !== 'select') return
                if (o.nums) change({ ...o, marks: o.marks.includes(key) ? o.marks.filter(x => x !== key) : [...o.marks, key] })
                else set(r, c, o.palette[(o.palette.indexOf(v) + 1) % o.palette.length] ?? v)
              }} />
          })}
        </div>
      ))}
    </div>
  )
}

export function GraphView({ o, tool, zoom, change, commit, select }: Props<GraphObj>) {
  const [linking, setLinking] = useState<{ from: number; x: number; y: number } | null>(null)
  const at = new Map(o.nodes.map(n => [n.id, n]))
  const dist = o.root !== undefined && at.has(o.root) ? distances(o, o.root) : null
  const pairs = new Set(o.edges.map(e => `${e.a},${e.b}`))
  const eraseNode = (id: number) => {
    // Keep labels 1..n so the graph can always be written back as a test.
    const fix = (x: number) => (x > id ? x - 1 : x)
    change({
      ...o, root: undefined, nodes: o.nodes.filter(n => n.id !== id).map(n => ({ ...n, id: fix(n.id) })),
      edges: o.edges.filter(e => e.a !== id && e.b !== id).map(e => ({ ...e, a: fix(e.a), b: fix(e.b) })),
    })
  }
  const onNode = (e: RPointer, id: number) => {
    if (tool === 'erase') { e.stopPropagation(); eraseNode(id); return }
    if (tool !== 'select') return
    e.stopPropagation()
    select()
    const n = at.get(id)!
    if (e.shiftKey) {
      const over = (dx: number, dy: number) => o.nodes.find(q => q.id !== id && Math.hypot(q.x - n.x - dx, q.y - n.y - dy) < R * 1.4)
      let target: number | undefined
      drag(e, zoom, (dx, dy) => { target = over(dx, dy)?.id; setLinking({ from: id, x: n.x + dx, y: n.y + dy }) }, () => {
        setLinking(null)
        if (target === undefined) return
        const t = target
        const same = (q: { a: number; b: number }) => (q.a === id && q.b === t) || (!o.directed && q.a === t && q.b === id)
        const weighted = o.edges.some(q => q.w !== undefined)
        change({ ...o, edges: o.edges.some(same) ? o.edges.filter(q => !same(q)) : [...o.edges, { a: id, b: t, ...(weighted ? { w: '1' } : {}) }] })
      })
      return
    }
    drag(e, zoom, (dx, dy) => change({ ...o, nodes: o.nodes.map(q => (q.id === id ? { ...q, x: n.x + dx, y: n.y + dy } : q)) }, true),
      moved => (moved ? commit() : change({ ...o, root: o.root === id ? undefined : id })))
  }
  return (
    <div className="graph">
      <svg overflow="visible" width={1} height={1}>
        <defs>
          <marker id={`arrow-${o.id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" className="arrow" /></marker>
        </defs>
        {o.edges.map((e, i) => {
          const a = at.get(e.a), b = at.get(e.b)
          if (!a || !b) return null
          if (a === b) return <circle key={i} cx={a.x} cy={a.y - R - 8} r={11} className="edge" />
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
          const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
          const bend = o.directed && pairs.has(`${e.b},${e.a}`) ? 16 : 0
          const mx = (a.x + b.x) / 2 - uy * bend, my = (a.y + b.y) / 2 + ux * bend
          const path = `M${a.x + ux * R} ${a.y + uy * R}Q${mx} ${my} ${b.x - ux * (R + 1)} ${b.y - uy * (R + 1)}`
          return (
            <g key={i}>
              <path d={path} className="edge" markerEnd={o.directed ? `url(#arrow-${o.id})` : undefined} />
              <path d={path} className="edge-hit" onPointerDown={ev => { if (tool === 'erase') { ev.stopPropagation(); change({ ...o, edges: o.edges.filter((_, j) => j !== i) }) } }} />
            </g>
          )
        })}
        {linking && <line x1={at.get(linking.from)!.x} y1={at.get(linking.from)!.y} x2={linking.x} y2={linking.y} className="edge linking" />}
      </svg>
      {o.edges.map((e, i) => {
        const a = at.get(e.a), b = at.get(e.b)
        return e.w !== undefined && a && b ? <Cell key={i} className="weight" style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }} value={e.w} label={`Weight of ${e.a}–${e.b}`}
          onCommit={w => change({ ...o, edges: o.edges.map((q, j) => (j === i ? { ...q, w } : q)) })} /> : null
      })}
      {o.nodes.map(n => (
        <div key={n.id} className={`node${o.root === n.id ? ' root' : ''}`} style={{ left: n.x - R, top: n.y - R, width: R * 2, height: R * 2 }} onPointerDown={e => onNode(e, n.id)}>
          {n.id}
          {dist && <span className="dist">{dist.get(n.id) ?? '∞'}</span>}
        </div>
      ))}
    </div>
  )
}

export function VarsView({ o, change }: Props<VarsObj>) {
  return <div className="vars">{o.vars.map(([k, v], i) => (
    <div key={k} className="var"><span>{k}</span>
      {o.links?.[k] ? <div className="varval" title={`${k} follows the size of what you drew`}>{v}</div>
        : <Cell className="varval" value={v} label={k} onCommit={x => change({ ...o, vars: o.vars.map((q, j) => (j === i ? [k, x] : q)) })} />}
    </div>
  ))}</div>
}

export function TextView({ o, change, remove }: Props<TextObj>) {
  const [editing, setEditing] = useState(!o.text)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (editing) { const t = setTimeout(() => ref.current?.focus()); return () => clearTimeout(t) } }, [editing])
  const html = useMemo(() => renderNote(o.text), [o.text])
  // Safe to inject: renderNote never passes raw HTML through.
  if (!editing) return <div className="note md" onDoubleClick={() => setEditing(true)} dangerouslySetInnerHTML={{ __html: html }} />
  const rows = o.text.split('\n')
  return <textarea ref={ref} className="note editing" defaultValue={o.text} aria-label="Note" placeholder="Markdown and $math$ work here" rows={Math.max(1, rows.length)} cols={Math.max(30, ...rows.map(r => r.length + 2))}
    onPointerDown={e => e.stopPropagation()}
    onInput={e => { const t = e.currentTarget, l = t.value.split('\n'); t.rows = l.length; t.cols = Math.max(30, ...l.map(r => r.length + 2)) }}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur() }}
    onBlur={e => { const text = e.target.value.trimEnd(); setEditing(false); if (!text) remove(); else if (text !== o.text) change({ ...o, text }) }} />
}

/** The tools that make sense for whatever is selected. */
export function ObjectBar({ o, strings, point, change, commit, remove, add, write, short }: { o: Obj; /** the other strings on the board, or the other arrays for an array, to join with */ strings: Other[]; /** marks one of them on the board */ point: (id: string | null) => void; change: (o: Obj, transient?: boolean) => void; /** ends a run of transient changes */ commit: () => void; remove: () => void; /** puts new things on the board, each clear of the rest */ add: (...o: Obj[]) => void; /** start typing on a figure or arrow */ write: () => void; /** leave out the hint where room is tight */ short?: boolean }) {
  let tools: ReactNode = null
  let facts: string[] = []
  const b = (label: string, run: () => void, title?: string, on?: boolean) => <button key={label} onClick={run} title={title} aria-pressed={on}>{label}</button>
  if (o.type === 'array') {
    facts = o.str ? [...arrayFacts(o), ...stringFacts(o)] : arrayFacts(o)
    const part = partOf(o), base = o.base ?? 1
    const up = o.tall === 'up'
    const names = ['i', 'j', 'l', 'r', 'k', 'p', 'q']
    const free = names.find(n => !o.pointers.some(p => p.name === n))
    // What is made from it goes underneath, or beside it when it stands up.
    const under = (gap: number) => (o.tall ? { x: o.x + CELL + 130, y: o.y } : { x: o.x, y: o.y + gap }), room = o.pointers.length ? 190 : 160
    const derive = (name: string, cells: string[]) => add({ ...o, id: uid(), ...under(110), name, cells, live: undefined, find: undefined, regex: undefined, pointers: [], marks: [] })
    /** A list of numbers worked out from a string, each under its letter. */
    const list = (name: string, v: number[]): ArrayObj => ({ ...o, id: uid(), ...under(110), name: `${name}_${o.name}`, str: false, cells: v.map(String), live: undefined, find: undefined, regex: undefined, pointers: [], marks: [] })
    const words = !o.cells.every(c => /^[^\d\s-]\S*$/.test(c)) ? [] : o.str ? (o.cells.length <= 12 ? suffixes(o.cells.join('')) : []) : o.cells
    const trie = words.length > 1 ? trieFrom(words, under(room)) : null
    const sums = o.str ? null : prefixSums(o.cells)
    tools = <>
      {o.str && <Field key={`find ${o.id}`} label={o.regex ? 'Find a regex' : 'Find'} value={o.find} live={v => change({ ...o, find: v || undefined }, true)} done={commit} />}
      {o.str && b('Regex', () => change({ ...o, regex: o.regex ? undefined : true }), 'Look for a regular expression, such as B|b, [aeiou]+ or (ab)*c. Matches are taken from left to right and do not overlap', !!o.regex)}
      {o.str && <Field key={`add ${o.id}`} label="Add letters" enter={t => { const more = [...t.replace(/\s/g, '')]; if (more.length) change({ ...o, ...(up ? { y: o.y - more.length * CELL } : {}), cells: [...o.cells, ...more] }) }} />}
      {!o.str && <Field key={`cells ${o.id}`} label="Add cells" enter={t => { const made = extended(o, t); if (typeof made === 'string') return made; change(made) }} />}
      <Field key={`power ${o.id}`} label={o.str ? (part ? 'Power of part' : 'Power') : part ? 'Repeat part' : 'Repeat'} enter={t => { const made = power(o, t.trim()); if (typeof made === 'string') return made; derive(`${o.str ? 'pow' : 'rep'}_${o.name}`, made) }} />
      {o.cells.length > 0 && <Join key={`join ${o.id}`} o={o} others={strings} point={point} join={(l, r) => derive(`${l.name}_${r.name}`.slice(0, 24), [...l.cells, ...r.cells])} />}
      {o.cells.length > 1 && b(part ? 'Reverse part' : 'Reverse', () => change(reversed(o)), part ? 'Turns around what is between the marks' : 'Turns all of it around. Click two cells to mark a part')}
      {o.str && o.cells.length > 1 && b(part ? 'Rotate part' : 'Rotate', () => change(rotated(o)), 'The first letter goes to the end')}
      {part && b(o.str ? 'Substring' : 'Subarray', () => derive(`${o.str ? 'sub' : 'part'}_${o.name}`, o.cells.slice(part[0], part[1] + 1)), 'A copy of what is between the marks')}
      {part && part[1] - part[0] + 1 < o.cells.length && b('Cut part', () => change(without(o)), 'Takes out what is between the marks')}
      {o.marks.length > 0 && b('Clear marks', () => change({ ...o, marks: [] }))}
      {o.str && o.cells.length > 1 && <>
        {b('Prefix function', () => add(list('pi', prefixFunction(o.cells))), 'KMP: for each place, the longest prefix of the string that also ends there')}
        {b('Z function', () => add(list('z', zFunction(o.cells))), 'For each place, how many letters from there on match the start. The first is 0')}
        {b('Palindromes', () => { const { odd, even } = palindromes(o.cells); add(list('odd', odd), list('even', even)) }, 'Manacher: how many palindromes have their middle at each letter (odd length), and just before it (even length)')}
        {b('Suffix array', () => { const { sa, lcp } = suffixArray(o.cells); add(list('sa', sa.map(i => i + base)), list('lcp', lcp)) }, 'Where each suffix starts, in sorted order, and how many letters each shares with the one before it')}
        {b('Letter counts', () => add(letterCounts(o, under(o.tall ? 0 : room - 20))))}
      </>}
      {free && b('Add pointer', () => change({ ...o, pointers: [...o.pointers, { name: free, i: Math.min(o.pointers.length, o.cells.length - 1) }] }))}
      {b('Vertical', () => change({ ...o, tall: o.tall ? undefined : 'down' }), o.tall ? 'On: lay it down again' : 'Stand it up, one cell under the other', !!o.tall)}
      {o.tall && b('First at the bottom', () => change({ ...o, tall: up ? 'down' : 'up' }), 'Counts from the bottom up, the way a stack grows', up)}
      {o.cells.length > 0 && b('Stack', () => add({ ...seqFrom(o, 'stack'), ...under(room) }), 'A stack of these values, the last one on top, to push and pop')}
      {o.cells.length > 0 && b('Queue', () => add({ ...seqFrom(o, 'queue'), ...under(room) }), 'A queue of these values, the first one in front. It can become a deque')}
      {!o.str && o.cells.length > 0 && b('Heap', () => add({ ...seqFrom(o, 'heap'), ...under(room) }), 'The binary heap a priority_queue of these values keeps')}
      {sums && b('Prefix sums', () => derive(`pre_${o.name}`, sums))}
      {trie && b(o.str ? 'Suffix trie' : 'Trie', () => add(trie), o.str ? 'A trie of every suffix of this string' : 'A trie of these words')}
      {canTree(o) && b('Segment tree', () => add({ ...treeFrom(o, 0), ...under(room) }), 'A segment tree or Fenwick tree that follows this array')}
      {b('Sorted copy', () => derive(`sorted_${o.name}`, sortCells(o.cells)), 'A copy sorted smallest first')}
      {!o.str && b('Sorted, largest first', () => derive(`desc_${o.name}`, sortCells(o.cells, true)), 'A copy sorted largest first, like sort with greater<>()')}
      {!o.str && b('Sorted set', () => add(o.tall ? { ...setFrom(o, false), ...under(0) } : setFrom(o, false)), 'A std::set of these values: sorted, each once, with lower_bound and upper_bound')}
      {o.cells.length > 0 && numeric(o.cells) && b('Hash set', () => add(o.tall ? { ...setFrom(o, true), ...under(0) } : setFrom(o, true)), "GCC's unordered_set of these values: its buckets and chains")}
      {b(o.base === 0 ? 'Count from 1' : 'Count from 0', () => change({ ...o, base: o.base === 0 ? 1 : 0 }))}
      {!o.str && b('+ Cell', () => change({ ...o, ...(up ? { y: o.y - CELL } : {}), cells: [...o.cells, o.str ? 'a' : '0'] }))}
      {o.cells.length > 1 && b(o.str ? '− Letter' : '− Cell', () => change({ ...o, ...(up ? { y: o.y + CELL } : {}), cells: o.cells.slice(0, -1), pointers: o.pointers.map(p => ({ ...p, i: Math.min(p.i, o.cells.length - 2) })), marks: o.marks.filter(i => i < o.cells.length - 1) }))}
    </>
  } else if (o.type === 'shape') {
    tools = <>
      {b(o.text ? 'Edit text' : 'Add text', write, 'Enter, or double-click it')}
      {b(o.fill ? 'No fill' : 'Fill', () => change({ ...o, fill: !o.fill || undefined }))}
      {o.kind === 'polygon' && (o.sides ?? 5) < SIDES.max && b('+ Side', () => change({ ...o, sides: (o.sides ?? 5) + 1 }))}
      {o.kind === 'polygon' && (o.sides ?? 5) > SIDES.min && b('− Side', () => change({ ...o, sides: (o.sides ?? 5) - 1 }))}
    </>
    facts = o.kind === 'polygon' ? [`${o.sides ?? 5} sides`] : o.kind === 'free' ? [`${o.points?.length ?? 0} corners`] : []
  } else if (o.type === 'arrow') {
    tools = <>
      {b(o.text ? 'Edit text' : 'Add text', write, 'Enter, or double-click it')}
      {b('Turn around', () => change({ ...o, a: o.b, b: o.a, from: o.to, to: o.from, bend: -o.bend }))}
      {o.bend !== 0 && b('Straighten', () => change({ ...o, bend: 0 }))}
    </>
  } else if (o.type === 'graph') {
    facts = graphFacts(o)
    if (o.root !== undefined) facts.push(`distances from ${o.root}`)
    const weighted = o.edges.some(e => e.w !== undefined), network = flowFrom(o, Math.max(...o.nodes.map(n => n.x)) + o.x + 120, Math.min(...o.nodes.map(n => n.y)) + o.y - R)
    tools = <>
      {network && b('As a flow network', () => add(network), 'The weights become capacities')}
      {b('Tree', () => change({ ...o, nodes: layout(o.nodes, o.edges, 'tree', o.root ?? 1) }), 'Lay out as a tree from the selected node')}
      {b('Spread', () => change({ ...o, nodes: layout(o.nodes, o.edges, 'spread') }))}
      {b('Circle', () => change({ ...o, nodes: layout(o.nodes, o.edges, 'circle') }))}
      {b('+ Node', () => change({ ...o, nodes: [...o.nodes, { id: Math.max(0, ...o.nodes.map(n => n.id)) + 1, x: Math.max(0, ...o.nodes.map(n => n.x)) + 64, y: R }] }))}
      {b(o.directed ? 'Undirected' : 'Directed', () => change({ ...o, directed: !o.directed }))}
      {b(weighted ? 'No weights' : 'Weights', () => change({ ...o, edges: o.edges.map(({ a, b }) => (weighted ? { a, b } : { a, b, w: '1' })) }))}
    </>
  } else if (o.type === 'grid') {
    const h = o.rows.length, w = o.rows[0]?.length ?? 0
    const blank = o.nums ? '0' : '.'
    const lines = o.rows.map(r => r.join('')), trie = !o.nums && lines.length > 1 && lines.every(r => /^[a-z]+$/i.test(r)) ? trieFrom(lines, { x: o.x + w * CELL + 90, y: o.y }) : null
    const plotted = o.nums ? pointsFrom(o.rows, { x: o.x + w * CELL + 90, y: o.y }) : null
    facts = [`${h} × ${w}`]
    if (!o.nums) for (const ch of new Set(o.rows.flat())) facts.push(`${ch} ×${o.rows.flat().filter(x => x === ch).length}`)
    tools = <>
      {trie && b('Trie', () => add(trie), 'A trie with each row as a word')}
      {plotted && b('Plot as points', () => add(plotted))}
      {b('+ Row', () => change({ ...o, rows: [...o.rows, Array(w).fill(blank)] }))}
      {h > 1 && b('− Row', () => change({ ...o, rows: o.rows.slice(0, -1) }))}
      {!o.fields && b('+ Column', () => change({ ...o, rows: o.rows.map(r => [...r, blank]) }))}
      {!o.fields && w > 1 && b('− Column', () => change({ ...o, rows: o.rows.map(r => r.slice(0, -1)) }))}
      {!o.fields && b('Transpose', () => change({ ...o, rows: o.rows[0]!.map((_, c) => o.rows.map(r => r[c]!)), marks: [] }))}
    </>
  }
  return (
    <div className={`objbar${short ? ' short' : ''}`} onPointerDown={e => e.stopPropagation()}>
      <div className="objtools">{tools}<button onClick={remove}>Delete</button></div>
      {o.type === 'graph' && !short && <div className="facts"><span>Click a node for distances. Shift+drag between nodes to add or remove an edge.</span></div>}
      {facts.length > 0 && <div className="facts">{facts.map(f => <span key={f}>{f}</span>)}</div>}
    </div>
  )
}
