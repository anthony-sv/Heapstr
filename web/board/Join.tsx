import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ArrayObj } from './model.ts'

/** Another string on the board, and the test it stands under, if any. */
export type Other = { o: ArrayObj; test?: string }

/** One button for joining a string with another: it opens a list of them, and pointing at one shows it on the board. */
export function Join({ o, others, point, join }: { o: ArrayObj; others: Other[]; /** marks a string on the board, or none */ point: (id: string | null) => void; join: (left: ArrayObj, right: ArrayObj) => void }) {
  const [open, setOpen] = useState(false)
  const [first, setFirst] = useState(false)
  const [on, setOn] = useState<string | null>(null)
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number; room: number } | null>(null)
  const root = useRef<HTMLSpanElement>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null)
  const mark = useRef(point)
  mark.current = point
  const aim = (id: string | null) => { setOn(id); mark.current(id) }
  const close = () => { setOpen(false); aim(null) }
  useEffect(() => () => mark.current(null), [])
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', out, true)
    return () => removeEventListener('pointerdown', out, true)
  }, [open])
  // It opens away from the string, so it doesn't cover the board's strings while one is being chosen, unless there is no room there.
  useLayoutEffect(() => {
    if (!open) return setAt(null)
    const b = button.current!.getBoundingClientRect(), r = root.current!.closest('.board')!.getBoundingClientRect(), W = 320
    const below = r.bottom - b.bottom - 100, above = b.top - r.top - 16
    const left = Math.max(r.left + 8, Math.min(b.left, r.right - W - 8)) - b.left
    const need = Math.min(360, 95 + others.length * 31), mine = root.current!.closest('.board')!.querySelector('.obj.sel')?.getBoundingClientRect(), up = !!mine && mine.top >= b.bottom
    const down = up ? above < need && below > above : below >= need || below >= above
    setAt(down ? { left, top: b.height + 4, room: below } : { left, bottom: b.height + 4, room: above })
  }, [open])
  useEffect(() => { if (at) list.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }) }, [at])

  const picked = others.find(q => q.o.id === on)
  const pair = (q: ArrayObj): [ArrayObj, ArrayObj] => (first ? [q, o] : [o, q])
  const step = (d: number) => {
    const all = [...list.current!.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement)
    all[(i + d + all.length) % all.length]?.focus()
  }
  const side = (q: ArrayObj) => <span className={q.id === o.id ? undefined : 'join-other'}>{q.cells.join('')}</span>
  return (
    <span ref={root} className="join" onKeyDown={e => {
      if (!open) return
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); close(); button.current!.focus() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
    }}>
      <button ref={button} aria-haspopup="dialog" aria-expanded={open} title="A new string: this one and another, one after the other" onClick={() => (open ? close() : setOpen(true))}>Join with…</button>
      {open && at && (
        <div className="join-pop" role="dialog" aria-label={`Join ${o.name} with another string`} style={{ left: at.left, top: at.top, bottom: at.bottom, maxHeight: Math.max(150, Math.min(360, at.room)) }}>
          <div className="join-order" role="group" aria-label="Order">
            <button aria-pressed={!first} onClick={() => setFirst(false)}>{o.name} + other</button>
            <button aria-pressed={first} onClick={() => setFirst(true)}>other + {o.name}</button>
          </div>
          <div ref={list} className="join-list" onPointerLeave={() => aim(null)}>
            {others.map(({ o: q, test }) => (
              <button key={q.id} className={on === q.id ? 'on' : undefined} onPointerEnter={() => aim(q.id)} onFocus={() => aim(q.id)} onClick={() => { close(); join(...pair(q)) }}>
                <b>{q.name}</b><span className="join-word">{q.cells.join('')}</span>{test && <small>{test}</small>}
              </button>
            ))}
          </div>
          <div className="join-made">{picked ? <><span className="join-word">{pair(picked.o).map((q, i) => <span key={i}>{side(q)}</span>)}</span><small>{o.cells.length + picked.o.cells.length} letters</small></> : <small>Point at a string to see the result</small>}</div>
        </div>
      )}
    </span>
  )
}
