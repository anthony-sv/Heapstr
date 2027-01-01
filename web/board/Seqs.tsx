import type { ReactNode } from 'react'
import { CELL, R } from './model.ts'
import type { Obj } from './model.ts'
import { Cell, Name } from './objects.tsx'
import { Field } from './MoreStructures.tsx'
import type { ViewProps } from './Structures.tsx'
import { asKind, edit, pop, push, seqFacts, seqLayout, setMin, setMono, toArray } from './seqs.ts'
import type { SeqObj } from './seqs.ts'
import './seqs.css'

export function SeqView({ o, change }: ViewProps<SeqObj>) {
  const l = seqLayout(o), n = o.items.length, heap = o.kind === 'heap', stack = o.kind === 'stack'
  const mark = (text: string, i: number, title: string) => {
    const c = l.cells[i]!
    return <span key={text} className={`seq-end${stack ? ' side' : ''}`} style={stack ? { left: CELL + 8, top: c.y + CELL / 2 } : { left: c.x + CELL / 2, top: c.y + CELL + 5 }} title={title}>{text}</span>
  }
  return (
    <div className={`seq ${o.kind}`} style={{ width: l.w, height: l.h }}>
      {!heap && <i className="seq-walls" style={stack ? { width: CELL + 1, height: l.h - 30 } : { width: l.w + 1, height: CELL + 1 }} />}
      {heap && l.nodes.length > 0 && <>
        <svg overflow="visible" width={1} height={1}>{l.nodes.slice(1).map((p, i) => {
          const up = l.nodes[i >> 1]!, on = o.path?.includes(i + 1) && o.path.includes(i >> 1)
          return <line key={i} x1={up.x} y1={up.y} x2={p.x} y2={p.y} className={`edge${on ? ' on' : ''}`} />
        })}</svg>
        {l.nodes.map((p, i) => <div key={i} className={`node${i === 0 ? ' root' : ''}${o.path?.includes(i) ? ' on' : ''}`} style={{ left: p.x - R, top: p.y - R, width: R * 2, height: R * 2 }} data-long={o.items[i]!.length > 3 || undefined} title={`Place ${i}: ${o.items[i]}`}>{o.items[i]}</div>)}
      </>}
      <div className="seq-name" style={stack ? { top: l.h - 26 } : { top: l.row }}><Name value={o.name} onCommit={name => change({ ...o, name })} /></div>
      {o.items.map((v, i) => (
        <Cell key={i} className={`cell${heap && o.path?.includes(i) ? ' seen' : ''}`} style={{ left: l.cells[i]!.x, top: l.cells[i]!.y }} value={v} label={`${o.name}, place ${i}`} editable={!heap} onCommit={x => change(edit(o, i, x))} />
      ))}
      {n === 0 && <span className="seq-none" style={{ top: l.row, width: stack ? CELL : 2 * CELL }}>empty</span>}
      {heap && o.items.map((_, i) => <span key={i} className="idx" style={{ left: i * CELL, top: l.row + CELL }}>{i}</span>)}
      {n > 0 && stack && mark('top', n - 1, 'The last one in, and the first out')}
      {n > 0 && !stack && !heap && (n === 1 ? mark('front, back', 0, 'The only one: next out, and last in') : <>{mark('front', 0, 'The next one out')}{mark('back', n - 1, 'The last one in')}</>)}
    </div>
  )
}

type Button = (label: string, run: () => void, title?: string, on?: boolean) => ReactNode
export function seqTools(o: SeqObj, change: (o: Obj) => void, b: Button): { tools: ReactNode; facts: string[]; hint: string } {
  const n = o.items.length, deque = o.kind === 'deque', heap = o.kind === 'heap', queue = deque || o.kind === 'queue'
  const order = (m: 'up' | 'down', label: string, sign: string) => b(label, () => change(setMono(o, o.mono === m ? undefined : m)), `Keep it ${label.toLowerCase()}: ${queue ? 'enqueuing' : 'a push'} first takes out every value ${sign} the new one, as a monotonic ${o.kind} does`, o.mono === m)
  return {
    tools: <>
      {/* Named by kind, so what is half typed doesn't end up in another field. */}
      <Field key={`push ${o.kind}`} label={deque && !o.mono ? 'Enqueue back' : queue ? 'Enqueue' : 'Push'} enter={t => change(push(o, t))} />
      {deque && !o.mono && <Field key="front" label="Enqueue front" enter={t => change(push(o, t, true))} />}
      {n > 0 && b(deque ? 'Dequeue front' : queue ? 'Dequeue' : 'Pop', () => change(pop(o)), o.kind === 'stack' ? 'Takes out the top' : heap ? 'Takes out the top, and shows the way the heap mends itself' : 'Takes out the front')}
      {n > 0 && deque && b('Dequeue back', () => change(pop(o, true)), 'Takes out the back')}
      {(o.kind === 'stack' || deque) && <>{order('up', 'Increasing', 'not below')}{order('down', 'Decreasing', 'not above')}</>}
      {heap && b('Smallest on top', () => change(setMin(o, !o.min)), o.min ? 'On: a min-heap, like priority_queue with greater<>, or heapq' : 'Off: a max-heap, like priority_queue', !!o.min)}
      {!heap && (['stack', 'queue', 'deque'] as const).filter(k => k !== o.kind).map(k => b(`As a ${k}`, () => change(asKind(o, k))))}
      {n > 0 && b('As an array', () => change(toArray(o)))}
      {n > 0 && b('Clear', () => change({ ...o, items: [], out: undefined, path: undefined, ...(o.kind === 'stack' ? { y: o.y + (n - 1) * CELL } : {}) }))}
    </>,
    facts: seqFacts(o),
    hint: heap ? 'Type a value and press Enter to push it. The way it went up or down is marked.' : `Type values and press Enter to ${queue ? 'enqueue' : 'push'} them, one after another. Double-click one to change it.`,
  }
}
