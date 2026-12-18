import { useEffect, useMemo, useRef, useState } from 'react'
import { analyze, fits, pretty } from '../shared/analyze.ts'
import { parseConstraints } from '../shared/constraints.ts'
import type { Constraints } from '../shared/constraints.ts'
import { missingRanges } from '../shared/generate.ts'
import { openHelp } from './Help.tsx'
import { describeShape, inferShape, parseShape, readInput, SHAPE_HELP } from '../shared/shape.ts'
import type { Shape } from '../shared/shape.ts'
import type { Lang, Meta, Problem } from '../shared/types.ts'

export type Understood = { c: Constraints; shape: Shape | null; shapeError: string | null }
export function understand(constraints: string, shapeText: string): Understood {
  const c = parseConstraints(constraints)
  try { const s = parseShape(shapeText); return { c, shape: s.items.length ? s : null, shapeError: null } } catch (e) { return { c, shape: null, shapeError: (e as Error).message } }
}

const COMPARE: Record<Meta['checker'], string> = {
  tokens: 'Your output has to match the expected one. Extra spaces and blank lines are ignored. If the problem accepts several answers, use a checker.',
  float: 'For decimal answers. Numbers may be off by a tiny amount.',
  custom: 'For problems that accept several answers. You write a small program, in the Checker tab, that decides whether an answer is right.',
}

/** Big numbers come as 10¹⁸; drawn as real superscripts, since the interface font has no superscript digits. */
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹'
export const Powers = ({ text }: { text: string }) => <>{text.split(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/).map((part, i) => (i % 2 ? <sup key={i}>{[...part].map(c => SUPS.indexOf(c)).join('')}</sup> : part))}</>

const time = (s: number) => (s < 0.001 ? '<1 ms' : s < 1 ? `${Math.round(s * 1000)} ms` : s < 100 ? `${s.toFixed(1)} s` : s < 86400 ? `${Math.round(s / 60)} min` : s < 3e9 ? `${Math.round(s / 86400)} days` : 'forever')

/** What the constraints imply, shown where you are already looking. */
export function ContextStrip({ p, u, lang, open, setOpen }: { p: Problem; u: Understood; lang: Lang; open: boolean; setOpen: (b: boolean) => void }) {
  const [table, setTable] = useState(false)
  const a = useMemo(() => analyze(u.c, u.shape, p.timeLimit, p.memoryLimit, lang), [u, p.timeLimit, p.memoryLimit, lang])
  return (
    <div className="strip">
      <button className={`setup${open ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>{p.constraints.trim() ? 'Constraints' : 'Add constraints'}</button>
      {!p.constraints.trim() && <span className="quiet">Paste them to get complexity hints and test generators.</span>}
      {a.sizes.map(s => <span key={s.name} className="size">{s.summed && 'Σ'}{s.name} ≤ <Powers text={pretty(s.max)} /></span>)}
      {a.main && a.target && (
        <div className="pop-anchor">
          <button className="target" aria-expanded={table} onClick={() => setTable(!table)}>{a.target} or faster</button>
          {table && (
            <div className="pop complexity">
              <p>Estimated time at {a.main.name} = <Powers text={pretty(a.main.max)} />, against a {p.timeLimit / 1000} s limit</p>
              <table><tbody>{fits(a.main.max, p.timeLimit, lang).map(f => <tr key={f.label} data-v={f.verdict}><td>{f.label}</td><td>{time(f.seconds)}</td><td>{f.verdict}</td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      )}
      {a.warnings.map(w => <span key={w.title} className="warn" tabIndex={0}><Powers text={w.title} /><span className="tip" role="tooltip"><Powers text={w.detail} /></span></span>)}
    </div>
  )
}

export function Setup({ p, u, patch, setChecker, setInputs, onClose }: { p: Problem; u: Understood; patch: (m: Partial<Meta>) => void; setChecker: (c: Meta['checker']) => void; setInputs: (i: Meta['inputs']) => void; onClose: () => void }) {
  const [help, setHelp] = useState(false)
  const samples = p.tests.filter(t => t.input.length < 20_000)
  const status = useMemo(() => {
    if (u.shapeError) return { ok: false, text: u.shapeError }
    if (!u.shape) return null
    for (const t of samples) try { readInput(u.shape, t.input) } catch (e) { return { ok: false, text: `Test ${t.id} doesn't match: ${(e as Error).message}` } }
    const missing = missingRanges(u.shape, u.c)
    if (missing.length) return { ok: false, text: `No range found for ${missing.join(', ')}. Generated tests will guess.` }
    return { ok: true, text: samples.length ? `Matches ${samples.length === 1 ? 'the test' : `all ${samples.length} tests`}` : 'Looks good' }
  }, [u, p.tests])
  const guess = (constraints: string) => inferShape(samples.map(t => t.input), constraints)
  const suggestion = useMemo(() => guess(p.constraints), [p.constraints, p.tests])
  const setConstraints = (constraints: string) => {
    // Keep improving the guess until the person edits the format themselves.
    const auto = !p.shape.trim() || p.shape === guess(p.constraints)
    const next = auto ? guess(constraints) : null
    patch({ constraints, ...(next ? { shape: next } : {}) })
  }
  const num = (k: 'timeLimit' | 'memoryLimit', label: string) => (
    <label>{label}<input type="number" min={1} max={60000} defaultValue={p[k]} onChange={e => { const v = e.target.valueAsNumber; if (v > 0 && v <= 60000) patch({ [k]: v }) }} /></label>
  )
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    // A click anywhere else puts it away, like a menu. The button that opened it toggles it itself.
    const away = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!box.current!.contains(t) && !t.closest('.strip .setup, dialog')) onClose() }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [onClose])
  return (
    <section ref={box} className="setup-panel" aria-label="Constraints and input format" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}>
      <header className="setup-head">
        <h2>Constraints and limits</h2>
        <span className="quiet">Saved as you type</span>
        <span className="grow" />
        <button className="primary" onClick={onClose}>Done</button>
        <button className="setup-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
      </header>
      <div className="panel">
        <div className="panel-col">
          <label htmlFor="cons">Constraints</label>
          <textarea id="cons" autoFocus spellCheck={false} value={p.constraints} onChange={e => setConstraints(e.target.value)} placeholder={'Paste from the statement, for example\n1 ≤ n ≤ 2·10^5\n1 ≤ a_i ≤ 10^9'} />
          <div className="read">{u.c.ranges.map((r, i) => <code key={i}>{r.lo} {r.loStrict ? '<' : '≤'} {r.raw} {r.hiStrict ? '<' : '≤'} {r.hi}</code>)}{u.c.sums.map(s => <code key={s.name}>Σ{s.name} ≤ {s.hi}</code>)}{u.c.parity.map(q => <code key={`par ${q.name}`}>{q.name} {q.odd ? 'odd' : 'even'}</code>)}</div>
          {u.c.notes.length > 0 && <p className="quiet">{u.c.notes.join('. ')}, because copying often loses the superscript.</p>}
        </div>
        <div className="panel-col">
          <div className="row"><label htmlFor="shape">Input format</label><button className="link" aria-expanded={help} onClick={() => setHelp(!help)}>{help ? 'Hide syntax' : 'Syntax'}</button><button className="link" title="Every line the format takes, and what the constraints can say" onClick={() => openHelp('format')}>Reference</button></div>
          <textarea id="shape" spellCheck={false} value={p.shape} onChange={e => patch({ shape: e.target.value })} placeholder={'n\na[n]'} />
          {u.shape && <ol className="reads" aria-label="The input format in words">{describeShape(u.shape).map((l, i) => <li key={i}>{l}</li>)}</ol>}
          {status && <p className={status.ok ? 'good' : 'caution'}>{status.text}</p>}
          {suggestion && suggestion !== p.shape && <button className="link" onClick={() => patch({ shape: suggestion })}>Use the format guessed from the samples</button>}
          {help && <dl className="syntax">{SHAPE_HELP.map(([s, d]) => <div key={s}><dt>{s}</dt><dd>{d}</dd></div>)}</dl>}
        </div>
        <div className="panel-col narrow">
          {num('timeLimit', 'Time limit (ms)')}
          {num('memoryLimit', 'Memory limit (MB)')}
          <label>Compare answers<select value={p.checker} onChange={e => setChecker(e.target.value as Meta['checker'])}><option value="tokens">Exactly</option><option value="float">Within 1e-6</option><option value="custom">With my own checker</option></select>
            <small>{COMPARE[p.checker]}</small></label>
          <label>Stress test inputs<select value={p.inputs} onChange={e => setInputs(e.target.value as Meta['inputs'])}><option value="format">Input format</option><option value="custom">My generator</option></select></label>
        </div>
      </div>
    </section>
  )
}
