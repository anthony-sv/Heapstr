import type { RbShape } from './lesson.ts'

// The red-black tree GCC keeps a std::set or std::multiset in, worked out the same way: the inserts
// and erases of libstdc++'s tree.cc, step for step, so the shape is the one a real program gets.

type N = { v: string; red: boolean; l: N | null; r: N | null; p: N | null }
/** '+v' puts v in, '-v' takes out one copy (the one find() gives), '*v' takes out every copy, as erase(v) does. */
export type Op = string
export type Less = (a: string, b: string) => boolean

class Tree {
  root: N | null = null
  less: Less
  multi: boolean
  constructor(less: Less, multi: boolean) { this.less = less; this.multi = multi }

  private rotateLeft(x: N) {
    const y = x.r!
    x.r = y.l
    if (y.l) y.l.p = x
    y.p = x.p
    if (x === this.root) this.root = y
    else if (x === x.p!.l) x.p!.l = y
    else x.p!.r = y
    y.l = x
    x.p = y
  }
  private rotateRight(x: N) {
    const y = x.l!
    x.l = y.r
    if (y.r) y.r.p = x
    y.p = x.p
    if (x === this.root) this.root = y
    else if (x === x.p!.r) x.p!.r = y
    else x.p!.l = y
    y.r = x
    x.p = y
  }

  /** _M_get_insert_unique_pos / _M_get_insert_equal_pos, then _Rb_tree_insert_and_rebalance. */
  insert(v: string) {
    let x = this.root, y: N | null = null, comp = true
    while (x) { y = x; comp = this.less(v, x.v); x = comp ? x.l : x.r }
    if (!this.multi) {
      // The value just before the place found: if it isn't smaller, it is the same.
      let j: N | null = y
      if (comp) j = j && j === this.first() ? null : j ? this.prev(j) : null
      if (j && !this.less(j.v, v)) return
    }
    const z: N = { v, red: true, l: null, r: null, p: y }
    if (!y) this.root = z
    else if (this.less(v, y.v)) y.l = z
    else y.r = z
    this.fixInsert(z)
  }
  private fixInsert(x: N) {
    while (x !== this.root && x.p!.red) {
      const xpp = x.p!.p!
      if (x.p === xpp.l) {
        const y = xpp.r
        if (y && y.red) { x.p!.red = false; y.red = false; xpp.red = true; x = xpp }
        else {
          if (x === x.p!.r) { x = x.p!; this.rotateLeft(x) }
          x.p!.red = false; xpp.red = true; this.rotateRight(xpp)
        }
      } else {
        const y = xpp.l
        if (y && y.red) { x.p!.red = false; y.red = false; xpp.red = true; x = xpp }
        else {
          if (x === x.p!.l) { x = x.p!; this.rotateRight(x) }
          x.p!.red = false; xpp.red = true; this.rotateLeft(xpp)
        }
      }
    }
    this.root!.red = false
  }

  first(): N | null { let x = this.root; while (x?.l) x = x.l; return x }
  next(x: N): N | null {
    if (x.r) { x = x.r; while (x.l) x = x.l; return x }
    while (x.p && x === x.p.r) x = x.p
    return x.p
  }
  prev(x: N): N | null {
    if (x.l) { x = x.l; while (x.r) x = x.r; return x }
    while (x.p && x === x.p.l) x = x.p
    return x.p
  }
  /** _M_lower_bound: the first node not below v, and every node looked at on the way. */
  lowerBound(v: string): { at: N | null; seen: N[] } {
    let x = this.root, y: N | null = null
    const seen: N[] = []
    while (x) { seen.push(x); if (!this.less(x.v, v)) { y = x; x = x.l } else x = x.r }
    return { at: y, seen }
  }
  find(v: string): N | null { const { at } = this.lowerBound(v); return at && !this.less(v, at.v) ? at : null }

  erase(v: string, all: boolean) {
    let z = this.find(v)
    while (z) {
      const after = all ? this.next(z) : null
      this.remove(z)
      if (!all) return
      z = after && !this.less(v, after.v) ? after : null
    }
  }

  /** _Rb_tree_rebalance_for_erase: the successor takes the erased node's place, and its colour. */
  private remove(z: N) {
    let y = z, x: N | null, xp: N | null
    if (!y.l) x = y.r
    else if (!y.r) x = y.l
    else { y = y.r; while (y.l) y = y.l; x = y.r }
    if (y !== z) {
      z.l!.p = y
      y.l = z.l
      if (y !== z.r) {
        xp = y.p
        if (x) x.p = y.p
        y.p!.l = x
        y.r = z.r
        z.r!.p = y
      } else xp = y
      if (this.root === z) this.root = y
      else if (z.p!.l === z) z.p!.l = y
      else z.p!.r = y
      y.p = z.p
      const c = y.red; y.red = z.red; z.red = c
      y = z
    } else {
      xp = y.p
      if (x) x.p = y.p
      if (this.root === z) this.root = x
      else if (z.p!.l === z) z.p!.l = x
      else z.p!.r = x
    }
    if (y.red) return
    while (x !== this.root && (!x || !x.red)) {
      if (x === xp!.l) {
        let w = xp!.r!
        if (w.red) { w.red = false; xp!.red = true; this.rotateLeft(xp!); w = xp!.r! }
        if ((!w.l || !w.l.red) && (!w.r || !w.r.red)) { w.red = true; x = xp; xp = xp!.p }
        else {
          if (!w.r || !w.r.red) { w.l!.red = false; w.red = true; this.rotateRight(w); w = xp!.r! }
          w.red = xp!.red; xp!.red = false
          if (w.r) w.r.red = false
          this.rotateLeft(xp!)
          break
        }
      } else {
        let w = xp!.l!
        if (w.red) { w.red = false; xp!.red = true; this.rotateRight(xp!); w = xp!.l! }
        if ((!w.r || !w.r.red) && (!w.l || !w.l.red)) { w.red = true; x = xp; xp = xp!.p }
        else {
          if (!w.l || !w.l.red) { w.r!.red = false; w.red = true; this.rotateLeft(w); w = xp!.l! }
          w.red = xp!.red; xp!.red = false
          if (w.l) w.l.red = false
          this.rotateRight(xp!)
          break
        }
      }
    }
    if (x) x.red = false
  }

  inOrder(): N[] { const out: N[] = []; for (let x = this.first(); x; x = this.next(x)) out.push(x); return out }
}

export type Built = { values: string[]; shape: RbShape; tree: Tree }
/** Plays the inserts and erases into a tree. */
export function build(ops: Op[], less: Less, multi: boolean): Built {
  const tree = new Tree(less, multi)
  for (const op of ops) {
    const v = op.slice(1)
    if (op[0] === '+') tree.insert(v)
    else if (op[0] === '-' || op[0] === '*') tree.erase(v, op[0] === '*')
  }
  return { tree, ...shapeOf(tree) }
}

function shapeOf(tree: Tree): { values: string[]; shape: RbShape } {
  const nodes = tree.inOrder(), at = new Map(nodes.map((n, i) => [n, i]))
  const place = (n: N | null) => (n ? at.get(n)! : -1)
  return {
    values: nodes.map(n => n.v),
    shape: { root: place(tree.root), l: nodes.map(n => place(n.l)), r: nodes.map(n => place(n.r)), red: nodes.map(n => (n.red ? '1' : '0')).join('') },
  }
}

/** The places lower_bound looks at on its way down, and where it stops (the size for end()). */
export function lowerBoundPath(b: Built, v: string): { seen: number[]; at: number } {
  const nodes = b.tree.inOrder(), at = new Map(nodes.map((n, i) => [n, i]))
  const { at: hit, seen } = b.tree.lowerBound(v)
  return { seen: seen.map(n => at.get(n)!), at: hit ? at.get(hit)! : nodes.length }
}

/** Depth of each place, counting the root as 0; -1 for a place the root doesn't reach. */
export function depths(s: RbShape): number[] {
  const d = s.l.map(() => -1)
  const walk = (i: number, k: number) => { if (i < 0 || d[i]! >= 0) return; d[i] = k; walk(s.l[i]!, k + 1); walk(s.r[i]!, k + 1) }
  walk(s.root, 0)
  return d
}
