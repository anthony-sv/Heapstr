import { useMemo, useState } from 'react'
import type { Item } from '../shared/types.ts'
import { LAB } from './common.ts'
import { Icon } from './icons.tsx'
import { STATUS_NAMES } from './Status.tsx'
import { ThemeButton } from './ThemeButton.tsx'

const DAY = 86_400_000, WEEKS = 12
/** Time spent on a problem so far, the running part included. */
const spent = (p: Item, now: number) => (p.timer ? p.timer.ms + (p.timer.since ? now - p.timer.since : 0) : 0)
/** 3 h 20 min, 45 min, under a minute. */
export const hours = (ms: number) => {
  const m = Math.round(ms / 60_000)
  return m < 1 ? (ms ? 'under a minute' : '0 min') : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
/** Monday at midnight, local time: weeks start there. */
const monday = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }
const short = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

type Bar = { key: string; label: string; value: number; tip: string }

/** Vertical bars on one axis, with a tooltip for each. Labels under every bar, or every other when there are many. */
function Columns({ bars, label }: { bars: Bar[]; label: string }) {
  const [at, setAt] = useState<number | null>(null)
  // Whole-number lines, each at its true height: 1, 2, 3 for small counts, then every 2, 5, 10.
  const most = Math.max(1, ...bars.map(b => b.value))
  const step = [1, 2, 5, 10, 20, 50, 100].find(x => most / x <= 4) ?? 200
  const top = Math.ceil(most / step) * step
  const ticks = Array.from({ length: top / step }, (_, i) => (i + 1) * step)
  const every = bars.length > 8 ? 2 : 1
  return (
    <div className="st-cols" role="img" aria-label={`${label}: ${bars.map(b => `${b.label} ${b.value}`).join(', ')}`} onPointerLeave={() => setAt(null)}>
      <div className="st-plot">
        {ticks.map(v => <span key={v} className="st-grid" style={{ bottom: `${(v / top) * 100}%` }}><em>{v}</em></span>)}
        {bars.map((b, i) => (
          <div key={b.key} className={`st-col${at === i ? ' on' : ''}`} onPointerEnter={() => setAt(i)}>
            {b.value > 0 && <i style={{ height: `${(b.value / top) * 100}%` }} />}
            {at === i && <span className="st-tip" role="status">{b.tip}</span>}
          </div>
        ))}
      </div>
      <div className="st-axis">{bars.map((b, i) => <span key={b.key}>{i % every === (bars.length - 1) % every ? b.label : ''}</span>)}</div>
    </div>
  )
}

/** Horizontal bars with the name before and the number after: easy to read for long names. */
function Rows({ bars }: { bars: Bar[] }) {
  const top = Math.max(1, ...bars.map(b => b.value))
  return (
    <ul className="st-rows">
      {bars.map(b => (
        <li key={b.key} title={b.tip}>
          <span>{b.label}</span>
          <div><i style={{ width: `${(b.value / top) * 100}%` }} /></div>
          <b>{b.value}</b>
        </li>
      ))}
    </ul>
  )
}

/** What you have solved, how long it took, and what is waiting for you. */
export function Stats({ items }: { items: Item[] | null }) {
  const now = Date.now()
  const s = useMemo(() => {
    const problems = (items ?? []).filter(p => p.kind === 'problem')
    const solved = problems.filter(p => p.status === 'solved')
    const timed = solved.map(p => spent(p, now)).filter(ms => ms > 0)
    // Solved each week, oldest first, ending with this one.
    const start = monday(now) - (WEEKS - 1) * 7 * DAY
    const weeks: Bar[] = Array.from({ length: WEEKS }, (_, i) => {
      const from = start + i * 7 * DAY, to = from + 7 * DAY
      const n = solved.filter(p => { const t = Date.parse(p.solvedAt ?? ''); return t >= from && t < to }).length
      return { key: String(from), label: short.format(from), value: n, tip: `Week of ${short.format(from)}: ${n} solved` }
    })
    // Tags of solved problems, the most solved first.
    const byTag = new Map<string, { n: number; ms: number }>()
    for (const p of solved) for (const t of p.tags ?? []) { const x = byTag.get(t) ?? { n: 0, ms: 0 }; byTag.set(t, { n: x.n + 1, ms: x.ms + spent(p, now) }) }
    const tags: Bar[] = [...byTag].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).slice(0, 12)
      .map(([t, x]) => ({ key: t, label: t, value: x.n, tip: `${t}: ${x.n} solved${x.ms ? `, ${hours(x.ms)} in all` : ''}` }))
    // Difficulty in steps of 100, from the easiest to the hardest you have solved.
    const rated = solved.flatMap(p => (p.rating ? [Math.floor(p.rating / 100) * 100] : []))
    const levels: Bar[] = rated.length ? Array.from({ length: (Math.max(...rated) - Math.min(...rated)) / 100 + 1 }, (_, i) => {
      const r = Math.min(...rated) + i * 100, n = rated.filter(x => x === r).length
      return { key: String(r), label: String(r), value: n, tip: `${r}: ${n} solved` }
    }) : []
    const total = problems.reduce((a, p) => a + spent(p, now), 0)
    const median = timed.length ? [...timed].sort((a, b) => a - b)[Math.floor(timed.length / 2)]! : 0
    const thisWeek = weeks.at(-1)!.value
    return {
      problems, solved, total, median, timed: timed.length, weeks, tags, levels, thisWeek, untagged: solved.filter(p => !p.tags?.length).length, unrated: solved.length - rated.length,
      upsolve: problems.filter(p => p.status === 'upsolve').sort((a, b) => b.updated - a.updated),
      trying: problems.filter(p => p.status === 'trying').sort((a, b) => b.updated - a.updated),
    }
  }, [items])

  const list = (ps: Item[], none: string) => ps.length
    ? <ul className="st-list">{ps.slice(0, 8).map(p => <li key={p.id}><a href={`#${p.id}`}>{p.name || 'Untitled'}</a><span>{[p.rating, p.tags?.slice(0, 3).join(', '), spent(p, now) ? hours(spent(p, now)) : ''].filter(Boolean).join(' · ')}</span></li>)}{ps.length > 8 && <li className="quiet">and {ps.length - 8} more</li>}</ul>
    : <p className="quiet">{none}</p>

  return (
    <main className="stats">
      <header className="st-top">
        <a href={`#${LAB}`} className="st-back"><Icon name="left" size={16} />CP Lab</a>
        <h1>Stats</h1>
        <span className="grow" />
        <ThemeButton />
      </header>
      {items && !s.problems.length ? <p className="st-empty">No problems yet. Paste one in CP Lab, mark it solved when the judge accepts it, and your progress shows here.</p> : <>
        <section className="st-tiles" aria-label="In numbers">
          <div><strong>{s.solved.length}</strong><span>{STATUS_NAMES.solved.toLowerCase()}{s.thisWeek ? `, ${s.thisWeek} this week` : ''}</span></div>
          <div><strong>{s.trying.length}</strong><span>still trying</span></div>
          <div><strong>{s.upsolve.length}</strong><span>to upsolve</span></div>
          <div><strong>{hours(s.total)}</strong><span>on the timer, in all</span></div>
          <div><strong>{s.median ? hours(s.median) : '–'}</strong><span>{s.median ? `typical solve, over ${s.timed} timed` : 'typical solve: time one with Alt+T'}</span></div>
        </section>

        <section className="st-card">
          <h2>Solved each week</h2>
          <p className="quiet">The last {WEEKS} weeks, counted from when you marked each problem solved.</p>
          <Columns bars={s.weeks} label="Problems solved each week" />
        </section>

        <div className="st-two">
          <section className="st-card">
            <h2>Topics</h2>
            <p className="quiet">Solved problems by tag{s.untagged ? `; ${s.untagged} have no tags` : ''}.</p>
            {s.tags.length ? <Rows bars={s.tags} /> : <p className="quiet">Add tags to a problem with the status button at its top, such as dp or graphs.</p>}
          </section>
          <section className="st-card">
            <h2>Difficulty</h2>
            <p className="quiet">Solved problems by rating{s.unrated ? `; ${s.unrated} have none` : ''}.</p>
            {s.levels.length ? <Columns bars={s.levels} label="Problems solved by difficulty" /> : <p className="quiet">Give a problem a difficulty, such as 1600, with the status button at its top.</p>}
          </section>
        </div>

        <div className="st-two">
          <section className="st-card">
            <h2>To upsolve</h2>
            {list(s.upsolve, 'Nothing waiting. Mark a problem Upsolve later to keep it here.')}
          </section>
          <section className="st-card">
            <h2>Still trying</h2>
            {list(s.trying, 'Nothing open.')}
          </section>
        </div>
      </>}
    </main>
  )
}
