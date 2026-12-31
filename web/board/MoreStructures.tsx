import { useState } from 'react'
import type { PointerEvent as RPointer, ReactNode } from 'react'
import { arcsOf, dropEdge, dropNode, findPath, FLOW, flowFacts, linkNodes, maximise, minCut, pathNow, pushPath, reset, setCap, setEnd } from './flow.ts'
import type { FlowObj } from './flow.ts'
import { BIT_OPS, BOX, binary, combine, maskLayout, MOST, popcount, resize, setOf, stepOf, walkOf, weightOf } from './masks.ts'
import type { MaskObj } from './masks.ts'
import { CELL, R } from './model.ts'
import type { Obj } from './model.ts'
import { Cell, drag } from './objects.tsx'
import type { ViewProps } from './Structures.tsx'
import { buildTrie, CHIP, isWord, lineage, trieFacts, trieLayout, walk, WORDS } from './tries.ts'
import type { TrieObj } from './tries.ts'
import './more-structures.css'

type At = { x: number; y: number }
/** A curve from one round node to another, pulled `bend` to one side, starting and ending at their rims. */
function curve(a: At, b: At, bend: number): { d: string; mid: At } {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l
  const c = { x: (a.x + b.x) / 2 + nx * bend * 2, y: (a.y + b.y) / 2 + ny * bend * 2 }
  const rim = (p: At, r: number) => { const d = Math.hypot(c.x - p.x, c.y - p.y) || 1; return `${(p.x + ((c.x - p.x) / d) * r).toFixed(1)} ${(p.y + ((c.y - p.y) / d) * r).toFixed(1)}` }
  return { d: `M${rim(a, R)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${rim(b, R + 2)}`, mid: { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend } }
}
const Heads = ({ id, kinds }: { id: string; kinds: string[] }) => (
  <defs>{kinds.map(k => <marker key={k} id={`${k || 'plain'}-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth={k === 'on' || k === 'cut' ? 5 : 7} markerHeight={k === 'on' || k === 'cut' ? 5 : 7} orient="auto"><path d="M0 0L8 4L0 8z" className={`arrow ${k}`} /></marker>)}</defs>
)

export function TrieView({ o, tool, change }: ViewProps<TrieObj>) {
  const t = buildTrie(o.words), l = trieLayout(o, t), w = walk(o, t)
  const on = new Set(w ? lineage(t, w.node) : [])
  // While a text is being scanned, a click shouldn't throw that text away. Nor should the second click of two.
  const look = (find: string, e: React.MouseEvent) => tool === 'select' && !o.links && e.detail < 2 && change({ ...o, read: undefined, find: find && find !== o.find ? find : undefined })
  return (
    <div className="trie" style={{ width: l.w, height: l.h }}>
      <svg overflow="visible" width={1} height={1}>
        <Heads id={o.id} kinds={['fail']} />
        {t.slice(1).map(n => {
          const a = l.at[n.up]!, b = l.at[n.id]!, d = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
          return <line key={n.id} x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * R} y2={b.y - uy * R} className={`edge${on.has(n.id) ? ' on' : ''}`} />
        })}
        {o.links && t.map(n => (n.fail ? <path key={n.id} d={curve(l.at[n.id]!, l.at[n.fail]!, l.at[n.fail]!.x < l.at[n.id]!.x ? 14 : -14).d} className="trie-fail" markerEnd={`url(#fail-${o.id})`} /> : null))}
      </svg>
      {t.slice(1).map(n => <span key={n.id} className={`trie-letter${on.has(n.id) ? ' on' : ''}`} style={{ left: (l.at[n.up]!.x + l.at[n.id]!.x) / 2, top: (l.at[n.up]!.y + l.at[n.id]!.y) / 2 }}>{n.letter}</span>)}
      {t.map(n => (
        <div key={n.id} className={`node${n.ends ? ' top' : ''}${on.has(n.id) ? ' on' : ''}`} style={{ left: l.at[n.id]!.x - R, top: l.at[n.id]!.y - R, width: R * 2, height: R * 2 }}
          title={n.id ? `“${n.prefix}”${n.ends ? `, a word${n.ends > 1 ? ` ${n.ends} times` : ''}` : ''}${o.links ? `. Its suffix link goes to ${n.fail || 'the root'}` : ''}` : 'The root'} onClick={e => look(n.prefix, e)}>
          {n.id}{n.ends > 1 && <span className="trie-count">×{n.ends}</span>}
        </div>
      ))}
      {o.words.map((word, i) => (
        <div key={i} className="trie-chip" style={{ left: l.chips[i]!.x, top: l.chips[i]!.y, width: l.chips[i]!.w, height: CHIP }}>
          <Cell className={`trie-word${o.find === word ? ' on' : ''}`} value={word} label={`Word ${i + 1}`} onClick={e => look(word, e)}
            onCommit={v => { const words = o.words.map((q, k) => (k === i ? v : q)); if (isWord(v) && buildTrie(words).length <= WORDS.nodes) change({ ...o, words }) }} />
        </div>
      ))}
      {w && (
        <div className="trie-find" style={{ top: l.find }}>
          <div className="cells">
            {w.letters.map((c, i) => <div key={i} className={`cell${i < w.matched ? ' on' : i < w.read ? ' miss' : ' dim'}`} title="Read up to here" onClick={() => tool === 'select' && change({ ...o, read: i + 1 === w.letters.length ? undefined : i + 1 })}>{c}</div>)}
          </div>
          <div className="more-says">at node {w.node}<span>{w.says}</span></div>
        </div>
      )}
    </div>
  )
}

export function FlowView({ o, tool, zoom, change, commit, select }: ViewProps<FlowObj>) {
  const [link, setLink] = useState<{ from: number; x: number; y: number } | null>(null)
  const at = new Map(o.nodes.map(n => [n.id, n])), path = pathNow(o), cut = path ? null : minCut(o)
  const hop = new Map(path?.hops.map(h => [`${h[0]},${h[1]}`, h])), onPath = new Set(path?.nodes)
  const onNode = (e: RPointer, id: number) => {
    if (tool === 'erase') { e.stopPropagation(); return change(dropNode(o, id)) }
    if (tool !== 'select' || e.button !== 0) return
    e.stopPropagation()
    select()
    const n = at.get(id)!
    if (e.shiftKey) {
      let to: number | undefined
      return drag(e, zoom, (dx, dy) => {
        to = o.nodes.find(q => q.id !== id && Math.hypot(q.x - n.x - dx, q.y - n.y - dy) < R * 1.4)?.id
        setLink({ from: id, x: n.x + dx, y: n.y + dy })
      }, () => { setLink(null); if (to) change(linkNodes(o, id, to)) })
    }
    drag(e, zoom, (dx, dy) => change({ ...o, nodes: o.nodes.map(q => (q.id === id ? { ...q, x: n.x + dx, y: n.y + dy } : q)) }, true),
      moved => (moved ? commit() : change({ ...o, pick: o.pick === id ? undefined : id })))
  }
  const arcs = arcsOf(o).map(q => {
    const e = o.edges[q.edge]!, used = hop.has(`${q.edge},${q.back}`) || (!o.residual && hop.has(`${q.edge},1`))
    const kind = used ? 'on' : !o.residual && cut?.edges.has(q.edge) ? 'cut' : o.residual ? (q.back ? 'back' : '') : e.f ? 'busy' : ''
    return { ...q, ...curve(at.get(q.a)!, at.get(q.b)!, q.bend), kind, undo: !o.residual && hop.has(`${q.edge},1`) }
  })
  return (
    <div className="flow">
      <svg overflow="visible" width={1} height={1}>
        <Heads id={o.id} kinds={['', 'on', 'cut', 'busy', 'back']} />
        {arcs.map((q, i) => (
          <g key={i}>
            <path d={q.d} className={`edge ${q.kind}${q.undo ? ' undo' : ''}`} markerEnd={`url(#${q.kind || 'plain'}-${o.id})`} />
            <path d={q.d} className="edge-hit" onPointerDown={e => { if (tool === 'erase') { e.stopPropagation(); change(dropEdge(o, q.edge)) } }} />
          </g>
        ))}
        {link && <line x1={at.get(link.from)!.x} y1={at.get(link.from)!.y} x2={link.x} y2={link.y} className="edge linking" />}
      </svg>
      {arcs.map((q, i) => (
        <Cell key={i} className={`weight ${q.kind}`} style={{ left: q.mid.x, top: q.mid.y }} value={q.label} editable={!o.residual} label={o.residual ? `Room from ${q.a} to ${q.b}` : `Flow and capacity from ${q.a} to ${q.b}`}
          onCommit={v => { const c = Number(/^(?:\d+\s*\/\s*)?(\d{1,10})$/.exec(v)?.[1] ?? NaN); if (c <= FLOW.cap) change(setCap(o, q.edge, c)) }} />
      ))}
      {o.nodes.map(n => (
        <div key={n.id} className={`node${n.id === o.s || n.id === o.t ? ' top' : ''}${onPath.has(n.id) ? ' on' : cut?.side.has(n.id) ? ' side' : ''}${o.pick === n.id ? ' goal' : ''}`} style={{ left: n.x - R, top: n.y - R, width: R * 2, height: R * 2 }} onPointerDown={e => onNode(e, n.id)}>
          {n.id}{(n.id === o.s || n.id === o.t) && <span className={`flow-end${n.id === o.s ? ' left' : ''}`}>{n.id === o.s ? 'source' : 'sink'}</span>}
        </div>
      ))}
    </div>
  )
}

export function MaskView({ o, tool, change }: ViewProps<MaskObj>) {
  const l = maskLayout(o), n = o.names.length, now = stepOf(o), all = walkOf(o), order = new Map(all.map((m, i) => [m, i]))
  const result = o.k === undefined ? undefined : combine(o.m, o.k, o.op ?? 'and')
  const places = Array.from({ length: n }, (_, i) => n - 1 - i), by = new Map(l.cells.map(c => [c.m, c]))
  const set = (k: 'm' | 'k', v: number) => tool === 'select' && change({ ...o, [k]: v, at: undefined })
  const row = (label: string, v: number, top: number, key?: 'm' | 'k') => (
    <div className={`mask-row${key ? '' : ' res'}`} style={{ top }}>
      <span className="side-name">{label}</span>
      {places.map(i => <div key={i} className={`cell${v >> i & 1 ? ' on' : ' dim'}`} role={key && 'button'} aria-label={key && `Bit ${i} of ${label}`} aria-pressed={key && !!(v >> i & 1)} onClick={() => key && set(key, v ^ (1 << i))}>{v >> i & 1}</div>)}
      <span className="mask-is">= {v} <i>{setOf(o, v)}</i></span>
    </div>
  )
  const kind = (m: number) => {
    const i = order.get(m), walked = o.at ?? 0
    return now ? (m === now.s ? ' on' : i === undefined ? '' : i < walked ? ' done' : ' next') : m === o.m ? ' on' : i === undefined ? '' : ' done'
  }
  return (
    <div className="mask" style={{ width: l.w, height: l.h }}>
      <div className="mask-names">{places.map(i => <Cell key={i} className="mask-name" value={o.names[i]!} label={`Element ${i}`} onCommit={v => change({ ...o, names: o.names.map((q, k) => (k === i ? v.slice(0, 8) : q)) })} />)}</div>
      {row('m', o.m, l.bits, 'm')}
      {o.k !== undefined && row('k', o.k, l.bits + CELL, 'k')}
      {result !== undefined && row(`m ${{ and: '&', or: '|', xor: '^' }[o.op ?? 'and']} k`, result, l.bits + 2 * CELL)}
      <div className="mask-idx" style={{ top: l.idx }}>{places.map(i => <span key={i} className="idx">{i}</span>)}</div>
      {o.weights && <div className="mask-weights" style={{ top: l.weights }}><span className="side-name">weight</span>{places.map(i => <Cell key={i} className={`mask-weight${o.m >> i & 1 ? ' on' : ''}`} value={o.weights![i]!} label={`Weight of ${o.names[i]}`} onCommit={v => /^-?\d{1,9}$/.test(v) && change({ ...o, weights: o.weights!.map((q, k) => (k === i ? v : q)) })} />)}</div>}
      <div className="mask-info" style={{ top: l.info }}>
        {popcount(o.m)} {popcount(o.m) === 1 ? 'bit' : 'bits'} set{o.m > 0 && <>, lowest bit m & −m = {o.m & -o.m}</>}{o.weights && <>, weight {weightOf(o, o.m)}</>}
      </div>
      {l.lattice && (
        <svg overflow="visible" width={1} height={1}>
          {l.cells.flatMap(c => o.names.flatMap((_, i) => {
            if (c.m >> i & 1) return []
            const d = by.get(c.m | (1 << i))!, both = order.has(c.m) && order.has(d.m)
            return [<line key={`${c.m},${i}`} x1={c.x + l.wide / 2} y1={c.y} x2={d.x + l.wide / 2} y2={d.y + BOX} className={`mask-line${both ? ' on' : ''}`} />]
          }))}
        </svg>
      )}
      {l.cells.map(c => (
        <div key={c.m} className={`mask-set${kind(c.m)}${now && c.m === o.m ? ' self' : ''}${c.m === o.k ? ' second' : ''}${c.m === result ? ' res' : ''}`} style={{ left: c.x, top: c.y, width: l.wide, height: BOX }} title={`${c.m} = ${setOf(o, c.m)}${o.weights ? `, weight ${weightOf(o, c.m)}` : ''}`} onClick={() => set('m', c.m)}>
          {binary(c.m, n)}{now && order.has(c.m) && <i>{order.get(c.m)! + 1}</i>}
        </div>
      ))}
      {now && <div className="more-says" style={{ position: 'absolute', top: l.foot }}>{now.says}<span>{setOf(o, now.s)}, {Math.min(o.at!, all.length - 1) + 1} of {all.length}</span></div>}
    </div>
  )
}

/** A field among an object's tools. With `live` every letter counts, otherwise Enter does. */
export function Field({ label, value, live, enter, done }: { label: string; value?: string; live?: (v: string) => void; /** may answer with what is wrong, and the text then stays */ enter?: (v: string) => string | void; done?: () => void }) {
  const [text, setText] = useState(value ?? '')
  const [wrong, setWrong] = useState('')
  const shown = live ? value ?? '' : text
  return <><input className="bar-field" aria-label={label} placeholder={label} spellCheck={false} autoComplete="off" maxLength={live ? 100 : 400} value={shown} size={Math.max(label.length - 1, Math.min(24, shown.length + 1))}
    onChange={e => (live ? live(e.target.value.replace(/\s/g, '')) : (setText(e.target.value), setWrong('')))} aria-invalid={!!wrong || undefined} onBlur={done}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); if (enter) { const no = text.trim() ? enter(text) : ''; setWrong(no || ''); if (!no) setText('') } else e.currentTarget.blur() } if (e.key === 'Escape') e.currentTarget.blur() }} />{wrong && <span className="bar-wrong" role="alert">{wrong}</span>}</>
}

type Button = (label: string, run: () => void, title?: string, on?: boolean) => ReactNode
type Tools = { tools: ReactNode; facts: string[]; hint: string }
export function moreTools(o: TrieObj | FlowObj | MaskObj, change: (o: Obj, transient?: boolean) => void, commit: () => void, b: Button): Tools {
  if (o.type === 'trie') {
    const here = o.find === undefined ? -1 : o.words.indexOf(o.find), t = buildTrie(o.words)
    const add = (text: string) => {
      const more = text.split(/[\s,]+/).filter(isWord), words = [...o.words]
      for (const w of more) if (words.length < WORDS.most && buildTrie([...words, w]).length <= WORDS.nodes) words.push(w)
      if (words.length > o.words.length) change({ ...o, words })
    }
    const letters = o.find ? [...o.find].length : 0, read = Math.min(o.read ?? letters, letters)
    return {
      tools: <>
        <Field label="Add words" enter={add} />
        <Field label={o.links ? 'Text to scan' : 'Find a word'} value={o.find} live={v => change({ ...o, read: undefined, find: v || undefined }, true)} done={commit} />
        {letters > 0 && read > 0 && b('Back', () => change({ ...o, read: read - 1 }), 'One letter back')}
        {letters > 0 && b(read < letters ? 'Next' : 'From the start', () => change({ ...o, read: read < letters ? (read + 1 === letters ? undefined : read + 1) : 0 }), read < letters ? 'Read one more letter' : 'Read it letter by letter')}
        {b('Suffix links', () => change({ ...o, links: !o.links || undefined }), 'Where to go on a mismatch (Aho–Corasick), to find every word in a text at once', !!o.links)}
        {here >= 0 && o.words.length > 1 && b('Remove word', () => change({ ...o, find: undefined, read: undefined, words: o.words.filter((_, i) => i !== here) }))}
      </>,
      facts: trieFacts(o, t),
      hint: o.links ? 'Dashed links go to the longest suffix in the trie; those to the root are left out.' : 'Click a word or a node to walk to it. Double-click a word to change it.',
    }
  }
  if (o.type === 'flow') {
    const path = pathNow(o), next = path ? null : findPath(o), some = o.edges.some(e => e.f), p = o.pick
    return {
      tools: <>
        {path ? b(`Send ${path.least} along it`, () => change(pushPath(o)), undefined, true) : next && b('Find a path', () => change({ ...o, path: next }), 'The shortest way from source to sink with room left', true)}
        {(path || next) && b('Run to the end', () => change(maximise(o)))}
        {some && b('Reset flow', () => change(reset(o)))}
        {b('Residual network', () => change({ ...o, residual: !o.residual || undefined }), 'What each edge can still take, and what it can give back', !!o.residual)}
        {p !== undefined && p !== o.s && b('Make source', () => change(setEnd(o, 's', p)))}
        {p !== undefined && p !== o.t && b('Make sink', () => change(setEnd(o, 't', p)))}
        {p !== undefined && p !== o.s && p !== o.t && b('Remove node', () => change(dropNode(o, p)))}
        {o.nodes.length < FLOW.nodes && b('+ Node', () => change({ ...o, nodes: [...o.nodes, { id: o.nodes.length + 1, x: Math.max(...o.nodes.map(n => n.x)), y: Math.max(...o.nodes.map(n => n.y)) + 74 }] }))}
      </>,
      facts: flowFacts(o),
      hint: o.residual ? 'Dashed arrows can take flow back.' : 'Labels are flow/capacity: double-click to change the capacity. Shift+drag between nodes for an edge.',
    }
  }
  const n = o.names.length, full = (1 << n) - 1, all = walkOf(o), at = o.at === undefined ? undefined : Math.min(o.at, all.length - 1)
  const start = (up?: boolean) => change(at !== undefined && !!o.up === !!up ? { ...o, at: undefined, up: undefined } : { ...o, at: 0, up })
  return {
    tools: <>
      {b('Subsets in order', () => start(), 's = (s − 1) & m', at !== undefined && !o.up)}
      {b('Supersets in order', () => start(true), 's = (s + 1) | m', at !== undefined && !!o.up)}
      {at !== undefined && at > 0 && b('Back', () => change({ ...o, at: at - 1 }))}
      {at !== undefined && at < all.length - 1 && b('Next', () => change({ ...o, at: at + 1 }))}
      {b('Complement', () => change({ ...o, m: full ^ o.m, at: undefined }))}
      {b('Second mask', () => change(o.k === undefined ? { ...o, k: full & 6, op: 'and' } : { ...o, k: undefined, op: undefined }), undefined, o.k !== undefined)}
      {o.k !== undefined && BIT_OPS.map(op => b(op.toUpperCase(), () => change({ ...o, op }), undefined, (o.op ?? 'and') === op))}
      {b('Weights', () => change({ ...o, weights: o.weights ? undefined : o.names.map((_, i) => String(i + 1)) }), undefined, !!o.weights)}
      {n < MOST && b('+ Element', () => change(resize(o, n + 1)))}
      {n > 1 && b('− Element', () => change(resize(o, n - 1)))}
    </>,
    facts: [`${n} ${n === 1 ? 'element' : 'elements'}`, `${full + 1} masks`, `${all.length} ${o.up ? 'supersets' : 'subsets'} of m`],
    hint: 'Click a bit to flip it, or a mask below to pick it. Double-click a name to change it.',
  }
}
