import { useState } from 'react'
import type { PointerEvent as RPointer, ReactNode } from 'react'
import { piTicks, readNumber, sample, short, tick, ticks } from '../../shared/plot.ts'
import type { Obj } from './model.ts'
import { drag } from './objects.tsx'
import type { ViewProps } from './Structures.tsx'
import { markTex, toTex } from '../../shared/plottex.ts'
import { MathField, Tex } from './MathField.tsx'
import { FOOT, formulas, headOf, okName, PLOT, plotFacts, sliderOf, windowOf } from './plots.ts'
import type { PlotObj } from './plots.ts'
import './plots.css'

const SUB = ['₁', '₂', '₃', '₄']
const label = (o: PlotObj, i: number) => `y${o.fns.length > 1 ? SUB[i] : ''}`, labelTex = (o: PlotObj, i: number) => `y${o.fns.length > 1 ? `_{${i + 1}}` : ''}`
/** Room for the numbers on the left and below. */
const PAD = { l: 44, r: 12, t: 10, b: 30 }

export function PlotView({ o, zoom, change, commit }: ViewProps<PlotObj>) {
  const [hover, setHover] = useState<number | null>(null)
  const win = windowOf(o), s = sliderOf(o), read = formulas(o)
  const vars: Record<string, number> = s ? { [s.name]: s.value } : {}
  const W = o.w, H = o.h, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b, head = headOf(o)
  const onSize = (e: RPointer) => {
    e.stopPropagation()
    const w0 = o.w, h0 = o.h
    drag(e, zoom, (dx, dy) => change({ ...o, w: Math.round(Math.max(PLOT.minW, Math.min(PLOT.maxW, w0 + dx))), h: Math.round(Math.max(PLOT.minH, Math.min(PLOT.maxH, h0 + dy))) }, true), moved => { if (moved) commit() })
  }
  let marks: ReactNode = null, body: ReactNode = <text x={W / 2} y={H / 2} className="plot-note">The window can't be read: see the tools above.</text>
  if (win) {
    const X = (x: number) => PAD.l + (x - win.x0) / (win.x1 - win.x0) * iw
    const Y = (y: number) => PAD.t + (win.y1 - y) / (win.y1 - win.y0) * ih
    const xt: [number, string][] = o.pi ? piTicks(win.x0, win.x1) : ticks(win.x0, win.x1, Math.max(3, Math.round(iw / 80))).map(v => [v, tick(v)])
    const yt = ticks(win.y0, win.y1, Math.max(3, Math.round(ih / 50)))
    const zeroY = win.y0 <= 0 && win.y1 >= 0 ? Y(0) : null, zeroX = win.x0 <= 0 && win.x1 >= 0 ? X(0) : null
    const at = hover === null ? null : win.x0 + (hover - PAD.l) / iw * (win.x1 - win.x0)
    marks = <>
      {xt.map(([v, t]) => v !== 0 && <Tex key={`tx${v}`} className="plot-mark x" tex={markTex(t)} at={{ left: X(v), top: PAD.t + ih + 4 }} />)}
      {yt.map(v => <Tex key={`ty${v}`} className="plot-mark y" tex={markTex(tick(v))} at={{ left: PAD.l - 7, top: Y(v) }} />)}
      {at !== null && <Tex className="plot-mark read" tex={`x=${markTex(short(at))}`} at={{ left: Math.min(hover! + 6, W - 96), top: PAD.t + ih - 24 }} />}
      {at !== null && read.map((r, i) => {
        const y = 'error' in r ? NaN : r.f({ ...vars, x: at })
        return y >= win.y0 && y <= win.y1 && <Tex key={`r${i}`} className={`plot-mark read k${i}`} tex={markTex(short(y))} at={{ left: Math.min(hover! + 8, W - 76), top: Y(y) - 26 }} />
      })}
    </>
    body = <>
      <defs><clipPath id={`clip-${o.id}`}><rect x={PAD.l} y={PAD.t} width={iw} height={ih} /></clipPath></defs>
      {xt.map(([v]) => <line key={`gx${v}`} className="plot-grid" x1={X(v)} x2={X(v)} y1={PAD.t} y2={PAD.t + ih} />)}
      {yt.map(v => <line key={`gy${v}`} className="plot-grid" x1={PAD.l} x2={PAD.l + iw} y1={Y(v)} y2={Y(v)} />)}
      {zeroY !== null && <line className="plot-axis" x1={PAD.l} x2={PAD.l + iw} y1={zeroY} y2={zeroY} />}
      {zeroX !== null && <line className="plot-axis" x1={zeroX} x2={zeroX} y1={PAD.t} y2={PAD.t + ih} />}
      <g clipPath={`url(#clip-${o.id})`}>
        {read.map((r, i) => 'error' in r ? null : sample(r.f, vars, win.x0, win.x1, win.y0, win.y1, Math.min(800, Math.max(200, Math.round(iw)))).map((run, k) =>
          <polyline key={`${i}-${k}`} className={`plot-line k${i}`} points={run.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')} />))}
      </g>
      {at !== null && <>
        <line className="plot-hover" x1={hover!} x2={hover!} y1={PAD.t} y2={PAD.t + ih} />
        {read.map((r, i) => {
          if ('error' in r) return null
          const y = r.f({ ...vars, x: at })
          if (!Number.isFinite(y) || y < win.y0 || y > win.y1) return null
          return <circle key={i} className={`plot-dot k${i}`} cx={hover!} cy={Y(y)} r={4.5} />
        })}
      </>}
    </>
  }
  const point = (e: RPointer<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W
    setHover(x >= PAD.l && x <= PAD.l + iw ? x : null)
  }
  return (
    <div className="plot" style={{ width: W, height: head + H + (o.slider ? FOOT : 0) }}>
      <div className="plot-head" style={{ height: head }}>
        {o.fns.map((f, i) => {
          const r = read[i]!
          return <span key={i} className={`plot-key k${i}${'error' in r ? ' bad' : ''}`} title={'error' in r ? r.error : undefined}><i aria-hidden="true" /><Tex tex={`${labelTex(o, i)}=${toTex(f) || '\\dots'}`} /></span>
        })}
      </div>
      <svg width={W} height={H} style={{ top: head }} onPointerMove={point} onPointerLeave={() => setHover(null)} role="img" aria-label={`Plot of ${o.fns.join(', ')}`}>{body}</svg>
      <div className="plot-marks" style={{ top: head, width: W, height: H }} aria-hidden="true">{marks}</div>
      {o.slider && (
        <label className="plot-slider" style={{ top: head + H }} onPointerDown={e => e.stopPropagation()}>
          <span>{s ? <Tex tex={`${s.name}=${markTex(short(s.value))}`} /> : 'Slider'}</span>
          {s && <input type="range" min={s.min} max={s.max} step={s.step} value={s.value} aria-label={`Value of ${s.name}`}
            onChange={e => change({ ...o, slider: { ...o.slider!, value: Number(e.target.value) } }, true)} onPointerUp={commit} onKeyUp={commit} />}
        </label>
      )}
      <div className="plot-size" title="Drag to resize" onPointerDown={onSize} />
    </div>
  )
}

/** A text box in the tools that changes the plot as you type. */
function Text({ label, value, set, done }: { label: string; value: string; set: (v: string) => void; done: () => void }) {
  return (
    <label className="plot-field">
      <span>{label}</span>
      <input className="bar-field" spellCheck={false} autoComplete="off" maxLength={PLOT.text} value={value} size={Math.max(3, value.length + 1)}
        onChange={e => set(e.target.value)} onBlur={done} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
    </label>
  )
}

type Button = (label: string, run: () => void, title?: string, on?: boolean) => ReactNode
export function plotTools(o: PlotObj, change: (o: Obj, transient?: boolean) => void, commit: () => void, b: Button): { tools: ReactNode; facts: string[]; hint: string } {
  const live = (next: PlotObj) => change(next, true)
  const read = formulas(o), bound = (k: number, name: string) => <MathField label={name} value={o.range[k]!} bad={readNumber(o.range[k]!) === null} done={commit} set={v => live({ ...o, range: o.range.map((r, j) => (j === k ? v : r)) as PlotObj['range'] })} />
  return {
    tools: <>
      {o.fns.map((f, i) => <span key={`f${i}`} className="plot-field"><Tex tex={`${labelTex(o, i)}=`} /><MathField label={`${label(o, i)} =`} value={f} max={PLOT.text} bad={'error' in read[i]!} done={commit} set={v => live({ ...o, fns: o.fns.map((g, j) => (j === i ? v : g)) })} /></span>)}
      {o.fns.length < PLOT.fns && b('+ Formula', () => change({ ...o, fns: [...o.fns, 'x'] }))}
      {o.fns.length > 1 && b('− Formula', () => change({ ...o, fns: o.fns.slice(0, -1) }), `Removes ${label(o, o.fns.length - 1)}`)}
      <span className="plot-field">{bound(0, 'x from')}<Tex tex="\le x\le" />{bound(1, 'x to')}</span>
      <span className="plot-field">{bound(2, 'y from')}<Tex tex="\le y\le" />{bound(3, 'y to')}</span>
      {b('π marks', () => change({ ...o, pi: !o.pi || undefined }), 'Marks the x axis at multiples of π', !!o.pi)}
      {b('Slider', () => change({ ...o, slider: o.slider ? undefined : { name: 'n', min: '1', max: '10', value: 3 } }), 'A letter you can change with a slider, such as n in prod(k, 1, n, …)', !!o.slider)}
      {o.slider && <>
        <Text label="Letter" value={o.slider.name} done={commit} set={v => { const name = v.trim().slice(0, 1); if (!name || okName(name)) live({ ...o, slider: { ...o.slider!, name } }) }} />
        <span className="plot-field">
          <MathField label="Slider from" value={o.slider.min} bad={readNumber(o.slider.min) === null} done={commit} set={v => live({ ...o, slider: { ...o.slider!, min: v } })} />
          <Tex tex={`\\le ${okName(o.slider.name) ? o.slider.name : '\\square'}\\le`} />
          <MathField label="Slider to" value={o.slider.max} bad={readNumber(o.slider.max) === null} done={commit} set={v => live({ ...o, slider: { ...o.slider!, max: v } })} />
        </span>
      </>}
    </>,
    facts: plotFacts(o),
    hint: 'Type it plainly and it turns into math: sin(x)/x, x^2/6, sqrt(x), pi, sum(k, 1, n, 1/k^2). Brackets keep more together: 1/(x+1). Point at the plot to read values.',
  }
}
