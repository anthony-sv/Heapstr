import { memo } from 'react'
import type { Preview } from '../shared/preview.ts'
import { curveOf } from './board/arrows.ts'
import { bounds, box, CELL, drawOrder, isErased, R } from './board/model.ts'
import type { Obj, StrokeObj } from './board/model.ts'
import { outline, strokeOf, textArea } from './board/shapes.ts'
import { markColor, penColor } from './theme.ts'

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
      const rows = o.type === 'array' ? [o.cells] : o.rows
      const marked = (r: number, c: number) => (o.type === 'array' ? o.marks.includes(c) : o.marks.includes(`${r},${c}`))
      return (
        <g transform={`translate(${o.x} ${o.y})`}>
          {rows.map((row, r) => row.map((v, c) => (
            <g key={`${r},${c}`}>
              <rect x={c * CELL} y={r * CELL} width={CELL} height={CELL} className={`t-cell${marked(r, c) ? ' on' : ''}${v === '#' ? ' wall' : ''}`} />
              {v !== '.' && v !== '#' && <text x={c * CELL + CELL / 2} y={r * CELL + CELL / 2 + 6} className="t-mono mid">{v.slice(0, 4)}</text>}
            </g>
          )))}
          {o.type === 'array' && o.pointers.map((p, i) => <text key={i} x={p.i * CELL + CELL / 2} y={CELL + 42} className="t-mono mid amber">{p.name}</text>)}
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

const noteLines = (text: string) => text.split('\n').filter(l => l.trim() && !/^\|[-| ]+\|$/.test(l)).slice(0, 12).map(l => ({ bold: /^#+ |^\*\*/.test(l), text: plain(l.replace(/^#+ /, '').replace(/^- /, '• ')).slice(0, 60) }))
/** Notes are measured by what's drawn here, not by their Markdown. */
const size = (o: Obj) => {
  if (o.type !== 'text') return box(o)
  const l = noteLines(o.text)
  return { x: o.x, y: o.y, w: Math.max(40, ...l.map(q => q.text.length * 8.7)), h: l.length * 27 }
}

/** A small picture of what's inside, drawn from the real thing. */
export const Thumb = memo(function Thumb({ p }: { p: Preview }) {
  if (p?.kind === 'board') {
    const objs = p.objs as Obj[], b = bounds(objs, size)
    if (b) {
      // Never magnify a nearly empty board, and keep the picture's 16:10 shape.
      const w = Math.max(b.w + 80, (b.h + 60) * 1.6, 420), h = w / 1.6
      return <svg className="thumb" viewBox={`${b.x + b.w / 2 - w / 2} ${b.y + b.h / 2 - h / 2} ${w} ${h}`} aria-hidden="true">{drawOrder(objs).map(o => <Mini key={o.id} o={o} />)}</svg>
    }
  }
  if (p?.kind === 'code') return <pre className="thumb code" aria-hidden="true">{p.lines.join('\n')}</pre>
  if (p?.kind === 'text') return <div className="thumb words" aria-hidden="true">{p.text}</div>
  return <div className="thumb" aria-hidden="true" />
})
