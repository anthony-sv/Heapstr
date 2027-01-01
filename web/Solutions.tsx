import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Slot, Solution } from '../shared/types.ts'
import { Icon } from './icons.tsx'

/**
 * One tab per solution. Double-click a tab to rename it; + adds an empty one or a copy of the one
 * you are on, to clean it up, try another idea or write it in another language.
 */
export function SolutionTabs({ list, slot, current, pick, add, rename, remove, children }: {
  list: Solution[]; slot: Slot
  /** the solution that Run uses, even while another tab is open */
  current: Slot
  pick: (s: Slot) => void; add: (copy: boolean) => void; rename: (s: Slot, name: string) => void; remove: (s: Slot) => void
  /** tabs for the other programs, between the solutions and + */
  children?: ReactNode
}) {
  const [editing, setEditing] = useState<Slot | null>(null)
  const [adding, setAdding] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => { if (adding) menu.current?.querySelector('button')?.focus() }, [adding])
  const name = list.find(s => s.slot === current)?.name ?? 'Solution'
  return (
    <>
      {list.map(s => editing === s.slot ? (
        <input key={s.slot} className="tab tab-name" autoFocus defaultValue={s.name} aria-label="Name of this solution" maxLength={40} onFocus={e => e.target.select()}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = s.name; e.currentTarget.blur() } }}
          onBlur={e => { setEditing(null); if (e.target.value.trim() && e.target.value.trim() !== s.name) rename(s.slot, e.target.value.trim()) }} />
      ) : (
        <span key={s.slot} className={`tab sol${slot === s.slot ? ' on' : ''}${current === s.slot && slot !== s.slot && list.length > 1 ? ' runs' : ''}`}>
          <button aria-pressed={slot === s.slot} title={list.length > 1 ? 'Double-click to rename' : 'Double-click to rename. + adds another solution'} onClick={() => pick(s.slot)} onDoubleClick={() => setEditing(s.slot)}>{s.name}</button>
          {s.slot !== 'solution' && <button className="sol-x" aria-label={`Delete ${s.name}`} title={`Delete ${s.name}`} onClick={() => remove(s.slot)}>×</button>}
        </span>
      ))}
      {children}
      <span className="pop-anchor act">
        <button className="tab act sol-add" aria-label="Add a solution" title="Add a solution" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name="plus" size={15} /></button>
        {adding && (
          <div ref={menu} className="menu sol-menu" role="menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setAdding(false) }}
            onKeyDown={e => { if (e.key === 'Escape') setAdding(false) }}>
            <button role="menuitem" onClick={() => { setAdding(false); add(true) }}><Icon name="copy" size={16} />Copy of {name}</button>
            <button role="menuitem" onClick={() => { setAdding(false); add(false) }}><Icon name="page" size={16} />Start from the template</button>
          </div>
        )}
      </span>
    </>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (ms: number) => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** How long you've spent on the problem. It keeps counting while the page is closed, until you stop it. */
export function Timer({ value, toggle, reset }: { value: { ms: number; since?: number } | undefined; toggle: () => void; reset: () => void }) {
  const [, tick] = useState(0)
  const running = value?.since !== undefined
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [running])
  const ms = (value?.ms ?? 0) + (running ? Date.now() - value!.since! : 0)
  return (
    <span className={`timer${running ? ' on' : ''}`}>
      <button onClick={toggle} title={running ? 'Pause the timer (Alt T)' : ms ? 'Carry on timing (Alt T)' : 'Time yourself on this problem (Alt T)'} aria-label={running ? 'Pause the timer' : 'Start the timer'}>
        <Icon name={running ? 'pause' : 'timer'} size={15} />
        {ms || running ? <span className="timer-time">{clock(ms)}</span> : 'Timer'}
      </button>
      {!running && ms > 0 && <button className="timer-reset" title="Back to zero" aria-label="Reset the timer" onClick={reset}>×</button>}
    </span>
  )
}
