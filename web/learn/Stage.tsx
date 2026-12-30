import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RbTree } from '../board/RbTree.tsx'
import { depths } from '../../shared/rbtree.ts'
import { cppLanguage } from '@codemirror/lang-cpp'
import { StreamLanguage } from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { pythonLanguage } from '@codemirror/lang-python'
import { classHighlighter, highlightCode } from '@lezer/highlight'
import type { Frame, RbShape, RunLang, Trace, Val, Vars } from '../../shared/lesson.ts'
import { quietAt } from '../../shared/hints.ts'
import { CELL, R } from '../board/model.ts'
import type { Node } from '../board/model.ts'
import { renderNote } from '../markdown.ts'
import { goneFrom, movedFrom, regrouped, usePrevious, useTurn } from '../motion.ts'
import { asForest, asGraph, forestPlaces, heapPlaces, maskWidth, placeGraphs, pointersInto, windowOf } from './draw.ts'
import type { Places } from './draw.ts'

const csharpLanguage = StreamLanguage.define(csharp)

type Changed = Frame['changed']
/** Before a question is answered nothing has changed yet. One object, so that is the same step every time it draws. */
const NOTHING: Changed = {}
const hot = (c: Changed, k: string, i: number) => c[k] === true || (Array.isArray(c[k]) && (c[k] as number[]).includes(i))

const PAIRED = new Set(['l', 'r', 'left', 'right', 'lo', 'hi', 'low', 'high', 'L', 'R', 'i', 'j', 'start', 'end', 'begin', 's', 'e', 'st', 'en', 'from', 'to'])

function Cells({ t, vars, name, v, changed, kind, sorted }: { t: Trace; vars: Vars; name: string; v: string[]; changed: Changed; kind: string; sorted?: boolean }) {
  // Positions mean something in a list, and in a sorted set, where iterators point.
  const indexed = kind === 'list' || (kind === 'set' && !!sorted)
  const ptrs = indexed ? pointersInto(t, vars, name, 0, v.length, true) : []
  const said = (t.hints?.windows ?? []).filter(w => w[2] === name).map(w => [w[0], w[1]] as const)
  const span = kind === 'list' ? windowOf(ptrs, v, said) : null
  const end = ptrs.some(p => p.i === v.length)
  // Room for the window's size is kept whenever this list has a pair of pointers, so nothing jumps.
  const windowed = kind === 'list' && (said.length > 0 || t.pointers.filter(p => p[0] === name && PAIRED.has(p[1])).length > 1)
  // A swap slides both values; when a value comes or goes, the others make room or close the gap.
  const was = usePrevious(v, changed), b = useTurn(changed)
  const resized = kind === 'set' || (!!was && was.length !== v.length)
  const set = resized ? regrouped(was, v) : null
  const from = set ? set.from : movedFrom(was, v)
  const gone = resized ? goneFrom(was, v) : []
  const motion = (i: number) => (from.has(i) ? ` moved-${b}` : set?.born.has(i) ? ` born-${b}` : '')
  const slide = (i: number) => (from.has(i) ? ({ '--dx': `${(from.get(i)! - i) * CELL}px` } as React.CSSProperties) : undefined)
  return (
    <div className={`arr${kind === 'set' ? ' run-set' : ''}`} style={{ width: (Math.max(1, v.length) + (end ? 1 : 0)) * CELL, marginTop: windowed ? 24 : 0 }}>
      {span && <div className="run-window" style={{ left: span.from * CELL, width: (span.to - span.from + 1) * CELL - 1 }}><span>size {span.size}{span.sum !== null && span.size > 1 ? ` · sum ${span.sum}` : ''}</span></div>}
      {gone.map(j => <div key={`${j}-${b}`} className={`cell gone gone-${b}`} style={{ left: j * CELL }} data-long={was![j]!.length > 4 || undefined} aria-hidden>{was![j]}</div>)}
      <div className="cells">
        {v.map((x, i) => <div key={i} className="slot"><div className={`cell${span && i >= span.from && i <= span.to ? ' within' : ''}${hot(changed, name, i) ? ` marked beat-${b}` : ''}${motion(i)}`} style={slide(i)} data-long={x.length > 4 || undefined}>{x}</div>{kind === 'list' && <span className="idx">{i}</span>}</div>)}
        {end && <div className="slot"><div className="cell run-end" title={kind === 'set' ? 'end(): one past the last value' : 'One past the last place'}>end</div>{kind === 'list' && <span className="idx">{v.length}</span>}</div>}
        {!v.length && !end && <span className="none">empty</span>}
      </div>
      {/* Keyed by name, so a pointer slides when its value changes. */}
      {ptrs.map((p, k) => <div key={p.name} className="ptr" style={{ left: p.i * CELL + CELL / 2 + ptrs.slice(0, k).filter(q => q.i === p.i).length * 20, top: CELL + 22 }}>{p.name}</div>)}
      {t.pointers.some(p => p[0] === name) && <div className="ptr-room" />}
    </div>
  )
}

/** A priority queue as the binary heap it is kept as: a tree, with the array it lives in underneath. */
function HeapPic({ t, vars, name, v, kind, changed, ary = 2 }: { t: Trace; vars: Vars; name: string; v: string[]; kind: string; changed: Changed; ary?: number }) {
  // Pairs like (1, 3) don't fit in a circle: long values get a pill as wide as they need, and the levels spread out.
  const longest = Math.max(0, ...v.map(x => x.length)), wide = longest > 3 ? Math.min(96, Math.round(longest * 7.5 + 14)) : R * 2
  const { at, w, h } = heapPlaces(v.length, Math.max(46, wide + 8), ary)
  // Sifting up or down swaps a value with its parent or child: it travels along the edge.
  const from = movedFrom(usePrevious(v, changed), v), b = useTurn(changed)
  const slide = (i: number) => { const k = from.get(i); return k === undefined ? undefined : ({ '--dx': `${at[k]!.x - at[i]!.x}px`, '--dy': `${at[k]!.y - at[i]!.y}px` } as React.CSSProperties) }
  return (
    <div className="run-col">
      <span className="run-kind">{kind}{v.length ? `, top ${v[0]}` : ''}</span>
      {v.length > 0 && (
        <div className="graph-pic heap-pic" style={{ width: Math.max(w, wide + 4), height: h }}>
          <svg overflow="visible" width={1} height={1}>{at.slice(1).map((p, i) => { const up = at[Math.floor(i / ary)]!; return <line key={i} x1={up.x} y1={up.y} x2={p.x} y2={p.y} className="edge" /> })}</svg>
          {at.map((p, i) => <div key={i} className={`node${i === 0 ? ' root' : ''}${hot(changed, name, i) ? ` fresh beat-${b}` : ''}${from.has(i) ? ` moved-${b}` : ''}`} style={{ left: p.x - wide / 2, top: p.y - R, width: wide, height: R * 2, borderRadius: R, ...slide(i) }} data-long={longest > 3 || undefined} title={`Place ${i}`}>{v[i]}</div>)}
        </div>
      )}
      <Cells t={t} vars={vars} name={name} v={v} changed={changed} kind="list" />
    </div>
  )
}

/** A union-find parent list as the trees it makes, with the list underneath. */
function ForestPic({ t, vars, name, v, f, changed }: { t: Trace; vars: Vars; name: string; v: string[]; f: { first: number; parent: number[] }; changed: Changed }) {
  const { at, w, h } = forestPlaces(f)
  const roots = f.parent.filter((p, i) => i >= f.first && p === i).length
  const b = useTurn(changed)
  return (
    <div className="run-col">
      <span className="run-kind">{roots === 1 ? '1 set' : `${roots} sets`}</span>
      <div className="graph-pic forest-pic" style={{ width: w, height: h }}>
        <svg overflow="visible" width={1} height={1}>
          <defs><marker id={`up-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className="arrow" /></marker></defs>
          {[...at].map(([i, a]) => {
            const b = at.get(f.parent[i]!)
            if (!b || f.parent[i] === i) return null
            const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
            // Keyed by where it goes, so only a link that changed draws itself again.
            return <line key={`${i}:${f.parent[i]}:${a.x},${a.y}:${b.x},${b.y}`} x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * (R + 2)} y2={b.y - uy * (R + 2)} className={`edge${hot(changed, name, i) ? ' on' : ''}`} markerEnd={`url(#up-${name})`} />
          })}
        </svg>
        {[...at].map(([i, p]) => <div key={i} className={`node${f.parent[i] === i ? ' root' : ''}${hot(changed, name, i) ? ` beat-${b}` : ''}`} style={{ left: p.x - R, top: p.y - R, width: R * 2, height: R * 2 }}>{i}</div>)}
      </div>
      <Cells t={t} vars={vars} name={name} v={v} changed={changed} kind="list" />
    </div>
  )
}

/** What a list a hint calls a heap keeps on top, going by its values. */
function heapKind(v: string[], said: string): string {
  if (said !== 'heap') return said
  if (!v.length || !v.every(x => /^-?\d{1,15}$/.test(x))) return 'heap'
  const top = +v[0]!
  return v.every(x => +x >= top) ? 'min-heap' : v.every(x => +x <= top) ? 'max-heap' : 'heap'
}

/** A std::set as the red-black tree GCC keeps it in, values in order underneath; or as just the row. */
function SetPic({ t, vars, name, v, rb, tree, flip, changed }: { t: Trace; vars: Vars; name: string; v: string[]; rb?: RbShape; tree: boolean; flip: () => void; changed: Changed }) {
  const row = <Cells t={t} vars={vars} name={name} v={v} changed={changed} kind="set" sorted />
  if (!rb) return row
  const tags = new Map<number, string>()
  for (const p of pointersInto(t, vars, name, 0, v.length)) tags.set(p.i, [tags.get(p.i), p.name].filter(Boolean).join(', '))
  const height = v.length ? Math.max(...depths(rb)) + 1 : 0
  return (
    <div className="run-col">
      <span className="run-kind">{tree ? `red-black tree, height ${height}` : 'set'}<button className="run-view" onPointerDown={e => e.stopPropagation()} onClick={flip} title={tree ? 'Show only the values in order' : 'Show the red-black tree GCC keeps it in'}>{tree ? 'As a row' : 'As a tree'}</button></span>
      {tree && v.length > 0 && <RbTree v={v} s={rb} tags={tags} cls={i => (hot(changed, name, i) ? 'seen' : '')} step={changed} />}
      {row}
    </div>
  )
}

/** A whole number as the bits of a mask, ones lit, the lowest bit on the right. */
function Bits({ value, width }: { value: string; width: number }) {
  const b = Number(value).toString(2).padStart(width, '0')
  return <span className="run-bits" title={`Bits ${[...b].reverse().flatMap((c, i) => (c === '1' ? [i] : [])).join(', ') || 'none'} are set`}>{[...b].map((c, i) => <i key={i} className={c === '1' ? 'on' : ''}>{c}</i>)}</span>
}

function Grid({ t, vars, name, v, changed }: { t: Trace; vars: Vars; name: string; v: string[][]; changed: Changed }) {
  const rows = pointersInto(t, vars, name, 0, v.length), cols = pointersInto(t, vars, name, 1, Math.max(0, ...v.map(r => r.length)))
  const was = useRef(v)
  const prev = was.current
  useLayoutEffect(() => { was.current = v }, [v])
  const b = useTurn(changed)
  return (
    <div className="run-grid">
      <div className="gridhead">{v[0]?.map((_, c) => <span key={c} className={`idx${cols.some(p => p.i === c) ? ' here' : ''}`}>{cols.filter(p => p.i === c).map(p => p.name).join() || c}</span>)}</div>
      {v.map((r, i) => (
        <div key={i} className="cells">
          <span className={`idx side${rows.some(p => p.i === i) ? ' here' : ''}`}>{rows.filter(p => p.i === i).map(p => p.name).join() || i}</span>
          {r.map((x, c) => <div key={c} className={`cell${changed[name] && prev[i]?.[c] !== x ? ` marked beat-${b}` : ''}${rows.some(p => p.i === i) && cols.some(p => p.i === c) ? ' within' : ''}`} data-long={x.length > 4 || undefined}>{x}</div>)}
        </div>
      ))}
    </div>
  )
}

function GraphPic({ t, vars, name, v, at, changed }: { t: Trace; vars: Vars; name: string; v: Val; at: Map<number, Node>; changed: Changed }) {
  const g = asGraph(name, v, t.hints)
  if (!g) return null
  const size = v.t === 'rows' ? v.v.length : 0
  // A list with one entry per node (dist, color...) belongs next to the nodes.
  const alongside = Object.entries(vars).find(([k, x]) => x.t === 'list' && x.v.length === size && t.pointers.some(p => p[0] === k))
  const badge = alongside && (alongside[1] as { v: string[] }).v
  const here = new Map<number, string[]>()
  for (const [list, ptr] of t.pointers) {
    const x = vars[list], p = vars[ptr]
    if (!x || x.t === 'scalar' || x.t === 'big' || x.v.length !== size || p?.t !== 'scalar' || !/^\d+$/.test(p.v)) continue
    const names = here.get(+p.v) ?? []
    if (!names.includes(ptr)) here.set(+p.v, [...names, ptr])
  }
  const pts = [...at.values()]
  const b = useTurn(changed)
  return (
    <div className="graph-pic" style={{ width: Math.max(...pts.map(p => p.x)) + R + 14, height: Math.max(...pts.map(p => p.y)) + R + 20 }}>
      <svg overflow="visible" width={1} height={1}>
        <defs><marker id={`run-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className="arrow" /></marker></defs>
        {g.edges.map((e, i) => {
          const a = at.get(e.a), b = at.get(e.b)
          if (!a || !b) return null
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
          return <line key={i} x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * (R + 1)} y2={b.y - uy * (R + 1)} className={`edge${here.has(e.a) && here.has(e.b) ? ' on' : ''}`} markerEnd={g.directed ? `url(#run-${name})` : undefined} />
        })}
      </svg>
      {g.edges.map((e, i) => { const a = at.get(e.a), b = at.get(e.b); return e.w && a && b ? <span key={i} className="weight" style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}>{e.w}</span> : null })}
      {pts.map(p => (
        <div key={p.id} className={`node${here.has(p.id) ? ' root' : ''}`} style={{ left: p.x - R, top: p.y - R, width: R * 2, height: R * 2 }}>
          {p.id}
          {badge && <span className={`dist${hot(changed, alongside[0], p.id) ? ` fresh beat-${b}` : ''}`}>{badge[p.id]}</span>}
          {here.has(p.id) && <span className="tag">{here.get(p.id)!.join(', ')}</span>}
        </div>
      ))}
    </div>
  )
}

/** Draws what the variables hold: lists as arrays, neighbour lists as graphs, the rest as values. */
export function Drawing({ t, vars, changed, at }: { t: Trace; vars: Vars; changed: Changed; /** where the nodes go, when that is already decided */ at?: Places }) {
  const places = useMemo(() => at ?? placeGraphs(t), [t, at])
  const isPointer = new Set(t.pointers.map(p => p[1])), isList = new Set(t.pointers.map(p => p[0]))
  const names = Object.keys(vars).filter(k => k !== '_')
  // An iterator is drawn as a pointer into its container, so it gets no chip of its own.
  const chips = names.filter(k => { const v = vars[k]!; return v.t === 'scalar' && !v.iter && !(v.chars && isList.has(k)) })
  // Sets drawn as trees: a hint decides at first, a click after that.
  const [trees, setTrees] = useState<Record<string, boolean>>({})
  const said = (k: string) => t.hints?.as[k]
  const b = useTurn(changed)
  return (
    <div className="run-draw">
      {names.map(k => {
        const v = vars[k]!
        const body = v.t === 'big' ? <span className="none">{v.n.toLocaleString('en')} items, too many to draw</span>
          : v.t === 'rows' ? (places[k] && asGraph(k, v, t.hints) ? <GraphPic t={t} vars={vars} name={k} v={v} at={places[k]!} changed={changed} /> : <Grid t={t} vars={vars} name={k} v={v.v} changed={changed} />)
          : v.t === 'dict' ? <div className="cells">{v.v.map(([a, y], i) => <div key={a} className="slot"><span className="idx key">{a}</span><div className={`cell${hot(changed, k, i) ? ` marked beat-${b}` : ''}`} data-long={y.length > 4 || undefined}>{y}</div></div>)}{!v.v.length && <span className="none">empty</span>}</div>
          : v.t === 'scalar' ? (v.chars && isList.has(k) ? <Cells t={t} vars={vars} name={k} v={v.chars} changed={changed} kind="list" /> : null)
          : v.t === 'heap' && said(k) !== 'plain' ? <HeapPic t={t} vars={vars} name={k} v={v.v} ary={v.ary} kind={`${v.min ? 'min-heap' : v.ary ? 'heap' : 'max-heap'}${v.ary && v.ary > 2 ? `, ${v.ary} children each` : ''}`} changed={changed} />
          : v.t === 'list' && /heap/.test(said(k) ?? '') ? <HeapPic t={t} vars={vars} name={k} v={v.v} kind={heapKind(v.v, said(k)!)} changed={changed} />
          : v.t === 'set' && v.sorted ? <SetPic t={t} vars={vars} name={k} v={v.v} rb={said(k) === 'plain' ? undefined : v.rb} tree={trees[k] ?? said(k) === 'tree'} flip={() => setTrees(s => ({ ...s, [k]: !(s[k] ?? said(k) === 'tree') }))} changed={changed} />
          : v.t === 'list' && asForest(t, k, v) ? <ForestPic t={t} vars={vars} name={k} v={v.v} f={asForest(t, k, v)!} changed={changed} />
          : <Cells t={t} vars={vars} name={k} v={v.v} changed={changed} kind={v.t === 'heap' ? 'list' : v.t} />
        return body && <div key={k} className="run-row"><span className="run-name">{k}</span>{body}</div>
      })}
      {chips.length > 0 && <div className="run-chips">{chips.map(k => <span key={k} className={`${changed[k] ? `fresh beat-${b}` : ''}${isPointer.has(k) ? ' point' : ''}`}>{k} <b>{(vars[k] as { v: string }).v}</b>{maskWidth(t, k, vars[k]!) > 0 && <Bits value={(vars[k] as { v: string }).v} width={maskWidth(t, k, vars[k]!)} />}</span>)}</div>}
    </div>
  )
}

/** Says that a long loop's remaining rounds ran in one go, so the jump in the values makes sense. */
export function Folded({ ran, last, rounds }: { ran: number | null; last?: boolean; rounds?: number }) {
  const many = ran === null ? '' : `${ran.toLocaleString('en')} more ${ran === 1 ? 'round' : 'rounds'}`
  const said = last ? `This loop ran ${many} without being recorded. Its last round comes next, step by step.`
    : ran === null ? 'The rest of this loop ran without being recorded. The values are as it left them.'
    : `This loop ran ${many} without being recorded. The values are as it left them.`
  return <p className="run-folded" role="status">{said}{rounds ? <span className="quiet">{` Each loop shows its first ${rounds} rounds, as the whole run didn't fit in one recording.`}</span> : null}</p>
}

/** The calls that are running, the newest last. A call slides in when it starts. */
export function Stack({ calls, most = Infinity }: { calls: string[]; /** only the newest ones */ most?: number }) {
  const skip = Math.max(0, calls.length - most)
  return <div className="run-stack">{calls.slice(skip).map((s, i) => <span key={`${skip + i}:${s}`}>{s}</span>)}</div>
}

/** Scales its contents up to fill the space, and never grows back mid-page, so nothing jumps between steps. */
export function Fit({ max, reset, children }: { max: number; reset: string; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null)
  const low = useRef({ reset: '', z: Infinity })
  const [z, setZ] = useState(1)
  useLayoutEffect(() => {
    const o = outer.current!, i = inner.current!
    const run = () => {
      const key = `${reset}|${o.clientWidth}x${o.clientHeight}`
      if (low.current.reset !== key) low.current = { reset: key, z: Infinity }
      const next = Math.max(0.45, Math.min(max, low.current.z, (o.clientWidth - 8) / i.offsetWidth, (o.clientHeight - 8) / i.offsetHeight))
      low.current.z = next
      setZ(next)
    }
    const watch = new ResizeObserver(run)
    watch.observe(o); watch.observe(i)
    run()
    return () => watch.disconnect()
  }, [max, reset])
  return <div ref={outer} className="fit-box"><div ref={inner} className="fit-in" style={{ transform: `scale(${z})` }}>{children}</div></div>
}

/** What the program has printed so far, with what this step printed marked. Shown from the start, so its place doesn't jump. */
function Printed({ out, from, to, lines }: { out: string; from: number; to: number; /** lines of code above it, which set the size of the text */ lines: number }) {
  const box = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [to])
  const was = out.slice(0, from), now = out.slice(from, to)
  // A step that only prints a space or ends the line would otherwise show nothing.
  const fresh = now.trim() ? now.trimEnd() : now.replace(/ /g, '␣').replace(/\r?\n/g, '↵\n').trimEnd()
  return (
    <div className="run-out" style={{ '--lines': lines } as React.CSSProperties}>
      <span>{now || was.trim() ? 'Printed' : 'Nothing printed yet'}</span>
      {(was.trim() || fresh) && <pre ref={box}>{now ? was : was.trimEnd()}{fresh && <mark key={from}>{fresh}</mark>}</pre>}
    </div>
  )
}

/** The program with the line of this step lit, and below it what it printed, which stays in sight however long the program is. */
export function CodeSide({ t, frame, code, lang, hidden }: { t: Trace; frame: Frame | undefined; code: string; lang?: RunLang; hidden?: boolean }) {
  const line = frame?.line ?? t.error?.line ?? null
  return (
    <>
      <div className="code-scroll"><CodeLines code={code} lang={lang} line={line} to={frame && quietAt(t.hints?.quiet, frame.line)?.[1]} /></div>
      {frame && t.out && <Printed out={t.out} from={frame.outBefore} to={hidden ? frame.outBefore : frame.out} lines={code.trimEnd().split('\n').length} />}
    </>
  )
}

export function CodeLines({ code, line, to, lang }: { code: string; line: number | null; /** the last line of a skipped part that starts here */ to?: number; lang?: RunLang }) {
  const lines = useMemo(() => {
    const out: React.ReactNode[][] = [[]]
    highlightCode(code, (lang === 'cpp' ? cppLanguage : lang === 'csharp' ? csharpLanguage : pythonLanguage).parser.parse(code), classHighlighter, (text, cls) => { out.at(-1)!.push(<span key={out.at(-1)!.length} className={cls}>{text}</span>) }, () => { out.push([]) })
    while (out.length > 1 && !out.at(-1)!.length) out.pop()
    return out
  }, [code, lang])
  const at = useRef<HTMLDivElement>(null)
  // Only the code itself may scroll: on a board, scrollIntoView would move the whole board too.
  useLayoutEffect(() => {
    const el = at.current, box = el?.parentElement?.parentElement
    if (!el || !box) return
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), zoom = b.height / box.offsetHeight || 1
    // A scrollbar along the bottom covers what is under it.
    const bottom = b.top + box.clientHeight * zoom
    // A skipped part shows whole when it fits, and from its first line when it doesn't.
    const end = [...el.parentElement!.querySelectorAll('.now')].at(-1)!.getBoundingClientRect().bottom
    if (a.top < b.top) box.scrollTop -= (b.top - a.top) / zoom
    else if (end > bottom) box.scrollTop += Math.min(end - bottom, a.top - b.top) / zoom
  }, [line, to])
  return <div className="lines" style={{ '--lines': lines.length } as React.CSSProperties}>{lines.map((l, i) => <div key={i} ref={i + 1 === line ? at : undefined} className={line !== null && i + 1 >= line && i + 1 <= (to ?? line) ? 'now' : ''}><i>{i + 1}</i><code>{l.length ? l : ' '}</code></div>)}</div>
}

/** One step, exactly as the audience sees it. */
export function Stage({ t, frame, code, lang, id, say, ask, hidden, big, side }: {
  t: Trace; frame: Frame; code: string; lang?: RunLang; id: string; say?: string; ask?: string
  /** a question is waiting: show the moment before the line runs */
  hidden: boolean; big?: boolean; side?: React.ReactNode
}) {
  const vars = hidden ? frame.before : frame.after
  return (
    <div className={`stage${big ? ' big' : ''}`}>
      <div className={`stage-draw${frame.ran !== undefined && !hidden ? ' has-fold' : ''}`}>
        {frame.ran !== undefined && !hidden && <Folded ran={frame.ran} last={frame.last} {...(t.folded ? { rounds: t.folded } : {})} />}
        <Fit max={big ? 2.4 : 1.35} reset={id}><Drawing t={t} vars={vars} changed={hidden ? NOTHING : frame.changed} /></Fit>
        {frame.stack.length > 0 && <Stack calls={frame.stack} />}
      </div>
      <div className="stage-code">{side ?? <CodeSide t={t} frame={frame} code={code} lang={lang} hidden={hidden} />}</div>
      {(hidden ? ask : say) && <div className={`stage-say md${hidden ? ' asking' : ''}`} aria-live="polite" dangerouslySetInnerHTML={{ __html: renderNote((hidden ? ask : say)!) }} />}
    </div>
  )
}
