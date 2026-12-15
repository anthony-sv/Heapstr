import { box, fromLocal, toLocal } from './model.ts'
import type { Obj, ShapeObj } from './model.ts'

type P = [number, number]
type Size = typeof box
const r10 = (v: number) => Math.round(v * 10) / 10
const centre = (o: Obj, size: Size): P => { const b = size(o); return [b.x + b.w / 2, b.y + b.h / 2] }
/** The same thing moved so its middle is at `to`. */
const moveTo = (o: Obj, from: P, to: P): Obj => ({ ...o, x: r10(o.x + to[0] - from[0]), y: r10(o.y + to[1] - from[1]) })
const turn = (p: P, c: P, deg: number): P => {
  const a = (deg * Math.PI) / 180, x = p[0] - c[0], y = p[1] - c[1]
  return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)]
}
/** Between -180 and 180, and none at all when it is straight. */
export const tidyAngle = (deg: number) => { const d = ((((deg + 180) % 360) + 360) % 360) - 180; return Math.abs(d) < 0.05 ? 0 : Math.round(d * 10) / 10 }

/** Turns a thing `deg` degrees around `c`: it moves round the point and turns with it. */
export function rotateAbout(o: Obj, c: P, deg: number, size: Size = box): Obj {
  // Arrows have no angle of their own: their ends move instead.
  if (o.type === 'arrow') {
    const a = turn([o.a[0] + o.x, o.a[1] + o.y], c, deg), b = turn([o.b[0] + o.x, o.b[1] + o.y], c, deg)
    return { ...o, a: [r10(a[0] - o.x), r10(a[1] - o.y)], b: [r10(b[0] - o.x), r10(b[1] - o.y)] }
  }
  const m = centre(o, size), moved = moveTo(o, m, turn(m, c, deg))
  // Code blocks only move: turned text you type into is no help.
  if (o.type === 'code') return moved
  const rot = tidyAngle((o.rot ?? 0) + deg)
  return { ...moved, rot: rot || undefined } as Obj
}

/** Grows (or shrinks) a thing by `k` away from `a`, which stays where it is. */
export function scaleAbout(o: Obj, a: P, k: number, size: Size = box): Obj {
  const away = (p: P): P => [a[0] + (p[0] - a[0]) * k, a[1] + (p[1] - a[1]) * k]
  if (o.type === 'arrow') {
    const p = away([o.a[0] + o.x, o.a[1] + o.y]), q = away([o.b[0] + o.x, o.b[1] + o.y])
    return { ...o, a: [r10(p[0] - o.x), r10(p[1] - o.y)], b: [r10(q[0] - o.x), r10(q[1] - o.y)], bend: r10(o.bend * k) }
  }
  const m = centre(o, size), to = away(m)
  if (o.type === 'code') return moveTo(o, m, to)
  // Things with a size of their own keep sharp lines and text: the size changes, not a zoom.
  if (o.type === 'shape' || o.type === 'image') {
    const w = Math.max(8, r10(o.w * k)), h = Math.max(8, r10(o.h * k))
    const grown = { ...o, w, h, x: r10(m[0] - w / 2), y: r10(m[1] - h / 2), ...(o.type === 'shape' && o.points ? { points: o.points.map(([x, y]) => [r10(x * w / o.w), r10(y * h / o.h)] as P) } : {}) } as Obj
    return moveTo(grown, m, to)
  }
  const scale = Math.min(12, Math.max(0.08, (o.scale ?? 1) * k))
  return moveTo({ ...o, scale: Math.abs(scale - 1) < 0.005 ? undefined : Math.round(scale * 1000) / 1000 } as Obj, m, to)
}

/**
 * A figure pulled by corner `i` (0 top left, then clockwise): it gets wider or taller in its own
 * directions, and the opposite corner stays put. Shift keeps its proportions.
 */
export function stretchShape(o: ShapeObj, i: number, pointer: P, even: boolean): ShapeObj {
  const b = box(o), t = { c: [b.x + b.w / 2, b.y + b.h / 2] as P, rot: o.rot ?? 0, s: 1 }
  const sx = i === 1 || i === 2 ? 1 : -1, sy = i >= 2 ? 1 : -1
  const anchorLocal: P = [t.c[0] - (sx * b.w) / 2, t.c[1] - (sy * b.h) / 2], anchor = fromLocal(t, anchorLocal)
  // The pointer, seen from the anchor in the figure's own directions.
  const l = toLocal({ ...t, c: anchor }, pointer)
  let w = Math.max(8, (l[0] - anchor[0]) * sx), h = Math.max(8, (l[1] - anchor[1]) * sy)
  if (even) { const m = Math.max(w / b.w, h / b.h); w = b.w * m; h = b.h * m }
  const mid = fromLocal({ ...t, c: anchor }, [anchor[0] + (sx * w) / 2, anchor[1] + (sy * h) / 2])
  w = r10(w); h = r10(h)
  return { ...o, w, h, x: r10(mid[0] - w / 2), y: r10(mid[1] - h / 2), ...(o.points ? { points: o.points.map(([x, y]) => [r10(x * w / o.w), r10(y * h / o.h)] as P) } : {}) }
}
