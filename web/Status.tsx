import { useEffect, useRef, useState } from 'react'
import { STATUSES } from '../shared/types.ts'
import type { Meta, Status } from '../shared/types.ts'

export const STATUS_NAMES: Record<Status, string> = { trying: 'Trying', solved: 'Solved', upsolve: 'Upsolve later' }
const ABOUT: Record<Status, string> = { trying: 'Working on it', solved: 'Accepted on the judge', upsolve: 'Come back after the contest' }

/** A coloured dot and, unless `bare`, the name: how a problem is going at a glance. */
export function StatusMark({ status, rating, bare }: { status?: Status; rating?: number; bare?: boolean }) {
  if (!status && !rating) return null
  return (
    <span className="status-mark" data-status={status}>
      {status && <i aria-hidden="true" />}
      {status && !bare && STATUS_NAMES[status]}
      {rating !== undefined && <b title="Difficulty">{rating}</b>}
    </span>
  )
}

/** The status, difficulty and tags of a problem, in the bar at the top. */
export function StatusPicker({ p, tags, patch }: { p: Meta; /** every tag in use, to suggest */ tags: string[]; patch: (m: Partial<Meta> | { status?: Status | null; rating?: number | null }) => void }) {
  const [open, setOpen] = useState(false)
  const [tag, setTag] = useState('')
  const [rating, setRating] = useState(p.rating ? String(p.rating) : '')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => setRating(p.rating ? String(p.rating) : ''), [p.rating])
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true) }
  }, [open])
  const mine = p.tags ?? []
  const add = (t: string) => { const x = t.trim().toLowerCase(); if (x && !mine.includes(x)) patch({ tags: [...mine, x] }); setTag('') }
  const keepRating = () => { const n = Number(rating); if (!rating.trim()) { if (p.rating) patch({ rating: null }) } else if (Number.isFinite(n) && n > 0 && n !== p.rating) patch({ rating: Math.round(n) }) }
  const offered = tags.filter(t => !mine.includes(t) && t.includes(tag.trim().toLowerCase())).slice(0, 8)
  return (
    <div className="pop-anchor status-picker" ref={box}>
      <button className={`status-button${p.status ? ' set' : ''}`} data-status={p.status} aria-expanded={open} title="Status, difficulty and tags" onClick={() => setOpen(!open)}>
        <i aria-hidden="true" />{p.status ? STATUS_NAMES[p.status] : 'Not started'}{p.rating !== undefined && <b>{p.rating}</b>}
      </button>
      {open && (
        <div className="pop status-pop">
          <div className="status-list" role="radiogroup" aria-label="Status">
            {([undefined, ...STATUSES] as (Status | undefined)[]).map(s => (
              <button key={s ?? 'none'} role="radio" aria-checked={p.status === s} data-status={s} className={p.status === s ? 'on' : ''} onClick={() => patch({ status: s ?? null })}>
                <i aria-hidden="true" /><span><strong>{s ? STATUS_NAMES[s] : 'Not started'}</strong><small>{s ? ABOUT[s] : 'Nothing yet'}</small></span>
              </button>
            ))}
          </div>
          <label className="status-field">Difficulty
            <input inputMode="numeric" placeholder="1600" value={rating} onChange={e => setRating(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} onBlur={keepRating} onKeyDown={e => { if (e.key === 'Enter') keepRating() }} />
          </label>
          <div className="status-field">Tags
            <div className="tag-box">
              {mine.map(t => <span key={t} className="topic">{t}<button aria-label={`Remove ${t}`} onClick={() => patch({ tags: mine.filter(x => x !== t) })}>×</button></span>)}
              <input value={tag} placeholder={mine.length ? '' : 'dp, graphs, greedy'} aria-label="Add a tag"
                onChange={e => setTag(e.target.value)}
                onKeyDown={e => {
                  if ((e.key === 'Enter' || e.key === ',') && tag.trim()) { e.preventDefault(); add(tag) }
                  if (e.key === 'Backspace' && !tag && mine.length) patch({ tags: mine.slice(0, -1) })
                }} />
            </div>
            {offered.length > 0 && <div className="tag-offer">{offered.map(t => <button key={t} onClick={() => add(t)}>{t}</button>)}</div>}
          </div>
        </div>
      )}
    </div>
  )
}
