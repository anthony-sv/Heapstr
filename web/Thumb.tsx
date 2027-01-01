import { memo } from 'react'
import type { Preview } from '../shared/preview.ts'
import { curveOf } from './board/arrows.ts'
import { bounds, box, CELL, drawOrder, isErased, outer, R, turnOf, turnSvg } from './board/model.ts'
import type { Obj, StrokeObj } from './board/model.ts'
import { outline, strokeOf, textArea } from './board/shapes.ts'
import { arcsOf } from './board/flow.ts'
import { binary, BOX, maskLayout } from './board/masks.ts'
import { buildTrie, CHIP, trieLayout } from './board/tries.ts'
import { forest, hullOf, ROW, treeOf, UNIT } from './board/structures.ts'
import { hashTable, ROWH, setLayout, sortedOf } from './board/sets.ts'
import { seqLayout } from './board/seqs.ts'
import { formulas, headOf, plotHeight, sliderOf, windowOf } from './board/plots.ts'
import { sample } from '../shared/plot.ts'
import { markColor, penColor, useTheme } from './theme.ts'

/** Formulas and Markdown as plain words; nobody reads them at this size. */
const plain = (s: string) => s
  .replace(/\$\$?([^$]*)\$\$?/g, (_, t: string) => t.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2').replace(/\\([a-zA-Z]+) ?/g, '$1 ').replace(/[{}\\]/g, ''))
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '')

/** Breaks a stroke wherever it was rubbed out. */
function pieces(s: StrokeObj): string[] {
  const out: string[][] = [[]]
  for (const [x, y] of s.points as [number, number][]) {
    if (!isErased(s, x + s.x, y + s.y)) out.at(-1)!.push(`${x + s.x} ${y + s.y}`)
    else if (out.at(-1)!.length) out.push([])
  }
  return out.filter(p => p.length > 1).map(p => `M${p.join('L')}`)
}

function Label({ text, x, y, over }: { text?: string; x: number; y: number; over?: boolean }) {
  if (!text) return null
  const lines = plain(text).split('\n').slice(0, 4).map(l => l.slice(0, 40))
  return <text className={`t-note t-label${over ? ' over' : ''}`}>{lines.map((l, i) => <tspan key={i} x={x} y={y + 6 + (i - (lines.length - 1) / 2) * 24}>{l}</tspan>)}</text>
}

function Mini({ o }: { o: Obj }) {
  switch (o.type) {
    case 'array':
    case 'grid': {
      const n = o.type === 'array' ? o.cells.length : 0, tall = o.type === 'array' && o.tall, spot = (i: number) => (tall === 'up' ? n - 1 - i : i)
      const rows = o.type !== 'array' ? o.rows : tall ? o.cells.map((_, r) => [o.cells[spot(r)]!]) : [o.cells]
      const marked = (r: number, c: number) => (o.type === 'array' ? o.marks.includes(tall ? spot(r) : c) : o.marks.includes(`${r},${c}`))
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {rows.map((row, r) => row.map((v, c) => (
            <g key={`${r},${c}`}>
              <rect x={c * CELL} y={r * CELL} width={CELL} height={CELL} className={`t-cell${marked(r, c) ? ' on' : ''}${v === '#' ? ' wall' : ''}`} />
              {v !== '.' && v !== '#' && <text x={c * CELL + CELL / 2} y={r * CELL + CELL / 2 + 6} className="t-mono mid">{v.slice(0, 4)}</text>}
            </g>
          )))}
          {o.type === 'array' && o.pointers.map((p, i) => <text key={i} x={tall ? CELL + 38 : p.i * CELL + CELL / 2} y={tall ? (spot(p.i) + 0.5) * CELL + 6 : CELL + 42} className="t-mono mid amber">{p.name}</text>)}
        </g>
      )
    }
    case 'graph': {
      const at = new Map(o.nodes.map(n => [n.id, n]))
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {o.edges.map((e, i) => { const a = at.get(e.a), b = at.get(e.b); return a && b ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="t-edge" /> : null })}
          {o.nodes.map(n => <g key={n.id}><circle cx={n.x} cy={n.y} r={R} className="t-node" /><text x={n.x} y={n.y + 5} className="t-mono mid">{n.id}</text></g>)}
        </g>
      )
    }
    case 'seg': {
      const t = treeOf(o)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {t.bars.filter(b => !b.leaf).map(b => <g key={b.id}><rect x={b.l * CELL + 3} y={b.row * ROW} width={(b.r - b.l + 1) * CELL - 5} height={33} rx={7} className={b.use === 'take' ? 't-cell on' : 't-node'} /><text x={((b.l + b.r + 1) / 2) * CELL} y={b.row * ROW + 22} className="t-mono mid">{b.value.slice(0, 4 * (b.r - b.l + 1))}</text></g>)}
          {o.cells.map((c, i) => <g key={i}><rect x={i * CELL} y={t.rows * ROW} width={CELL} height={CELL} className={`t-cell${t.bars.some(b => b.leaf && b.l === i && b.use === 'take') ? ' on' : ''}`} /><text x={i * CELL + CELL / 2} y={t.rows * ROW + CELL / 2 + 6} className="t-mono mid">{c.slice(0, 4)}</text></g>)}
        </g>
      )
    }
    case 'seq': {
      const l = seqLayout(o)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {l.nodes.slice(1).map((p, i) => <line key={i} x1={l.nodes[i >> 1]!.x} y1={l.nodes[i >> 1]!.y} x2={p.x} y2={p.y} className="t-edge" />)}
          {l.nodes.map((p, i) => <g key={i}><circle cx={p.x} cy={p.y} r={R} className="t-node" /><text x={p.x} y={p.y + 5} className="t-mono mid">{o.items[i]!.slice(0, 4)}</text></g>)}
          {o.kind === 'stack' && <path d={`M0 0V${l.h - 30}H${CELL}V0`} className="t-edge" fill="none" />}
          {l.cells.map((c, i) => <g key={`c${i}`}><rect x={c.x} y={c.y} width={CELL} height={CELL} className="t-cell" /><text x={c.x + CELL / 2} y={c.y + 27} className="t-mono mid">{o.items[i]!.slice(0, 4)}</text></g>)}
        </g>
      )
    }
    case 'dsu': {
      const { at, table } = forest(o)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {o.parent.map((p, i) => { const a = at[i]!, b = at[p - 1]; return b && p !== i + 1 ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="t-edge" /> : null })}
          {at.map((p, i) => <g key={i}><circle cx={p.x} cy={p.y} r={R} className="t-node" /><text x={p.x} y={p.y + 5} className="t-mono mid">{i + 1}</text></g>)}
          {[o.parent, o.size].map((v, r) => v.map((x, i) => <g key={`${r},${i}`}><rect x={i * CELL} y={table + r * CELL} width={CELL} height={CELL} className="t-cell" /><text x={i * CELL + CELL / 2} y={table + r * CELL + 27} className="t-mono mid">{x}</text></g>))}
        </g>
      )
    }
    case 'points': {
      const at = ([x, y]: [number, number]) => `${(x - o.x0) * UNIT} ${(o.y1 - y) * UNIT}`
      const x = Math.max(o.x0, 0), y = Math.max(o.y0, 0)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          <path d={`M${at([x, o.y1])}L${at([x, o.y0])}M${at([o.x0, y])}L${at([o.x1, y])}`} className="t-edge" />
          {o.hull && o.pts.length > 1 && <path d={`M${hullOf(o.pts).map(at).join('L')}Z`} className="t-node" />}
          {o.edges.map(([a, b], i) => (o.pts[a] && o.pts[b] ? <path key={i} d={`M${at(o.pts[a])}L${at(o.pts[b])}`} className="t-edge" /> : null))}
          {o.pts.map((p, i) => <circle key={i} cx={(p[0] - o.x0) * UNIT} cy={(o.y1 - p[1]) * UNIT} r={6} className="t-mono" />)}
        </g>
      )
    }
    case 'trie': {
      const t = buildTrie(o.words), l = trieLayout(o, t)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {t.slice(1).map(n => <line key={n.id} x1={l.at[n.up]!.x} y1={l.at[n.up]!.y} x2={l.at[n.id]!.x} y2={l.at[n.id]!.y} className="t-edge" />)}
          {t.map(n => <g key={n.id}><circle cx={l.at[n.id]!.x} cy={l.at[n.id]!.y} r={R} className={n.ends ? 't-cell on' : 't-node'} /><text x={l.at[n.id]!.x} y={l.at[n.id]!.y + 5} className="t-mono mid">{n.letter}</text></g>)}
          {o.words.map((w, i) => <text key={i} x={l.chips[i]!.x + l.chips[i]!.w / 2} y={l.chips[i]!.y + CHIP / 2 + 5} className="t-mono mid">{w}</text>)}
        </g>
      )
    }
    case 'flow': {
      const at = new Map(o.nodes.map(n => [n.id, n]))
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {arcsOf(o).map((e, i) => { const a = at.get(e.a)!, b = at.get(e.b)!; return <g key={i}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="t-edge" /><text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 5} className="t-mono mid">{e.label}</text></g> })}
          {o.nodes.map(n => <g key={n.id}><circle cx={n.x} cy={n.y} r={R} className={n.id === o.s || n.id === o.t ? 't-cell on' : 't-node'} /><text x={n.x} y={n.y + 5} className="t-mono mid">{n.id}</text></g>)}
        </g>
      )
    }
    case 'set': {
      const cell = (v: string, x: number, y: number, k: string) => <g key={k}><rect x={x} y={y} width={CELL} height={CELL} className="t-cell" /><text x={x + CELL / 2} y={y + 27} className="t-mono mid">{v.slice(0, 4)}</text></g>
      if (!o.hash) return <g transform={`translate(${o.x} ${o.y + 22})`}>{sortedOf(o).map((v, i) => cell(v, i * CELL, 0, String(i)))}</g>
      const t = hashTable(o)
      return <g transform={`translate(${o.x} ${o.y + 22})`}>{setLayout(o).rows.flatMap((b, r) => (t.chains.get(b) ?? []).map((v, k) => cell(v, 44 + k * (CELL + 18), r * ROWH, `${b},${k}`)))}</g>
    }
    case 'mask': {
      const l = maskLayout(o), n = o.names.length
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {o.names.map((_, i) => <g key={i}><rect x={(n - 1 - i) * CELL} y={l.bits} width={CELL} height={CELL} className="t-cell" /><text x={(n - i - 0.5) * CELL} y={l.bits + 27} className="t-mono mid">{o.m >> i & 1}</text></g>)}
          {l.cells.map(c => <g key={c.m}><rect x={c.x} y={c.y} width={l.wide} height={BOX} rx={7} className={c.m === o.m ? 't-cell on' : 't-node'} /><text x={c.x + l.wide / 2} y={c.y + 19} className="t-mono mid">{binary(c.m, n)}</text></g>)}
        </g>
      )
    }
    case 'plot': {
      const HEAD = headOf(o)
      const w = windowOf(o), s = sliderOf(o), vars = s ? { [s.name]: s.value } : {}
      const X = (x: number) => (w ? (x - w.x0) / (w.x1 - w.x0) * o.w : 0), Y = (y: number) => (w ? HEAD + (w.y1 - y) / (w.y1 - w.y0) * o.h : 0)
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          <rect width={o.w} height={plotHeight(o)} rx={10} className="t-block" />
          {w && formulas(o).map((r, i) => 'error' in r ? null : sample(r.f, vars, w.x0, w.x1, w.y0, w.y1, 120).map((run, k) =>
            <polyline key={`${i}-${k}`} points={run.map(([x, y]) => `${X(x)},${Math.max(HEAD, Math.min(HEAD + o.h, Y(y)))}`).join(' ')} className="t-ink" style={{ stroke: ['var(--accent)', 'var(--bad)', 'var(--good)', 'var(--amber)'][i], fill: 'none' }} />))}
        </g>
      )
    }
    case 'image': return o.src ? <image href={o.src} x={o.x} y={o.y} width={o.w} height={o.h} preserveAspectRatio="none" /> : <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={8} className="t-frame" />
    case 'vars': return <text x={o.x} y={o.y + 22} className="t-mono">{o.vars.map(([k, v]) => `${k} = ${v}`).join('   ')}</text>
    case 'text': return <text className="t-note">{noteLines(o.text).map((l, i) => <tspan key={i} x={o.x} y={o.y + 20 + i * 27} className={l.bold ? 'b' : ''}>{l.text}</tspan>)}</text>
    case 'stroke': return <>{pieces(o).map((d, i) => <path key={i} d={d} className={`t-ink${o.hl ? ' hl' : ''}`} style={{ stroke: o.hl ? markColor(o.color) : penColor(o.color) }} />)}</>
    case 'shape': { const t = textArea(o); return <g transform={`translate(${o.x} ${o.y})`}><path d={outline(o)} className="t-ink" style={{ ...strokeOf(o, 4), stroke: penColor(o.color), fill: o.fill ? penColor(o.color) : 'none', fillOpacity: 0.2 }} /><Label text={o.text} x={t.x + t.w / 2} y={t.y + t.h / 2} /></g> }
    case 'arrow': { const c = curveOf(o); return <g transform={`translate(${o.x} ${o.y})`}><g style={{ stroke: penColor(o.color), fill: penColor(o.color) }}><path d={c.line} className="t-ink" style={strokeOf(o, 4)} />{c.heads.map((h, i) => <path key={i} d={h} style={o.tip === 'open' ? { fill: 'none', strokeWidth: 4 } : undefined} />)}</g><Label text={o.text} x={c.mid[0]} y={c.mid[1]} over /></g> }
    case 'code': return (
      <g transform={`translate(${o.x} ${o.y})`}>
        <rect width={o.w} height={o.h} rx={10} className="t-block" />
        <text className="t-mono">{(o.codes[o.lang] ?? '').split('\n').slice(0, Math.max(0, Math.floor((o.h - 60) / 22))).map((l, i) => <tspan key={i} x={18} y={40 + i * 22} style={{ whiteSpace: 'pre' }}>{l.slice(0, Math.floor(o.w / 11))}</tspan>)}</text>
      </g>
    )
  }
}

const noteLines = (text: string) => text.split('\n').filter(l => l.trim() && !/^\|[-| ]+\|$/.test(l)).slice(0, 12).map(l => ({ bold: /^#+ |^\*\*/.test(l), text: plain(l.replace(/^#+ /, '').replace(/^- /, '• ').replace(/^\|\s*|\s*\|$/g, '').replace(/\s*\|\s*/g, '   ')).slice(0, 90) }))
/** Notes are measured by what's drawn here, not by their Markdown. */
const size = (o: Obj) => {
  if (o.type !== 'text') return box(o)
  const l = noteLines(o.text)
  return { x: o.x, y: o.y, w: Math.max(40, ...l.map(q => q.text.length * 8.7)), h: l.length * 27 }
}

/** A small picture of what's inside, drawn from the real thing. */
export const Thumb = memo(function Thumb({ p }: { p: Preview }) {
  useTheme()
  if (p?.kind === 'board') {
    const objs = p.objs as Obj[], b = bounds(objs, o => outer(o, size))
    if (b) {
      // Never magnify a nearly empty board, and keep the picture's 16:10 shape.
      const w = Math.max(b.w + 80, (b.h + 60) * 1.6, 420), h = w / 1.6
      return <svg className="thumb" viewBox={`${b.x + b.w / 2 - w / 2} ${b.y + b.h / 2 - h / 2} ${w} ${h}`} aria-hidden="true">{drawOrder(objs).map(o => { const t = turnOf(o, size); return t ? <g key={o.id} transform={turnSvg(t)}><Mini o={o} /></g> : <Mini key={o.id} o={o} /> })}</svg>
    }
  }
  if (p?.kind === 'code') return <pre className="thumb code" aria-hidden="true">{p.lines.join('\n')}</pre>
  if (p?.kind === 'text') return <div className="thumb words" aria-hidden="true">{p.text}</div>
  return <div className="thumb" aria-hidden="true" />
})
