import { useState } from 'react'
import type { PointerEvent as RPointer, ReactNode } from 'react'
import { piTicks, sample, short, tick, ticks } from '../../shared/plot.ts'
import type { Obj } from './model.ts'
import { drag } from './objects.tsx'
import type { ViewProps } from './Structures.tsx'
import { FOOT, formulas, HEAD, okName, PLOT, plotFacts, sliderOf, windowOf } from './plots.ts'
import type { PlotObj } from './plots.ts'
import './plots.css'

const SUB = ['₁', '₂', '₃', '₄']
const label = (o: PlotObj, i: number) => `y${o.fns.length > 1 ? SUB[i] : ''}`
/** Room for the numbers on the left and below. */
const PAD = { l: 44, r: 12, t: 10, b: 24 }

export function PlotView({ o, zoom, change, commit }: ViewProps<PlotObj>) {
  const [hover, setHover] = useState<number | null>(null)
  const win = windowOf(o), s = sliderOf(o), read = formulas(o)
  const vars: Record<string, number> = s ? { [s.name]: s.value } : {}
  const W = o.w, H = o.h, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b
  const onSize = (e: RPointer) => {
    e.stopPropagation()
    const w0 = o.w, h0 = o.h
    drag(e, zoom, (dx, dy) => change({ ...o, w: Math.round(Math.max(PLOT.minW, Math.min(PLOT.maxW, w0 + dx))), h: Math.round(Math.max(PLOT.minH, Math.min(PLOT.maxH, h0 + dy))) }, true), moved => { if (moved) commit() })
  }
  let body: ReactNode = <text x={W / 2} y={H / 2} className="plot-note">The window can't be read: see the tools above.</text>
  if (win) {
    const X = (x: number) => PAD.l + (x - win.x0) / (win.x1 - win.x0) * iw
    const Y = (y: number) => PAD.t + (win.y1 - y) / (win.y1 - win.y0) * ih
    const xt: [number, string][] = o.pi ? piTicks(win.x0, win.x1) : ticks(win.x0, win.x1, Math.max(3, Math.round(iw / 80))).map(v => [v, tick(v)])
    const yt = ticks(win.y0, win.y1, Math.max(3, Math.round(ih / 50)))
    const zeroY = win.y0 <= 0 && win.y1 >= 0 ? Y(0) : null, zeroX = win.x0 <= 0 && win.x1 >= 0 ? X(0) : null
    const at = hover === null ? null : win.x0 + (hover - PAD.l) / iw * (win.x1 - win.x0)
    body = <>
      <defs><clipPath id={`clip-${o.id}`}><rect x={PAD.l} y={PAD.t} width={iw} height={ih} /></clipPath></defs>
      {xt.map(([v]) => <line key={`gx${v}`} className="plot-grid" x1={X(v)} x2={X(v)} y1={PAD.t} y2={PAD.t + ih} />)}
      {yt.map(v => <line key={`gy${v}`} className="plot-grid" x1={PAD.l} x2={PAD.l + iw} y1={Y(v)} y2={Y(v)} />)}
      {zeroY !== null && <line className="plot-axis" x1={PAD.l} x2={PAD.l + iw} y1={zeroY} y2={zeroY} />}
      {zeroX !== null && <line className="plot-axis" x1={zeroX} x2={zeroX} y1={PAD.t} y2={PAD.t + ih} />}
      {xt.map(([v, t]) => v !== 0 && <text key={`tx${v}`} className="plot-tick" x={X(v)} y={H - 6} textAnchor="middle">{t}</text>)}
      {yt.map(v => <text key={`ty${v}`} className="plot-tick" x={PAD.l - 6} y={Y(v) + 4} textAnchor="end">{tick(v)}</text>)}
      <g clipPath={`url(#clip-${o.id})`}>
        {read.map((r, i) => 'error' in r ? null : sample(r.f, vars, win.x0, win.x1, win.y0, win.y1, Math.min(800, Math.max(200, Math.round(iw)))).map((run, k) =>
          <polyline key={`${i}-${k}`} className={`plot-line k${i}`} points={run.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')} />))}
      </g>
      {at !== null && <>
        <line className="plot-hover" x1={hover!} x2={hover!} y1={PAD.t} y2={PAD.t + ih} />
        <text className="plot-read" x={Math.min(hover! + 6, W - 90)} y={PAD.t + ih - 6}>x = {short(at)}</text>
        {read.map((r, i) => {
          if ('error' in r) return null
          const y = r.f({ ...vars, x: at })
          if (!Number.isFinite(y) || y < win.y0 || y > win.y1) return null
          return <g key={i}><circle className={`plot-dot k${i}`} cx={hover!} cy={Y(y)} r={4.5} /><text className="plot-read" x={Math.min(hover! + 8, W - 90)} y={Y(y) - 8}>{short(y)}</text></g>
        })}
      </>}
    </>
  }
  const point = (e: RPointer<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W
    setHover(x >= PAD.l && x <= PAD.l + iw ? x : null)
  }
  return (
    <div className="plot" style={{ width: W, height: HEAD + H + (o.slider ? FOOT : 0) }}>
      <div className="plot-head">
        {o.fns.map((f, i) => {
          const r = read[i]!
          return <span key={i} className={`plot-key k${i}${'error' in r ? ' bad' : ''}`} title={'error' in r ? r.error : undefined}><i aria-hidden="true" />{label(o, i)} = {f || '…'}</span>
        })}
      </div>
      <svg width={W} height={H} style={{ top: HEAD }} onPointerMove={point} onPointerLeave={() => setHover(null)} role="img" aria-label={`Plot of ${o.fns.join(', ')}`}>{body}</svg>
      {o.slider && (
        <label className="plot-slider" style={{ top: HEAD + H }} onPointerDown={e => e.stopPropagation()}>
          <span>{s ? `${s.name} = ${short(s.value)}` : 'Slider'}</span>
          {s && <input type="range" min={s.min} max={s.max} step={s.step} value={s.value} aria-label={`Value of ${s.name}`}
            onChange={e => change({ ...o, slider: { ...o.slider!, value: Number(e.target.value) } }, true)} onPointerUp={commit} onKeyUp={commit} />}
        </label>
      )}
      <div className="plot-size" title="Drag to resize" onPointerDown={onSize} />
    </div>
  )
}

/** A text box in the tools that changes the plot as you type. */
function Text({ label, value, set, done, wide }: { label: string; value: string; set: (v: string) => void; done: () => void; wide?: boolean }) {
  return (
    <label className="plot-field">
      <span>{label}</span>
      <input className="bar-field" spellCheck={false} autoComplete="off" maxLength={PLOT.text} value={value} size={wide ? Math.max(12, Math.min(40, value.length + 2)) : Math.max(4, value.length + 1)}
        onChange={e => set(e.target.value)} onBlur={done} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
    </label>
  )
}

type Button = (label: string, run: () => void, title?: string, on?: boolean) => ReactNode
export function plotTools(o: PlotObj, change: (o: Obj, transient?: boolean) => void, commit: () => void, b: Button): { tools: ReactNode; facts: string[]; hint: string } {
  const live = (next: PlotObj) => change(next, true)
  const bound = (k: number, name: string) => <Text key={name} label={name} value={o.range[k]!} done={commit} set={v => live({ ...o, range: o.range.map((r, j) => (j === k ? v : r)) as PlotObj['range'] })} />
  return {
    tools: <>
      {o.fns.map((f, i) => <Text key={`f${i}`} wide label={`${label(o, i)} =`} value={f} done={commit} set={v => live({ ...o, fns: o.fns.map((g, j) => (j === i ? v : g)) })} />)}
      {o.fns.length < PLOT.fns && b('+ Formula', () => change({ ...o, fns: [...o.fns, 'x'] }))}
      {o.fns.length > 1 && b('− Formula', () => change({ ...o, fns: o.fns.slice(0, -1) }), `Removes ${label(o, o.fns.length - 1)}`)}
      {bound(0, 'x from')}{bound(1, 'to')}{bound(2, 'y from')}{bound(3, 'to')}
      {b('π marks', () => change({ ...o, pi: !o.pi || undefined }), 'Marks the x axis at multiples of π', !!o.pi)}
      {b('Slider', () => change({ ...o, slider: o.slider ? undefined : { name: 'n', min: '1', max: '10', value: 3 } }), 'A letter you can change with a slider, such as n in prod(k, 1, n, …)', !!o.slider)}
      {o.slider && <>
        <Text label="Letter" value={o.slider.name} done={commit} set={v => { const name = v.trim().slice(0, 1); if (!name || okName(name)) live({ ...o, slider: { ...o.slider!, name } }) }} />
        <Text label="from" value={o.slider.min} done={commit} set={v => live({ ...o, slider: { ...o.slider!, min: v } })} />
        <Text label="to" value={o.slider.max} done={commit} set={v => live({ ...o, slider: { ...o.slider!, max: v } })} />
      </>}
    </>,
    facts: plotFacts(o),
    hint: 'Formulas in x, such as sin(x)/x, x^2/6 or sum(k, 1, n, 1/k^2). π can be typed as pi. Point at the plot to read values.',
  }
}
