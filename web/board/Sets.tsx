import type { ReactNode } from 'react'
import { CELL } from './model.ts'
import type { Obj } from './model.ts'
import { drag, Name } from './objects.tsx'
import { Field } from './MoreStructures.tsx'
import type { ViewProps } from './Structures.tsx'
import { above, bounds, bucketOf, erase, hashTable, insert, ITERATORS, itersOf, lookup, numeric, ROWH, setFacts, setLayout, sortedOf, treeOf } from './sets.ts'
import { RbTree } from './RbTree.tsx'
import type { SetObj } from './sets.ts'
import './sets.css'

/** Room for the kind of set, above its values. */
export const CAPTION = 22
/** A chained value and the arrow after it. */
export const LINK = CELL + 18

export function SetView({ o, tool, zoom, change, commit }: ViewProps<SetObj>) {
  const { w, h, rows } = setLayout(o)
  const pick = (v: string) => { if (tool === 'select') change({ ...o, pick: o.pick === v ? undefined : v }) }
  const kind = o.hash ? 'unordered_set' : o.multi ? 'multiset' : 'set'
  if (o.hash) {
    const t = hashTable(o)
    const ask = o.q !== undefined && /^-?\d{1,30}$/.test(o.q) ? { b: bucketOf(o.q, t.buckets), at: (t.chains.get(bucketOf(o.q, t.buckets)) ?? []).indexOf(o.q) } : null
    return (
      <div className="set" style={{ width: w, height: h }}>
        <div className="set-kind">{kind}<span>{t.buckets} buckets</span></div>
        <div className="set-body" style={{ top: CAPTION }}>
          <Name value={o.name} onCommit={name => change({ ...o, name })} />
          {rows.map((b, r) => {
            const chain = t.chains.get(b) ?? [], asked = ask?.b === b
            return (
              <div key={b} className={`set-row${asked ? ' asked' : ''}`} style={{ top: r * ROWH }}>
                <span className="set-bucket" title={`Bucket ${b}`}>{b}</span>
                {chain.length === 0 && <span className="set-empty" aria-label={`Bucket ${b} is empty`} />}
                {chain.map((v, k) => {
                  const seen = asked && (ask!.at < 0 || k <= ask!.at), hit = asked && k === ask!.at
                  return (
                    <span key={v} className="set-link" style={{ left: 44 + k * LINK }}>
                      <span role="button" tabIndex={0} className={`cell${o.pick === v ? ' marked' : ''}${hit ? ' hit' : seen ? ' seen' : ''}`} title={v.length > 4 ? v : undefined} onClick={() => pick(v)}>{v}</span>
                      {k < chain.length - 1 && <svg width="18" height="10" aria-hidden="true"><path d="M1 5h14M11 1l4 4-4 4" /></svg>}
                    </span>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    )
  }
  const v = sortedOf(o), at = o.q === undefined ? null : bounds(v, o.q)
  const near = at && numeric(v) && v.length ? closest(v, at.lo, o.q!) : -1
  const its = itersOf(o, v.length), end = at || its.some(p => p.i === v.length)
  const ptrs = at ? (at.lo === at.hi ? [{ name: 'lb ub', i: at.lo }] : [{ name: 'lb', i: at.lo }, { name: 'ub', i: at.hi }]) : []
  const tree = o.tree ? treeOf(o) : null, path = tree && at ? lookup(tree, o.q!) : null
  return (
    <div className="set" style={{ width: w, height: h }}>
      <div className="set-kind">{kind}<span>{v.length === 1 ? '1 value' : `${v.length} values`}{tree && v.length > 0 ? ', red-black tree' : ''}</span></div>
      {tree && <div className="set-tree" style={{ top: CAPTION }}><RbTree v={tree.values} s={tree.shape} cls={i => `${o.pick === tree.values[i] ? 'marked' : ''}${path?.seen.includes(i) ? (i === path.at ? ' hit seen' : ' seen') : ''}`} /></div>}
      <div className="set-body" style={{ top: CAPTION + above(o) }}>
        <Name value={o.name} onCommit={name => change({ ...o, name })} />
        <div className="cells set-cells">
          {v.map((x, i) => (
            <span key={`${x},${i}`} role="button" tabIndex={0} className={`cell${o.pick === x ? ' marked' : ''}${at && i >= at.lo && i < at.hi ? ' hit' : i === near ? ' near' : ''}`} title={x.length > 4 ? x : undefined} onClick={() => pick(x)}>{x}</span>
          ))}
          {v.length === 0 && <span className="cell set-none">{'{ }'}</span>}
          {end && <span className="cell set-end" title="end(): one past the largest value">end</span>}
        </div>
        {its.map((p, k) => {
          const stack = its.slice(0, k).filter(q => q.i === p.i).length
          return (
            <div key={p.name} className="ptr set-it" style={{ left: p.i * CELL + CELL / 2 + stack * 22, top: CELL + 6 }} title="Drag to move it, end() included. Double-click to remove."
              onDoubleClick={() => change({ ...o, its: (o.its ?? []).filter(q => q.name !== p.name) })}
              onPointerDown={e => {
                if (tool !== 'select') return
                e.stopPropagation()
                drag(e, zoom, dx => change({ ...o, its: its.map(q => (q.name === p.name ? { ...q, i: Math.max(0, Math.min(v.length, Math.round(p.i + dx / CELL))) } : q)) }, true), moved => { if (moved) commit() })
              }}>{p.name}</div>
          )
        })}
        {ptrs.map(p => <div key={p.name} className="ptr set-ptr" style={{ left: p.i * CELL + CELL / 2, top: CELL + 6 + (its.length ? 28 : 0) }} title={p.name === 'lb' ? 'lower_bound: the first value not below it' : p.name === 'ub' ? 'upper_bound: the first value above it' : 'lower_bound and upper_bound'}>{p.name}</div>)}
      </div>
    </div>
  )
}

/** Of the values either side of where `q` would go, the nearer one. */
function closest(v: string[], lo: number, q: string): number {
  const d = (i: number) => { const x = BigInt(v[i]!) - BigInt(q); return x < 0n ? -x : x }
  if (lo >= v.length) return v.length - 1
  if (lo === 0) return 0
  return d(lo - 1) <= d(lo) ? lo - 1 : lo
}

type Button = (label: string, run: () => void, title?: string, on?: boolean) => ReactNode
export function setTools(o: SetObj, change: (o: Obj, transient?: boolean) => void, commit: () => void, b: Button): { tools: ReactNode; facts: string[]; hint: string } {
  const canHash = o.items.length > 0 && numeric(o.items)
  const free = ITERATORS.find(n => !(o.its ?? []).some(p => p.name === n))
  return {
    tools: <>
      <Field label="Insert" enter={t => change(insert(o, t))} />
      <Field label={o.hash ? 'Find' : 'Find, or bound'} value={o.q} live={v => change({ ...o, q: v || undefined }, true)} done={commit} />
      {!o.hash && free && b('Add iterator', () => change({ ...o, its: [...(o.its ?? []), { name: free, i: Math.min((o.its ?? []).length, Math.max(0, sortedOf(o).length - 1)) }] }), 'An iterator you can drag along the set, as far as end()')}
      {o.pick !== undefined && b(`Erase ${o.pick}`, () => change(erase(o, o.pick!)))}
      {!o.hash && b('Repeats', () => change({ ...o, multi: !o.multi || undefined, pick: undefined }), o.multi ? 'On: every copy stays, as in a multiset' : 'Off: each value once, as in a set', !!o.multi)}
      {(o.hash || canHash) && b(o.hash ? 'Sorted set' : 'Hash set', () => change({ ...o, hash: !o.hash || undefined, multi: undefined, most: undefined, pick: undefined }), o.hash ? 'Draw it as std::set' : "Draw it as GCC's unordered_set: buckets and chains")}
      {!o.hash && b('Tree', () => change({ ...o, tree: !o.tree || undefined }), o.tree ? 'On: the red-black tree GCC keeps it in, above the values' : 'Show the red-black tree GCC keeps a std::set in', !!o.tree)}
      {o.items.length > 0 && b('Clear', () => change({ ...o, items: [], log: [], pick: undefined, most: undefined }))}
    </>,
    facts: setFacts(o),
    hint: o.hash
      ? 'Each number goes in bucket x mod the bucket count, newest first, as GCC does it. Type in Find to follow a lookup.'
      : o.tree ? 'Type a value in Find to follow lower_bound down the tree. Each value sits above its place in the row.'
      : o.its?.length ? 'Drag an iterator along the values, as far as end(). Double-click it to remove it.' : 'Type a value in Find to see lower_bound (lb) and upper_bound (ub). Click a value to erase it.',
  }
}
