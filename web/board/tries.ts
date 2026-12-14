import { CELL, R, uid } from './model.ts'
import type { Base } from './model.ts'

/** `find` is looked up from the root, or scanned as a text when the suffix links are shown. `read` is how many of its letters have been read. */
export type TrieObj = Base & { type: 'trie'; words: string[]; find?: string; read?: number; links?: boolean }
type At = { x: number; y: number }

export const WORDS = { most: 40, long: 24, nodes: 140 }
export const isWord = (s: string) => /^\S+$/.test(s) && [...s].length <= WORDS.long
export const newTrie = (at: At): TrieObj => ({ id: uid(), ...at, type: 'trie', words: ['he', 'she', 'his', 'hers'], find: 'her' })
/** A trie of these words, or null when they aren't words or there are too many to draw. */
export function trieFrom(words: string[], at: At): TrieObj | null {
  const w = words.map(s => s.trim())
  return w.length && w.length <= WORDS.most && w.every(isWord) && buildTrie(w).length <= WORDS.nodes ? { id: uid(), ...at, type: 'trie', words: w } : null
}
export const suffixes = (s: string) => { const c = [...s]; return c.map((_, i) => c.slice(i).join('')) }

/** Numbered in the order they are made, as contest code does. `fail` is the node for the longest proper suffix that is also in the trie. */
export type TrieNode = { id: number; up: number; letter: string; prefix: string; next: Map<string, number>; ends: number; fail: number }
export function buildTrie(words: string[]): TrieNode[] {
  const t: TrieNode[] = [{ id: 0, up: 0, letter: '', prefix: '', next: new Map(), ends: 0, fail: 0 }]
  for (const w of words) {
    let u = 0
    for (const c of w) {
      let v = t[u]!.next.get(c)
      if (v === undefined) { v = t.length; t[u]!.next.set(c, v); t.push({ id: v, up: u, letter: c, prefix: t[u]!.prefix + c, next: new Map(), ends: 0, fail: 0 }) }
      u = v
    }
    t[u]!.ends++
  }
  const queue = [...t[0]!.next.values()]
  for (const u of queue) for (const [c, v] of t[u]!.next) {
    queue.push(v)
    t[v]!.fail = step(t, t[u]!.fail, c)
  }
  return t
}
/** Where the automaton goes on letter c: along the trie, or first back over suffix links. */
export function step(t: TrieNode[], u: number, c: string): number {
  for (;;) {
    const v = t[u]!.next.get(c)
    if (v !== undefined) return v
    if (!u) return 0
    u = t[u]!.fail
  }
}
export const lineage = (t: TrieNode[], u: number) => { const out = [u]; while (u) out.push(u = t[u]!.up); return out.reverse() }

/** What reading the searched word or text has led to. */
export type Walk = { letters: string[]; read: number; /** letters that matched; fewer than `read` when the walk fell off */ matched: number; node: number; says: string }
export function walk(o: TrieObj, t: TrieNode[]): Walk | null {
  if (!o.find) return null
  const letters = [...o.find], read = Math.max(0, Math.min(o.read ?? letters.length, letters.length)), word = letters.slice(0, read).join('')
  let u = 0
  if (o.links) {
    const found: string[] = []
    for (let i = 0; i < read; i++) {
      u = step(t, u, letters[i]!)
      for (let v = u; v; v = t[v]!.fail) if (t[v]!.ends) found.push(t[v]!.prefix)
    }
    const many = new Map<string, number>()
    for (const w of found) many.set(w, (many.get(w) ?? 0) + 1)
    const list = [...many].map(([w, k]) => (k > 1 ? `${w} ×${k}` : w)).join(', ')
    return { letters, read, matched: read, node: u, says: found.length ? `found ${list}` : 'nothing found yet' }
  }
  let matched = 0
  for (; matched < read; matched++) { const v = t[u]!.next.get(letters[matched]!); if (v === undefined) break; u = v }
  const n = t[u]!, through = o.words.filter(w => w.startsWith(n.prefix)).length
  const says = matched < read ? (matched ? `falls off after “${n.prefix}”` : 'falls off at the root') : n.ends ? `“${word}” is a word${n.ends > 1 ? `, ${n.ends} times` : ''}${through > n.ends ? `, and starts ${through - n.ends} more` : ''}` : read ? `not a word, but ${through} ${through === 1 ? 'word starts' : 'words start'} with it` : `${o.words.length} words`
  return { letters, read, matched, node: u, says }
}

const PITCH = 58, LEVEL = 78
export const CHIP = 32
/** Where everything goes: the trie, the list of words under it, and the searched word under that. */
export function trieLayout(o: TrieObj, t = buildTrie(o.words)) {
  const at: At[] = t.map(() => ({ x: R, y: R }))
  let next = 0, deep = 0
  const put = (u: number, d: number): number => {
    deep = Math.max(deep, d)
    const xs = [...t[u]!.next].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => put(v, d + 1))
    const x = xs.length ? (xs[0]! + xs.at(-1)!) / 2 : next++ * PITCH
    at[u] = { x: x + R, y: d * LEVEL + R + 2 }
    return x
  }
  put(0, 0)
  const tree = Math.max(...at.map(p => p.x)) + R, room = Math.max(tree, 380), top = deep * LEVEL + 2 * R + 24
  let x = 0, y = 0
  const chips = o.words.map(w => {
    const width = Math.max(34, [...w].length * 9.2 + 24)
    if (x && x + width > room) { x = 0; y += CHIP + 7 }
    const c = { x, y: top + y, w: width }
    x += width + 7
    return c
  })
  const find = top + y + CHIP + 20, letters = o.find ? [...o.find].length : 0
  return { at, chips, find, w: Math.max(tree, letters * CELL, ...chips.map(c => c.x + c.w)), h: letters ? find + CELL + 34 : top + y + CHIP }
}
export function trieFacts(o: TrieObj, t = buildTrie(o.words)): string[] {
  const all = o.words.reduce((s, w) => s + [...w].length, 0)
  return [`${o.words.length} ${o.words.length === 1 ? 'word' : 'words'}`, `${t.length} nodes`, `${all} letters, ${t.length - 1} stored`]
}
