import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { evaluate } from '../../shared/calculator.ts'
import { Icon } from '../icons.tsx'
import { GROUPS, MODULI, solve, TOOLS } from './contest.ts'
import type { Line } from './contest.ts'
import { drag } from './objects.tsx'
import './calculator.css'

type Mode = 'basic' | 'scientific' | 'contest'
const MODES: [Mode, string][] = [['basic', 'Basic'], ['scientific', 'Scientific'], ['contest', 'Contest']]
type Saved = { mode: Mode; deg: boolean; /** whether the history is open */ history: boolean; tape: Line[] }
const KEY = 'calculator', KEEP = 30

function saved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    const text = (v: unknown) => typeof v === 'string'
    const tape = (Array.isArray(s.tape) ? s.tape : []).filter(l => l && text(l.q) && text(l.value) && text(l.detail) && (l.raw === undefined || text(l.raw)))
    return { mode: MODES.find(m => m[0] === s.mode)?.[0] ?? 'basic', deg: s.deg === true, history: s.history === true, tape: tape.slice(-KEEP) }
  } catch { return { mode: 'basic', deg: false, history: false, tape: [] } }
}

/** label, what it types, and what it is when that isn't obvious */
type Key = [label: string, types: string, title?: string]
const SCIENCE: Key[] = [
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['π', 'π', 'Pi'], ['e', 'e', "Euler's number"],
  ['sin⁻¹', 'asin(', 'Inverse sine'], ['cos⁻¹', 'acos(', 'Inverse cosine'], ['tan⁻¹', 'atan(', 'Inverse tangent'], ['n!', '!', 'Factorial'], ['|x|', 'abs(', 'Absolute value'],
  ['ln', 'ln(', 'Natural logarithm'], ['log', 'log(', 'Logarithm, base 10. log(8, 2) uses base 2'], ['log₂', 'log2(', 'Logarithm, base 2'], ['⌊x⌋', 'floor(', 'Round down'], ['⌈x⌉', 'ceil(', 'Round up'],
]
const KEYS: Key[] = [
  ['(', '(', 'Open bracket'], [')', ')', 'Close bracket'], ['x²', '^2', 'Squared'], ['xʸ', '^', 'To the power'], ['√', 'sqrt(', 'Square root'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['back', '', 'Delete'], ['C', '', 'Clear'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×', 'Times'], ['÷', '÷', 'Divided by'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'Plus'], ['−', '−', 'Minus'],
  ['0', '0'], ['.', '.', 'Point'], ['Ans', 'ans', 'The last answer'], ['mod', ' mod ', 'Remainder'], ['=', '', 'Equals'],
]
/** Reads well later on: with the number `ans` stood for, and nothing Markdown would take for formatting. */
const pretty = (q: string, ans = 'ans') => q.trim().replace(/\*\*/g, '^').replace(/\*/g, '×').replace(/\s+/g, ' ').replace(/\bans\b/gi, (_, at: number) => (ans.startsWith('-') && at + 3 < q.trim().length ? `(${ans})` : ans))
const touch = matchMedia('(pointer: coarse)').matches
/** Pressing a button must not take the cursor out of the calculation. */
const still = (e: React.PointerEvent) => e.preventDefault()

export function Calculator({ onPut, onClose }: { /** adds an answer to the board */ onPut: (what: string, value: string) => void; onClose: () => void }) {
  const [s, setS] = useState(saved)
  const { mode, deg, history, tape } = s
  const keep = (p: Partial<Saved>) => { const next = { ...s, ...p }; setS(next); localStorage.setItem(KEY, JSON.stringify(next)) }
  const [q, setQ] = useState('')
  /** the box shows an answer, which the next digit replaces and the next sign continues */
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tool, setTool] = useState(TOOLS[0]!)
  const [typed, setTyped] = useState<Record<string, string[]>>({})
  const [copied, setCopied] = useState(false)
  /** how far back the up arrow has gone */
  const [back, setBack] = useState(0)
  const root = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null), roll = useRef<HTMLDivElement>(null)
  const caret = useRef<number | null>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)

  const ans = tape.findLast(l => l.raw !== undefined)?.raw
  const worked = mode !== 'contest' && !done && q.trim() ? evaluate(q, { deg, ans }) : null
  const live: Line | null = mode === 'contest' ? solve(tool, typed[tool.id] ?? []) : worked && !('error' in worked) ? { ...worked, q: pretty(q, ans) } : done ? tape.at(-1) ?? null : null
  const ready = live?.value ? live : null

  const inside = (x: number, y: number) => {
    const el = root.current!, b = el.offsetParent as HTMLElement
    return { x: Math.max(0, Math.min(x, b.clientWidth - el.offsetWidth)), y: Math.max(0, Math.min(y, b.clientHeight - el.offsetHeight)) }
  }
  useEffect(() => { if (!touch) root.current!.querySelector<HTMLInputElement>('.calc-main input')?.focus({ preventScroll: true }) }, [mode, tool])
  useLayoutEffect(() => { if (roll.current) roll.current.scrollTop = roll.current.scrollHeight }, [tape, mode, history])
  useLayoutEffect(() => {
    const el = input.current, to = caret.current
    caret.current = null
    if (!el || to === null) return
    el.setSelectionRange(to, to)
    if (to === q.length) el.scrollLeft = el.scrollWidth
  }, [q])
  // The board can get smaller, and this can get taller, while it is open.
  useEffect(() => {
    const watch = new ResizeObserver(() => setAt(p => p && inside(p.x, p.y)))
    watch.observe(root.current!.offsetParent!)
    watch.observe(root.current!)
    return () => watch.disconnect()
  }, [])

  const note = (l: Line) => { const last = tape.at(-1); if (last?.q !== l.q || last.value !== l.value) keep({ tape: [...tape, l].slice(-KEEP) }); setBack(0) }
  const change = (text: string) => { setDone(false); setError(null); setCopied(false); setQ(text) }
  const equals = () => {
    if (done || !q.trim()) return
    const r = evaluate(q, { deg, ans })
    if ('error' in r) return setError(r.error)
    note({ ...r, q: pretty(q, ans) })
    const next = r.raw === undefined ? '' : r.value
    caret.current = next.length
    setQ(next); setDone(true); setError(null); setCopied(false)
  }
  /** Types at the cursor, the way a key on the keyboard would. */
  const type = (text: string) => {
    const el = input.current!
    let before = q.slice(0, el.selectionStart ?? q.length), after = q.slice(el.selectionEnd ?? q.length)
    if (done) { before = /^( mod |[×÷+−^!])/.test(text) ? 'ans' : ''; after = '' }
    caret.current = before.length + text.length
    change(before + text + after)
  }
  const press = (k: Key) => {
    if (k[0] === '=') return equals()
    if (k[0] === 'C') return change('')
    if (k[0] !== 'back') return type(k[1])
    if (done) return change('')
    const el = input.current!, to = el.selectionEnd ?? q.length, from = el.selectionStart ?? to
    // sin( and the like go in one press, just as they came.
    const start = from === to ? from - (/([a-z]+\d*\(|ans| mod |.)$/.exec(q.slice(0, to))?.[0].length ?? 0) : from
    caret.current = start
    change(q.slice(0, start) + q.slice(to))
  }
  const fill = (i: number, v: string) => {
    setCopied(false); setError(null)
    setTyped({ ...typed, [tool.id]: tool.fields.map((_, j) => (j === i ? v : typed[tool.id]?.[j] ?? '')) })
  }
  const copy = () => { if (ready) void navigator.clipboard.writeText(ready.value).then(() => setCopied(true), () => setError("Couldn't copy")) }
  const put = () => { if (ready) { note(ready); onPut(ready.q, ready.value) } }
  const key = (k: Key) => (
    <button key={k[0]} type="button" className={/^[\d.]$/.test(k[0]) ? 'digit' : k[0] === '=' ? 'primary' : ''} aria-label={k[2] ?? k[0]} title={k[2]} onPointerDown={still} onClick={() => press(k)}>
      {k[0] === 'back' ? <Icon name="backspace" size={18} /> : k[0]}
    </button>
  )

  return (
    <section ref={root} className={`calculator ${mode}`} aria-label="Calculator" style={at ? { left: at.x, top: at.y, right: 'auto' } : undefined}
      onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}>
      <header onPointerDown={e => {
        if (e.button !== 0) return
        const { offsetLeft: x, offsetTop: y } = root.current!
        drag(e, 1, (dx, dy) => setAt(inside(x + dx, y + dy)), moved => {
          if (!moved) return
          // The buttons up here can be dragged by too, so don't also press the one it started on.
          const eat = (ev: MouseEvent) => ev.stopPropagation()
          window.addEventListener('click', eat, { capture: true, once: true })
          setTimeout(() => window.removeEventListener('click', eat, { capture: true }))
        })
      }}>
        <div className="tabs-text" role="group" aria-label="Kind of calculator">
          {MODES.map(([m, label]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { keep({ mode: m }); setError(null); setCopied(false) }}>{label}</button>)}
        </div>
        <button type="button" className="calc-top" aria-label="History" aria-expanded={history} title={history ? 'Hide the history' : 'Show the history'} onClick={() => keep({ history: !history })}><Icon name="history" size={17} /></button>
        <button type="button" className="calc-top calc-close" aria-label="Close the calculator" title="Close (Escape)" onClick={onClose}>×</button>
      </header>

      {history && <div ref={roll} className="calc-tape" aria-label="Earlier answers">
        {tape.length ? <button type="button" className="link" onClick={() => { keep({ tape: [] }); if (done) change('') }}>Clear history</button> : <p className="quiet">Your answers will be listed here.</p>}
        {tape.map((l, i) => (
          <div key={i}>
            <span title={l.q}>{l.q} =</span>
            {l.raw !== undefined && mode !== 'contest'
              ? <button type="button" title="Use this number" onPointerDown={still} onClick={() => type(l.raw!.startsWith('-') ? `(${l.raw})` : l.raw!)}>{l.value}</button>
              : <b title={l.value}>{l.value}</b>}
          </div>
        ))}
      </div>}

      <div className="calc-main">
        {mode === 'contest' ? (
          <form className="calc-form" onSubmit={e => { e.preventDefault(); if (ready) note(ready) }}>
            <p>{tool.title}</p>
            <div className="calc-fields">
              {tool.fields.map((f, i) => (
                <label key={`${tool.id} ${i}`} className={f.list || f.mod ? 'wide' : ''}>
                  <span>{f.label}{f.mod && MODULI.map(m => <button key={m} type="button" className="link" onPointerDown={still} onClick={() => fill(i, m)}>{m}</button>)}</span>
                  <input value={typed[tool.id]?.[i] ?? ''} placeholder={f.hint} aria-label={f.label} spellCheck={false} autoComplete="off" onChange={e => fill(i, e.target.value)} />
                </label>
              ))}
            </div>
            {/* Without it, Enter does nothing in a form with several fields. */}
            <button hidden aria-hidden="true" />
          </form>
        ) : (
          <input ref={input} className="calc-line" value={q} placeholder="0" aria-label="Calculation" spellCheck={false} autoComplete="off" inputMode={touch ? 'none' : undefined}
            onChange={e => {
              const v = e.target.value, last = v.at(-1) ?? ''
              // Typing straight after an answer: a sign goes on with it, anything else starts over.
              if (done && v === q + last) return change(/[-+*/%^!×÷]/.test(last) ? `ans${last}` : last)
              change(v)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' || (e.key === '=' && !e.ctrlKey)) { e.preventDefault(); equals() }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                const n = Math.max(0, Math.min(tape.length, back + (e.key === 'ArrowUp' ? 1 : -1))), text = n ? tape[tape.length - n]!.q : ''
                caret.current = text.length
                change(text); setBack(n)
              }
            }} />
        )}
        <div className="calc-result" role="status">
          {live?.value && !(done && mode !== 'contest' && q) && <output>{live.value}</output>}
          <span className={error ? 'bad' : ''}>{error ?? live?.detail ?? ''}</span>
        </div>
        <div className="calc-actions">
          <button type="button" disabled={!ready} onPointerDown={still} onClick={copy}><Icon name="copy" size={15} />{copied ? 'Copied' : 'Copy'}</button>
          <button type="button" disabled={!ready} title="Adds a note, or an array when the answer is a list" onPointerDown={still} onClick={put}><Icon name="plus" size={15} />Put on board</button>
          {mode === 'scientific' && (
            <span className="calc-angle" role="group" aria-label="Angles in">
              {[false, true].map(d => <button key={String(d)} type="button" aria-pressed={deg === d} title={d ? 'Angles in degrees' : 'Angles in radians'} onPointerDown={still} onClick={() => { keep({ deg: d }); setError(null) }}>{d ? 'Deg' : 'Rad'}</button>)}
            </span>
          )}
        </div>
      </div>

      {mode === 'contest' ? (
        <div className="calc-tools">{GROUPS.map(([g, tools]) => (
          <section key={g}><h3>{g}</h3><div>{tools.map(t => <button key={t.id} type="button" aria-pressed={tool === t} title={t.title} onClick={() => { setTool(t); setCopied(false); setError(null) }}>{t.name}</button>)}</div></section>
        ))}</div>
      ) : <div className="calc-keys">{mode === 'scientific' && SCIENCE.map(key)}{KEYS.map(key)}</div>}
    </section>
  )
}
