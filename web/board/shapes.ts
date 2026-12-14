import type { ShapeObj } from './model.ts'

export type P = [number, number]
export const KINDS = ['rect', 'ellipse', 'triangle', 'diamond', 'polygon', 'free'] as const
export type Kind = (typeof KINDS)[number]
export const SIDES = { min: 3, max: 12 }

/** How a line is drawn. Plain and solid unless set. */
export type Look = { line?: 'dashed' | 'dotted'; thick?: boolean }
/** The stroke for a look. Round ends stick out by half the width, so the dashes are shorter than they appear. */
export function strokeOf(o: Look, width = 3): { strokeWidth: number; strokeDasharray?: string } {
  const w = o.thick ? width * 2 : width
  return { strokeWidth: w, ...(o.line ? { strokeDasharray: o.line === 'dashed' ? `${w * 2.6} ${w * 2.6}` : `0.01 ${w * 2.2}` } : {}) }
}

const round = (v: number) => Math.round(v * 10) / 10
const onEllipse = (w: number, h: number, n: number): P[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)] })

/** The outline as corners, relative to the figure. Round ones are many-sided enough to measure with. */
export function cornersOf(o: ShapeObj): P[] {
  const { w, h } = o
  switch (o.kind) {
    case 'rect': return [[0, 0], [w, 0], [w, h], [0, h]]
    case 'triangle': return [[w / 2, 0], [w, h], [0, h]]
    case 'diamond': return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]
    case 'polygon': return onEllipse(w, h, o.sides ?? 5)
    case 'free': return o.points ?? []
    case 'ellipse': return onEllipse(w, h, 64)
  }
}
export const outline = (o: ShapeObj): string => o.kind === 'ellipse'
  ? `M0 ${o.h / 2}A${o.w / 2} ${o.h / 2} 0 1 1 ${o.w} ${o.h / 2}A${o.w / 2} ${o.h / 2} 0 1 1 0 ${o.h / 2}Z`
  : `M${cornersOf(o).map(p => `${round(p[0])} ${round(p[1])}`).join('L')}Z`

/** Where text goes inside a figure, relative to it: the part that is wide enough to read in. */
export function textArea(o: ShapeObj): { x: number; y: number; w: number; h: number } {
  const { w, h } = o
  const inset = (l: number, t: number, r = l, b = t) => ({ x: round(w * l), y: round(h * t), w: round(w * (1 - l - r)), h: round(h * (1 - t - b)) })
  switch (o.kind) {
    case 'rect': return inset(0.03, 0.03)
    case 'ellipse': return inset(0.12, 0.12)
    case 'triangle': return inset(0.2, 0.4, 0.2, 0.04)
    case 'diamond': return inset(0.2, 0.2)
    case 'polygon': return inset(0.14, 0.14)
    case 'free': {
      // Around the centre of mass: the middle of the box can be off to one side.
      const c = cornersOf(o)
      let area = 0, x = 0, y = 0
      c.forEach(([ax, ay], i) => { const [bx, by] = c[(i + 1) % c.length]!, k = ax * by - bx * ay; area += k; x += (ax + bx) * k; y += (ay + by) * k })
      const at: P = Math.abs(area) < 1 ? [w / 2, h / 2] : [x / (3 * area), y / (3 * area)]
      return { x: round(at[0] - w * 0.35), y: round(at[1] - h * 0.35), w: round(w * 0.7), h: round(h * 0.7) }
    }
  }
}

/** A box from one corner to another, in any direction. `even` keeps both sides the same length. */
export function spanning(a: P, b: P, even: boolean): { x: number; y: number; w: number; h: number } {
  let dx = b[0] - a[0], dy = b[1] - a[1]
  if (even) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = dx < 0 ? -s : s; dy = dy < 0 ? -s : s }
  return { x: round(Math.min(a[0], a[0] + dx)), y: round(Math.min(a[1], a[1] + dy)), w: round(Math.abs(dx)), h: round(Math.abs(dy)) }
}

/** Places a free polygon's corners (board coordinates) and works out the box around them. */
export function fromCorners(pts: P[]): Pick<ShapeObj, 'x' | 'y' | 'w' | 'h' | 'points'> {
  const x = Math.min(...pts.map(p => p[0])), y = Math.min(...pts.map(p => p[1]))
  return {
    x: round(x), y: round(y), w: round(Math.max(...pts.map(p => p[0])) - x), h: round(Math.max(...pts.map(p => p[1])) - y),
    points: pts.map(p => [round(p[0] - x), round(p[1] - y)]),
  }
}

/** The closest place on the edge to a point (board coordinates), and how far away it is. */
export function edgeNear(o: ShapeObj, x: number, y: number): { at: P; far: number } {
  const px = x - o.x, py = y - o.y, c = cornersOf(o)
  let best: { at: P; far: number } = { at: [x, y], far: Infinity }
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!, dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0
    const q: P = [a[0] + t * dx, a[1] + t * dy], far = Math.hypot(px - q[0], py - q[1])
    if (far < best.far) best = { at: [q[0] + o.x, q[1] + o.y], far }
  })
  return best
}

export function contains(o: ShapeObj, x: number, y: number): boolean {
  const px = x - o.x, py = y - o.y, c = cornersOf(o)
  let inside = false
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [ax, ay] = c[i]!, [bx, by] = c[j]!
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}
/** Clicking a filled figure works anywhere; an empty one only by its edge, so what's inside stays reachable. */
export const touches = (o: ShapeObj, x: number, y: number, r: number) => edgeNear(o, x, y).far <= r || (!!o.fill && contains(o, x, y))
