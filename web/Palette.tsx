import { useEffect, useRef, useState } from 'react'
import { calc, CALC_HELP } from '../shared/calc.ts'
import { setTheme } from './theme.ts'

export type Action = { label: string; hint?: string; run: () => void }

const THEMES: Action[] = [
  { label: 'Use light mode', run: () => setTheme('light') },
  { label: 'Use dark mode', run: () => setTheme('dark') },
  { label: 'Match the system theme', run: () => setTheme('system') },
]

export function Palette({ actions, onClose }: { actions: Action[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { const d = dialog.current!; d.showModal(); return () => d.close() }, [])
  const result = calc(q)
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const found = [...actions, ...THEMES].filter(a => words.every(w => a.label.toLowerCase().includes(w))).slice(0, 12)
  const copy = () => { if (result) void navigator.clipboard.writeText(result.value).then(() => setCopied(true)) }
  const pick = (a?: Action) => { if (a) { onClose(); a.run() } }
  return (
    <dialog ref={dialog} className="palette" aria-label="Commands and calculator" onClose={onClose} onClick={e => e.target === dialog.current && onClose()}>
      <input autoFocus value={q} placeholder="Run a command, or calculate: inv 3 998244353" aria-label="Command or calculation"
        onChange={e => { setQ(e.target.value); setAt(0); setCopied(false) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, found.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) }
          if (e.key === 'Enter') { e.preventDefault(); if (result) copy(); else pick(found[at]) }
        }} />
      {result && <button className="calc" onClick={copy}><strong>{result.value}</strong><span>{copied ? 'Copied' : `${result.detail}. Enter to copy`}</span></button>}
      <div className="results">
        {!result && found.map((a, i) => <button key={a.label} className={i === at ? 'on' : ''} onPointerMove={() => setAt(i)} onClick={() => pick(a)}><span>{a.label}</span>{a.hint && <kbd>{a.hint}</kbd>}</button>)}
        {!result && !found.length && <p className="quiet">Nothing matches. You can also calculate:</p>}
        {!result && (!q || !found.length) && <div className="calc-help">{CALC_HELP.map(([ex, what]) => <button key={ex} onClick={() => setQ(ex)}><code>{ex}</code><span>{what}</span></button>)}</div>}
      </div>
    </dialog>
  )
}
