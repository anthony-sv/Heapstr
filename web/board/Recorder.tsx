import { useEffect, useMemo, useRef, useState } from 'react'
import { toFrames } from '../../shared/lesson.ts'
import type { Frame, RunLang, Trace } from '../../shared/lesson.ts'
import { CodeLines, Drawing, Fit, Folded, Stack } from '../learn/Stage.tsx'
import type { Places } from '../learn/draw.ts'
import { problemOf } from './fromTrace.ts'
import { openHelp } from '../Help.tsx'
import './recorder.css'

/** Steps with a change in them, or every line when nothing ever changes. */
const framesIn = (t: Trace): Frame[] => { const f = toFrames(t, 'changes'); return f.length ? f : toFrames(t, 'all') }

/** Steps through a recorded run inside a code block. */
export function Recorder({ trace, places, code, lang, input, onPut, onClose }: {
  trace: Trace; places: Places; code: string; lang: RunLang; input: string
  /** adds this moment to the board and says what happened */
  onPut: (f: Frame) => string; onClose: () => void
}) {
  const frames = useMemo(() => framesIn(trace), [trace])
  const [at, setAt] = useState(0)
  const [said, setSaid] = useState<string | null>(null)
  const track = useRef<HTMLInputElement>(null)
  // The slider holds the focus, so the arrow keys step and the board's shortcuts stay out of the way.
  const focus = () => track.current?.focus({ preventScroll: true })
  useEffect(focus, [])
  const frame = frames[at]
  const go = (n: number) => { setAt(Math.max(0, Math.min(frames.length - 1, n))); setSaid(null); focus() }
  const printed = frame ? trace.out.slice(0, frame.out).trimEnd() : ''
  const problem = useMemo(() => problemOf(trace, input), [trace, input])
  const still = (e: React.PointerEvent) => e.stopPropagation()
  return (
    <div className="recorder" onClick={e => { if (!(e.target as HTMLElement).closest('button') && !getSelection()?.toString()) focus() }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      {problem && <p className={`rec-problem${trace.error ? ' bad' : ''}`} role="alert">{problem}</p>}
      <div className="rec-main">
        <div className={`stage-draw${frame?.ran !== undefined ? ' has-fold' : ''}`}>
          {frame?.ran !== undefined && <Folded ran={frame.ran} last={frame.last} {...(trace.folded ? { rounds: trace.folded } : {})} />}
          {frame && !Object.keys(frame.after).length ? <p className="quiet">No variables at this step.</p> : frame ? <Fit max={1.15} reset=""><Drawing t={trace} vars={frame.after} changed={frame.changed} at={places} /></Fit> : <p className="quiet">{trace.error ? 'It stopped before the first step.' : 'There is nothing to step through yet.'}</p>}
          {frame && frame.stack.length > 0 && <Stack calls={frame.stack} most={4} />}
        </div>
        <div className="rec-code">
          <CodeLines code={code} lang={lang} line={frame?.line ?? trace.error?.line ?? null} />
          {printed && <div className="run-out"><span>Printed</span><pre>{printed}</pre></div>}
        </div>
      </div>
      {frame && (
        <div className="run-bar">
          <button disabled={!at} onPointerDown={still} onClick={() => go(at - 1)}>Back</button>
          <div className="run-track" onPointerDown={still}>
            <input ref={track} type="range" min={0} max={Math.max(1, frames.length - 1)} value={at} aria-label="Step" aria-valuetext={`Step ${at + 1} of ${frames.length}, line ${frame.line}`} onChange={e => go(e.target.valueAsNumber)} />
          </div>
          <span className="quiet rec-count" role="status">{said ?? `${at + 1} of ${frames.length}`}</span>
          <button disabled={at === frames.length - 1} onPointerDown={still} onClick={() => go(at + 1)}>Next</button>
          <button title="What gets drawn, and the comments that change it" aria-label="What gets drawn" onPointerDown={still} onClick={() => openHelp('drawn', code)}>?</button>
          <button title="Add this step to the board as drawings you can edit" onPointerDown={still} onClick={() => { setSaid(onPut(frame)); focus() }}>Put on board</button>
        </div>
      )}
    </div>
  )
}
