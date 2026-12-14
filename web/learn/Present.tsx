import { useEffect, useMemo, useRef, useState } from 'react'
import type { Page } from '../../shared/lesson.ts'
import type { Toolchain } from '../../shared/types.ts'
import { Board, strokePath } from '../board/Board.tsx'
import type { BoardData } from '../board/model.ts'
import { Icon } from '../icons.tsx'
import { ThemeButton } from '../ThemeButton.tsx'
import { Stage } from './Stage.tsx'
import { framesOf } from './useRuns.ts'
import type { Run } from './useRuns.ts'

/** Ink for talking over a step. It's gone as soon as you move on. */
function Pen() {
  const [strokes, setStrokes] = useState<number[][][]>([])
  const box = useRef<SVGSVGElement>(null)
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const r = box.current!.getBoundingClientRect()
    const at = (q: PointerEvent | React.PointerEvent) => [q.clientX - r.left, q.clientY - r.top, q.pressure]
    setStrokes(s => [...s, [at(e)]])
    const move = (ev: PointerEvent) => setStrokes(s => [...s.slice(0, -1), [...s.at(-1)!, at(ev)]])
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }
  return <svg ref={box} className="talk-ink" onPointerDown={down}>{strokes.map((s, i) => <path key={i} d={strokePath(s)} fill="var(--pen-4)" />)}</svg>
}

export function Present({ pages, runs, tools, from, onClose }: { pages: Page[]; runs: Record<string, Run>; tools: Toolchain[] | null; from: { page: number; step: number }; onClose: (at: { page: number; step: number }) => void }) {
  const frames = useMemo(() => pages.map(p => (p.type === 'run' ? framesOf(p, runs[p.id]) : [])), [pages, runs])
  const [at, setAt] = useState({ page: from.page, step: from.step, shown: false })
  const [pen, setPen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const page = pages[at.page]!
  const frame = frames[at.page]![Math.min(at.step, frames[at.page]!.length - 1)]
  const note = page.type === 'run' && frame ? page.notes[frame.key] : undefined
  const waiting = !!note?.ask?.trim() && !at.shown

  const move = (by: 1 | -1) => setAt(a => {
    const list = frames[a.page]!, p = pages[a.page]!
    const key = list[a.step]?.key
    const asks = p.type === 'run' && key !== undefined && !!p.notes[key]?.ask?.trim()
    if (by > 0) {
      if (asks && !a.shown) return { ...a, shown: true }
      if (a.step < list.length - 1) return { ...a, step: a.step + 1, shown: false }
      return a.page < pages.length - 1 ? { page: a.page + 1, step: 0, shown: false } : a
    }
    if (asks && a.shown) return { ...a, shown: false }
    if (a.step > 0) return { ...a, step: a.step - 1, shown: true }
    return a.page > 0 ? { page: a.page - 1, step: Math.max(0, frames[a.page - 1]!.length - 1), shown: true } : a
  })
  const close = useRef(() => {})
  close.current = () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); onClose({ page: at.page, step: at.step }) }

  useEffect(() => {
    const el = root.current!
    el.focus()
    let was = false
    const full = () => { if (document.fullscreenElement) was = true; else if (was) close.current() }
    document.addEventListener('fullscreenchange', full)
    el.requestFullscreen?.().catch(() => { /* it still covers the window */ })
    return () => document.removeEventListener('fullscreenchange', full)
  }, [])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, .cm-editor')) return
      const onButton = (e.target as HTMLElement).closest?.('button')
      // Presentation clickers send Page Up and Page Down.
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !onButton)) { e.preventDefault(); move(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); move(-1) }
      else if (e.key.toLowerCase() === 'd' && page.type === 'run') setPen(p => !p)
      else if (e.key === 'Escape') close.current()
    }
    // Capture, so the board's own use of the space bar doesn't win.
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  })
  const last = at.page === pages.length - 1 && at.step >= frames[at.page]!.length - 1 && !waiting
  const run = runs[page.id]
  return (
    <div ref={root} className="present" tabIndex={-1} role="dialog" aria-label="Presentation">
      {page.title && <h1>{page.title}</h1>}
      <div className="present-body">
        {page.type === 'board' ? <Board key={page.id} tools={tools} initial={page.board as BoardData | null} fitFirst fitMax={2.2} onSave={() => {}} onMakeTest={() => {}} canMakeTest={false} />
          : frame && run?.trace ? <><Stage big t={run.trace} frame={frame} code={page.code} lang={page.lang} id={page.id} say={note?.say} ask={note?.ask} hidden={waiting} />{pen && <Pen key={`${at.page}.${at.step}.${at.shown}`} />}</>
          : <p className="quiet pad">{run?.error ?? run?.trace?.error?.text ?? (run ? 'There is no code on this page.' : 'Recording…')}</p>}
      </div>
      <nav className="present-bar" aria-label="Lesson controls">
        <button onClick={() => move(-1)} disabled={!at.page && !at.step && !(note?.ask && at.shown)}>Back</button>
        <span className="quiet">{at.page + 1} of {pages.length}{frames[at.page]!.length > 1 && ` · step ${at.step + 1} of ${frames[at.page]!.length}`}</span>
        <button className="primary" onClick={() => move(1)} disabled={last}>{waiting ? 'Show' : 'Next'}</button>
        <span className="grow" />
        {page.type === 'run' && <button aria-pressed={pen} className={pen ? 'on' : ''} title="Draw over this step (D)" onClick={() => setPen(!pen)}><Icon name="pen" size={15} />Draw</button>}
        <ThemeButton />
        <button onClick={() => close.current()}>End</button>
      </nav>
    </div>
  )
}
