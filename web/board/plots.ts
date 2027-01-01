import { readFormula, readNumber } from '../../shared/plot.ts'
import type { Read } from '../../shared/plot.ts'
import { toTex } from '../../shared/plottex.ts'
import { uid } from './model.ts'
import type { Base } from './model.ts'

// A plot of up to four formulas in x, with an optional slider for one more letter, such as n.

/** The window is kept as typed, so "-3pi" stays "-3pi": x from, x to, y from, y to. */
export type Slider = { name: string; min: string; max: string; value: number }
export type PlotObj = Base & {
  type: 'plot'; fns: string[]; range: [string, string, string, string]; w: number; h: number
  /** mark the x axis at multiples of π */ pi?: boolean
  slider?: Slider
}

export const PLOT = { fns: 4, text: 200, minW: 240, minH: 150, maxW: 1600, maxH: 1000 }
/** The row of formulas above the plot, and the slider below it. */
const HEAD = 30
export const FOOT = 44

export const newPlot = (at: { x: number; y: number }): PlotObj => ({
  id: uid(), ...at, type: 'plot', fns: ['sin(x)/x', 'sin(x)'], range: ['-3pi', '3pi', '-1.3', '1.3'], pi: true, w: 520, h: 280,
})

/** Fractions and sums need a taller row. */
export const headOf = (o: PlotObj) => { const all = o.fns.map(f => toTex(f)).join(''); return /\\(sum|prod)/.test(all) ? 62 : all.includes('\\frac') ? 48 : HEAD }
export const plotHeight = (o: PlotObj) => headOf(o) + o.h + (o.slider ? FOOT : 0)

/** The window as numbers, or null where a bound can't be read or the two are the wrong way round. */
export function windowOf(o: PlotObj): { x0: number; x1: number; y0: number; y1: number } | null {
  const [x0, x1, y0, y1] = o.range.map(readNumber)
  if (x0 == null || x1 == null || y0 == null || y1 == null || !(x1 > x0) || !(y1 > y0)) return null
  return { x0, x1, y0, y1 }
}

export type SliderAt = { name: string; min: number; max: number; step: number; value: number }
/** The slider with its bounds read, its value kept inside them, and whole steps when both ends are whole. */
export function sliderOf(o: PlotObj): SliderAt | null {
  const s = o.slider
  if (!s) return null
  const min = readNumber(s.min), max = readNumber(s.max)
  if (min == null || max == null || !(max > min)) return null
  const whole = Number.isInteger(min) && Number.isInteger(max)
  const step = whole ? 1 : (max - min) / 200
  const value = Math.max(min, Math.min(max, whole ? Math.round(s.value) : s.value))
  return { name: s.name, min, max, step, value }
}

export const okName = (s: string) => /^[a-z]$/i.test(s) && !['x', 'e'].includes(s)

/** Each formula read with the letters it may use: x, and the slider's. */
export function formulas(o: PlotObj): Read[] {
  const known = ['x', ...(o.slider && okName(o.slider.name) ? [o.slider.name] : [])]
  return o.fns.map(f => readFormula(f, known))
}

/** What the plot's values are, for the facts under its tools. */
export function plotFacts(o: PlotObj): string[] {
  const read = formulas(o), out: string[] = []
  read.forEach((r, i) => { if ('error' in r) out.push(`y${o.fns.length > 1 ? i + 1 : ''}: ${r.error}`) })
  if (!windowOf(o)) out.push('The window needs numbers, each "to" above its "from"')
  if (o.slider && !sliderOf(o)) out.push('The slider needs numbers, "to" above "from"')
  return out
}
