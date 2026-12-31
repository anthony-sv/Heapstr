// Regular expressions for searching a string on the board. The browser's own can take for ever on a pattern such
// as (a+)+b, and a board searches again each time it is drawn, so this one remembers where every part of the
// pattern can end instead of trying every way through it. Matches are the ones JavaScript gives.

type Node =
  | { t: 'one'; ok: (c: string) => boolean }
  | { t: 'at'; ok: (s: string[], i: number) => boolean }
  | { t: 'all'; of: Node[] }
  | { t: 'any'; of: Node[] }
  | { t: 'many'; of: Node; min: number; max: number; lazy: boolean }

const word = (c: string | undefined) => c !== undefined && /^\w$/.test(c)
const CLASS: Record<string, (c: string) => boolean> = { d: c => /^\d$/.test(c), w: word, s: c => /^\s$/.test(c) }
const MOST = 1000

function parse(text: string): Node {
  const p = [...text]
  let i = 0
  const any = (): Node => {
    const of = [all()]
    while (p[i] === '|') { i++; of.push(all()) }
    return of.length > 1 ? { t: 'any', of } : of[0]!
  }
  const all = (): Node => {
    const of: Node[] = []
    while (i < p.length && p[i] !== '|' && p[i] !== ')') of.push(times(atom()))
    return { t: 'all', of }
  }
  const times = (of: Node): Node => {
    const range = p[i] === '{' ? /^\{(\d+)(,?)(\d*)\}/.exec(p.slice(i).join('')) : null
    let min = 0, max = Infinity
    if (p[i] === '+') min = 1
    else if (p[i] === '?') max = 1
    else if (range) {
      min = Number(range[1])
      max = range[3] ? Number(range[3]) : range[2] ? Infinity : min
      if (max < min) throw new Error(`${range[0]} is the wrong way round`)
      if (min > MOST || (max !== Infinity && max > MOST)) throw new Error(`at most ${MOST} times`)
    } else if (p[i] !== '*') return of
    if (of.t === 'at') throw new Error(`nothing for ${p[i]} to repeat`)
    i += range ? range[0].length : 1
    const lazy = p[i] === '?'
    if (lazy) i++
    if (p[i] === '*' || p[i] === '+' || p[i] === '?') throw new Error(`nothing for ${p[i]} to repeat`)
    return { t: 'many', of, min, max, lazy }
  }
  /** After a backslash: a class such as \d, or the character itself. */
  const escaped = (): { ok: (c: string) => boolean; c?: string } => {
    const c = p[i++]
    if (c === undefined) throw new Error('\\ needs a character after it')
    const low = CLASS[c.toLowerCase()]
    if (low) return { ok: c === c.toLowerCase() ? low : x => !low(x) }
    if (/^[A-Za-z0-9]$/.test(c)) throw new Error(`\\${c} isn't supported`)
    return { ok: x => x === c, c }
  }
  const set = (): Node => {
    const not = p[i] === '^', of: ((c: string) => boolean)[] = []
    if (not) i++
    const next = () => { const c = p[i++]!; return c === '\\' ? escaped() : { ok: (x: string) => x === c, c } }
    while (p[i] !== ']') {
      if (i >= p.length) throw new Error('missing ]')
      const from = next()
      if (p[i] === '-' && p[i + 1] !== ']' && p[i + 1] !== undefined && from.c !== undefined) {
        i++
        const to = next(), a = from.c.codePointAt(0)!, b = to.c?.codePointAt(0)
        if (b === undefined || b < a) throw new Error('a range in [ ] is the wrong way round')
        of.push(x => { const v = x.codePointAt(0) ?? -1; return v >= a && v <= b })
      } else of.push(from.ok)
    }
    i++
    return { t: 'one', ok: c => of.some(f => f(c)) !== not }
  }
  const atom = (): Node => {
    const c = p[i++]!
    if (c === '(') {
      if (p[i] === '?') {
        if (p[i + 1] !== ':') throw new Error("(? isn't supported, except (?:")
        i += 2
      }
      const of = any()
      if (p[i++] !== ')') throw new Error('missing )')
      return of.t === 'at' ? { t: 'all', of: [of] } : of
    }
    if (c === '[') return set()
    if (c === '.') return { t: 'one', ok: () => true }
    if (c === '^') return { t: 'at', ok: (_, k) => k === 0 }
    if (c === '$') return { t: 'at', ok: (s, k) => k === s.length }
    if (c === '*' || c === '+' || c === '?') throw new Error(`nothing for ${c} to repeat`)
    if (c === '\\') {
      if (p[i] === 'b' || p[i] === 'B') { const edge = p[i++] === 'b'; return { t: 'at', ok: (s, k) => (word(s[k - 1]) !== word(s[k])) === edge } }
      return { t: 'one', ok: escaped().ok }
    }
    return { t: 'one', ok: x => x === c }
  }
  const whole = any()
  if (i < p.length) throw new Error('a ) without its (')
  return whole
}

/** Every match from left to right, as where it starts and where it stops, not overlapping and never empty; or what is wrong with the pattern. */
export function regexMatches(s: string[], pattern: string): { found: [number, number][]; error?: string } {
  try {
    const top = parse(pattern), known = new Map<Node, number[][]>()
    let steps = 0
    const tick = () => { if (++steps > 1e6) throw new Error('too much to try on this string') }
    /** Where a match of this part from i can end, the preferred one first. */
    const ends = (n: Node, i: number): number[] => {
      tick()
      if (n.t === 'one') return i < s.length && n.ok(s[i]!) ? [i + 1] : []
      if (n.t === 'at') return n.ok(s, i) ? [i] : []
      let mine = known.get(n)
      if (!mine) known.set(n, mine = [])
      return mine[i] ??= work(n, i)
    }
    const work = (n: Node & { t: 'all' | 'any' | 'many' }, i: number): number[] => {
      if (n.t === 'any') return [...new Set(n.of.flatMap(q => ends(q, i)))]
      if (n.t === 'all') {
        let at = [i]
        for (const q of n.of) { at = [...new Set(at.flatMap(k => ends(q, k)))]; if (!at.length) break }
        return at
      }
      // Without an upper limit, only the rounds up to the least number need telling apart.
      const out = new Set<number>(), seen = new Set<number>(), top = n.max === Infinity ? n.min : n.max
      const go = (round: number, k: number) => {
        tick()
        const key = round * (s.length + 1) + k
        if (seen.has(key)) return
        seen.add(key)
        if (n.lazy && round >= n.min) out.add(k)
        // A round past the least number has to take something, or it would never end.
        if (n.max === Infinity || round < n.max) for (const e of ends(n.of, k)) if (round < n.min || e !== k) go(Math.min(round + 1, top), e)
        if (!n.lazy && round >= n.min) out.add(k)
      }
      go(0, i)
      return [...out]
    }
    const found: [number, number][] = []
    for (let i = 0; i < s.length;) {
      const e = ends(top, i)[0]
      if (e !== undefined && e > i) { found.push([i, e]); i = e } else i++
    }
    return { found }
  } catch (e) {
    return { found: [], error: e instanceof RangeError ? 'too much to try on this string' : (e as Error).message }
  }
}
