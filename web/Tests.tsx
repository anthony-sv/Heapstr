import { useState } from 'react'
import { Glide } from './Glide.tsx'
import { Icon } from './icons.tsx'
import type { Preset } from '../shared/generate.ts'
import type { Check, RunResult, StressEvent, Test } from '../shared/types.ts'

export type Failure = Extract<StressEvent, { type: 'failure' }>
export type StressState = { status: string; share?: number; /** a failure was found, and a smaller one is being looked for */ shrinking?: boolean; failure?: Failure; clean?: number } | null
const checkTitle = (c: Check) => `${c.line ? `Line ${c.line}: ` : ''}${c.title}`

/** What the run with sanitizers found on this test. */
function CheckView({ c, onLine }: { c: Check; onLine: (line: number) => void }) {
  if (!c.found) return <p className="check quiet">{c.title}, so this test is only partly checked for overflow and bad memory.</p>
  return (
    <details className="check" title="Found when this test ran again with -fsanitize=address,undefined -D_GLIBCXX_DEBUG">
      <summary><strong className="bad">{checkTitle(c)}</strong>
        {c.line && <button onClick={e => { e.preventDefault(); onLine(c.line!) }}>Go to line {c.line}</button>}</summary>
      <pre>{c.log}</pre>
    </details>
  )
}

export const VERDICT = { AC: 'Accepted', WA: 'Wrong answer', TLE: 'Too slow', MLE: 'Too much memory', RE: 'Runtime error', RAN: 'Finished', JE: 'The checker failed' }
/** Memory as people read it: 840 KB, 12.4 MB, 256 MB. */
export const mb = (kb: number) => (kb < 1024 ? `${kb} KB` : kb < 10 * 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb / 1024)} MB`)
const cost = (r: RunResult) => `${r.ms} ms${r.kb !== undefined ? ` · ${mb(r.kb)}` : ''}`
const BIG = 20_000

const LINES = 400
/** A size as people read it: 840 bytes, 195 KB, 3.4 MB. */
export const size = (bytes: number) => bytes < 1024 ? `${bytes} bytes` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
const tidy = (l: string | undefined) => (l ?? '').trim().split(/\s+/).join(' ')

/** Where two outputs part, so a long one opens there. -1 when they agree on every line there is. */
export function firstDifference(got: string[], want: string[]) {
  for (let i = 0; i < Math.max(got.length, want.length); i++) if (tidy(got[i]) !== tidy(want[i])) return i
  return -1
}

/** With a custom checker a different answer isn't a mistake, so nothing is marked. `bytes` is the full size when only the start of `got` was kept. */
function Diff({ got, want, plain, bytes }: { got: string; want: string; plain?: boolean; bytes?: number }) {
  const g = got.trimEnd().split('\n'), w = want.trimEnd().split('\n')
  // A cut output ends in the middle of a line, which would look like a difference.
  if (bytes !== undefined) g.pop()
  const first = plain ? -1 : firstDifference(g, w)
  const unseen = bytes !== undefined && first >= g.length
  // Open a long output where it goes wrong, with some lines that match above.
  const from = first > LINES - 100 && !unseen ? first - 5 : 0
  const show = (lines: string[]) => (
    <pre>{from > 0 && <em>{`… ${from.toLocaleString('en')} lines that match\n`}</em>}
      {lines.slice(from, from + LINES).map((l, k) => <span key={from + k} className={plain || from + k !== first && tidy(l) === tidy((lines === g ? w : g)[from + k]) ? '' : 'off'}>{l || ' '}{'\n'}</span>)}
      {lines.length > from + LINES && <em>{`… ${(lines.length - from - LINES).toLocaleString('en')} more lines`}</em>}</pre>
  )
  const where = first < 0 || unseen ? '' : ` · first difference on line ${(first + 1).toLocaleString('en')}`
  return <>
    <Field label={`${plain ? 'One right answer' : 'Expected'}${where}`}>{show(w)}</Field>
    <Field label="Your output">{got.trim() ? show(g) : <pre className="quiet">No output</pre>}</Field>
    {bytes !== undefined && <p className="quiet">{unseen ? `The first ${g.length.toLocaleString('en')} lines match. The output was ${size(bytes)}, and only the first ${size(new TextEncoder().encode(got).length)} were kept, so the difference comes later.` : `The output was ${size(bytes)}. Only the first ${size(new TextEncoder().encode(got).length)} were kept.`}</p>}
  </>
}
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="field"><span>{label}</span>{children}</div>
const Big = ({ text, bytes }: { text: string; bytes?: number }) => <pre>{text.slice(0, 1500)}{(text.length > 1500 || bytes !== undefined) && <em>{`\n… ${size(bytes ?? text.length)} in total`}</em>}</pre>

export function StressView({ s, custom, onShow, onSave, onClose }: { s: NonNullable<StressState>; custom: boolean; onShow: () => void; onSave: () => void; onClose: () => void }) {
  const f = s.failure
  return (
    <div className="stress">
      <div className="row">
        <strong key={f ? 'failure' : s.clean ? 'clean' : 'status'} className={f ? 'bad' : s.clean ? 'good' : ''}>{f ? `${VERDICT[f.verdict]}, found on round ${f.foundAt}` : s.clean ? `No difference in ${s.clean} rounds` : s.status}</strong>
        <span className="grow" />
        {f && <><button className="primary" onClick={onShow}>Show on board</button><button onClick={onSave}>Save as test</button></>}
        {(f || s.clean) && <button onClick={onClose}>Close</button>}
      </div>
      {s.share !== undefined && !f && !s.clean && <div className={`meter${s.shrinking ? ' shrink' : ''}`} role="progressbar" aria-label="Stress test progress" aria-valuenow={Math.round(s.share * 100)} aria-valuemin={0} aria-valuemax={100}><i key={s.shrinking ? 'shrink' : 'run'} style={{ width: `${s.share * 100}%` }} /></div>}
      {f && <div className="io"><Field label="Input"><pre>{f.input}</pre></Field><Diff got={f.actual} want={f.expected} plain={custom} {...(f.bytes !== undefined ? { bytes: f.bytes } : {})} />{f.note && <Field label="Checker"><pre>{f.note}</pre></Field>}{f.stderr && <Field label="Error"><pre className="bad">{f.stderr}</pre></Field>}</div>}
    </div>
  )
}

export function Tests({ tests, results, now, selected, select, save, add, remove, show, cases, fill, presets, onPreset, canFill, busy, custom, onCustom, onStep, onDebug, onLine, ownGenerator, onOwnGenerator, onMake, lead, summary, children }: {
  tests: Test[]; results: Record<string, RunResult>; /** the test running, or being checked */ now: { id: string; checking: boolean } | null; selected: string | null; select: (id: string) => void; save: (t: Test) => void; add: () => void
  remove: (id: string) => void; show: (t: Test, keep?: boolean, at?: number) => void; /** how many test cases a test holds, when it has several */ cases: (t: Test) => number; fill: (t: Test) => void; presets: Preset[] | null; onPreset: (p: Preset) => void; canFill: boolean; busy: boolean; custom: boolean; onCustom: () => void
  /** runs a test with every check on; absent when the language or the computer can't */
  onDebug?: (t: Test) => void; /** opens the code at this line */ onLine: (line: number) => void; /** steps through the solution on the board */ onStep?: (t: Test) => void; ownGenerator: boolean; onOwnGenerator: () => void; /** one test of this size from your generator */ onMake: (size: number) => void
  /** tabs shown before the tests, and what they display; without children the selected test is shown */
  lead: React.ReactNode; summary: React.ReactNode; children: React.ReactNode
}) {
  const [menu, setMenu] = useState(false)
  const [size, setSize] = useState('10')
  // Which test case Show on board draws, for each test.
  const [at, setAt] = useState<Record<string, number>>({})
  const make = () => { const n = Number(size); if (n >= 1) { onMake(n); setMenu(false) } }
  const t = tests.find(x => x.id === selected) ?? tests[0]
  const r = t && results[t.id]
  return (
    <div className="tests">
      <div className="tabs">
        <div className="files">
        <Glide on=".tab.on:not(.act)" />
        {lead}
        {tests.map(x => {
          const v = results[x.id], ub = v?.check?.found
          return <button key={x.id} className={`tab${!children && x === t ? ' on' : ''}`} aria-pressed={!children && x === t} data-v={ub ? 'UB' : v?.verdict} data-now={now?.id === x.id ? (now.checking ? 'check' : 'run') : undefined} title={[x.note, v && `${VERDICT[v.verdict]}, ${cost(v)}`, ub && checkTitle(v.check!)].filter(Boolean).join(' · ')} onClick={() => select(x.id)}>{x.id.replace(/^0/, '')}{v && <i key={ub ? 'UB' : v.verdict}>{ub ? 'UB' : v.verdict === 'RAN' ? `${v.ms} ms` : v.verdict}</i>}</button>
        })}
        <button className="tab act" onClick={add}>+ Test</button>
        <div className="pop-anchor act">
          <button className={`tab act${menu ? ' on' : ''}`} aria-expanded={menu} onClick={() => setMenu(!menu)}>Generate</button>
          {menu && (
            <div className="pop generate">
              {ownGenerator ? (
                <form onSubmit={e => { e.preventDefault(); make() }}>
                  <label>From your generator, size<input type="number" min={1} max={1e9} value={size} autoFocus onChange={e => setSize(e.target.value)} /></label>
                  <button className="primary" disabled={busy}>Make a test</button>
                </form>
              ) : <button onClick={() => { onOwnGenerator(); setMenu(false) }}><strong>Write your own generator</strong><span>For inputs with a special structure</span></button>}
              {presets ? presets.map(p => <button key={p.id} onClick={() => { onPreset(p); setMenu(false) }}><strong>{p.label}</strong><span>{p.why}</span></button>)
                : <p>Describe the input format under Constraints, and Heapstr can generate tests for it.</p>}
            </div>
          )}
        </div>
        </div>
        <span className="grow" />
        {summary}
      </div>
      <div className="pane">{children ?? (t ? (
        <div className="detail" key={t.id}>
          <div className="row">
            {r ? <strong className={r.verdict === 'AC' ? 'good' : r.verdict === 'RAN' ? '' : 'bad'}>{VERDICT[r.verdict]} <span className="quiet">{cost(r)}</span></strong> : <span className="quiet">{t.note ?? 'Not run yet'}</span>}
            {r?.verdict === 'WA' && !custom && <button className="link" onClick={onCustom}>Are several answers right?</button>}
            <span className="grow" />
            {r && r.verdict !== 'AC' && r.verdict !== 'JE' && !r.check?.found && onDebug && <button disabled={busy} title="Runs again with checks for bad indexes, overflow and memory errors" onClick={() => onDebug(t)}>Debug run</button>}
            {onStep && t.input.length <= 2000 && <button title="Watch your code run on this test, line by line, on the board" onClick={() => onStep(t)}>Step through</button>}
            {(() => {
              const n = cases(t), i = Math.min(at[t.id] ?? 0, Math.max(0, n - 1))
              return <>
                {n > 1 && <label className="case-pick" title="Which test case Show on board and Add to board draw">Case
                  <input type="number" min={1} max={n} value={i + 1} aria-label={`Test case, 1 to ${n}`}
                    onChange={e => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= n) setAt({ ...at, [t.id]: v - 1 }) }} />
                  <span className="quiet">of {n}</span></label>}
                <button title="Draws this test in place of the last one" onClick={() => show(t, false, i)}>Show on board</button>
                <button title="Keeps what is on the board and draws this test beside it" onClick={() => show(t, true, i)}>Add to board</button>
              </>
            })()}
            {!t.output.trim() && canFill && <button disabled={busy} onClick={() => fill(t)}>Answer from brute force</button>}
            <i className="row-gap" />
            <button className="danger-icon" aria-label={`Delete test ${tests.indexOf(t) + 1}`} title="Delete this test" onClick={() => remove(t.id)}><Icon name="trash" size={16} /></button>
          </div>
          {r?.check && <CheckView c={r.check} onLine={onLine} />}
          <div className="io">
            <Field label="Input">{t.input.length > BIG ? <Big text={t.input} /> : <textarea spellCheck={false} aria-label="Input" value={t.input} onChange={e => save({ ...t, input: e.target.value })} />}</Field>
            {r?.verdict === 'WA' || r?.verdict === 'JE' ? <Diff got={r.output} want={t.output} plain={custom} {...(r.bytes !== undefined ? { bytes: r.bytes } : {})} /> : <>
              <Field label="Expected">{t.output.length > BIG ? <Big text={t.output} /> : <textarea spellCheck={false} aria-label="Expected" value={t.output} placeholder="Unknown" onChange={e => save({ ...t, output: e.target.value })} />}</Field>
              {r && <Field label="Your output"><Big text={r.output} {...(r.bytes !== undefined ? { bytes: r.bytes } : {})} /></Field>}
            </>}
            {r?.note && <Field label="Checker"><pre className={r.verdict === 'JE' ? 'bad' : ''}>{r.note}</pre></Field>}
            {r?.stderr && <Field label={r.verdict === 'RE' ? 'Error' : 'stderr'}><pre className={r.verdict === 'RE' ? 'bad' : ''}>{r.stderr}</pre></Field>}
          </div>
        </div>
      ) : <p className="quiet pad">No tests yet. Add one from the statement, or generate some.</p>)}</div>
    </div>
  )
}
