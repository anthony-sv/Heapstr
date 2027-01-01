import { useEffect, useMemo, useRef, useState } from 'react'
import { CALC_HELP } from '../shared/calc.ts'
import { quick } from '../shared/calculator.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { look, setLook } from './look.ts'
import { hiddenTheme, setTheme, shownThemes, unlock } from './theme.ts'
import { openHelp } from './Help.tsx'
import { LAB, STATS } from './common.ts'
import type { Meta } from '../shared/types.ts'

/** Actions with the same group are listed together under its name, which counts when searching too. */
export type Action = { group: string; label: string; icon: IconName; hint?: string; /** more words to find it by */ also?: string; run: () => void }

const THEMES = (q: string): Action[] => [
  ...[hiddenTheme(q)].flatMap(t => (t ? [{ group: 'Theme', label: `${q.trim()}? ${t.say}`, icon: 'palette', run: () => unlock(t) } satisfies Action] : [])),
  { group: 'Theme', label: 'Light', icon: 'sun', run: () => setTheme('light') },
  { group: 'Theme', label: 'Dark', icon: 'moon', run: () => setTheme('dark') },
  { group: 'Theme', label: 'Same as the system', icon: 'screen', run: () => setTheme('system') },
  { group: 'Theme', icon: 'palette', label: look().islands ? 'Panels edge to edge' : 'Panels as islands', also: 'islands jetbrains layout rounded gap', run: () => setLook({ islands: !look().islands }) },
  { group: 'Theme', icon: 'palette', label: look().pills ? 'Tabs joined to the panel' : 'Rounded tabs', also: 'pills islands jetbrains layout', run: () => setLook({ pills: !look().pills }) },
  ...shownThemes().map((t): Action => ({ group: 'Theme', label: t.name, icon: 'palette', also: `${t.group} ${t.also ?? ''}`, run: () => setTheme(t.id) })),
  { group: 'Fun', label: look().power ? 'Turn Power Mode off' : 'Turn Power Mode on', icon: 'bolt', run: () => setLook({ power: !look().power }) },
  { group: 'Help', label: 'Appearance', icon: 'palette', run: () => openHelp('look') },
  { group: 'Help', label: 'Your snippets for Tab', icon: 'code', run: () => openHelp('snippets') },
  { group: 'Help', label: 'Keyboard shortcuts', icon: 'keyboard', hint: '?', run: () => openHelp('keys') },
  { group: 'Help', label: 'Settings', icon: 'sliders', hint: /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ Shift ;' : 'Ctrl Shift ;', run: () => openHelp('settings') },
  { group: 'Help', label: 'What step-through draws', icon: 'braces', run: () => openHelp('drawn') },
  { group: 'Help', label: 'Input format and constraints', icon: 'rows', run: () => openHelp('format') },
]
export const KIND_ICON: Record<Meta['kind'], IconName> = { problem: 'code', board: 'pen', lesson: 'lesson' }
/** Ways out of what is open now: home, and everything else you have. */
export const openActions = (all: Meta[], except: string): Action[] => [
  { group: 'Open', icon: 'home', label: 'CP Lab', run: () => { location.hash = LAB } },
  { group: 'Open', icon: 'chart', label: 'Stats', run: () => { location.hash = STATS } },
  { group: 'Open', icon: 'page', label: 'About Heapstr', run: () => { location.hash = '' } },
  ...all.filter(q => q.id !== except).map((q): Action => ({ group: 'Open', icon: KIND_ICON[q.kind], label: q.name || 'Untitled', run: () => { location.hash = q.id } })),
]
/** Words people search for that aren't in the names. */
const ALSO: Record<string, string> = { Theme: 'mode colours colors', Help: 'hotkeys keys keyboard preferences options config' }
/** Long lists show only a few until you search. */
const FEW = 5, MANY = 10

/** 0 when the name starts with what was typed, 1 when a word in it does, 2 when it is further inside. */
function rank(a: Action, words: string[]): number {
  if (!words.length) return 0
  const label = a.label.toLowerCase()
  return label.startsWith(words.join(' ')) ? 0 : words.every(w => ` ${label}`.includes(` ${w}`)) ? 1 : 2
}
export function search(actions: Action[], q: string): { name: string; items: Action[]; more: number }[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const groups = new Map<string, { a: Action; r: number }[]>()
  for (const a of actions) {
    const text = `${a.group} ${a.label} ${ALSO[a.group] ?? ''} ${a.also ?? ''}`.toLowerCase()
    if (words.every(w => text.includes(w))) groups.set(a.group, [...groups.get(a.group) ?? [], { a, r: rank(a, words) }])
  }
  const most = words.length ? MANY : FEW
  return [...groups].map(([name, all]) => {
    all.sort((x, y) => x.r - y.r)
    // A short group is shown whole: cutting one line off would only hide it.
    const n = all.length <= most + 3 ? all.length : most
    return { name, items: all.slice(0, n).map(x => x.a), more: all.length - n, best: all[0]!.r }
  }).sort((x, y) => x.best - y.best)
}

export function Palette({ actions, onClose }: { actions: Action[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { const d = dialog.current!; d.showModal(); return () => d.close() }, [])
  const result = useMemo(() => quick(q), [q])
  const groups = search([...actions, ...THEMES(q)], q)
  const found = groups.flatMap(g => g.items)
  const copy = () => { if (result) void navigator.clipboard.writeText(result.value).then(() => setCopied(true)) }
  const pick = (a?: Action) => { if (a) { onClose(); a.run() } }
  const step = (d: number) => {
    const n = Math.max(0, Math.min(found.length - 1, at + d))
    setAt(n)
    // The first one brings its heading back into view with it.
    if (!n) list.current!.scrollTop = 0
    else list.current!.querySelectorAll('[data-action]')[n]?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <dialog ref={dialog} className="palette" aria-label="Commands and calculator" onClose={onClose} onClick={e => e.target === dialog.current && onClose()}>
      <div className="palette-find">
        <Icon name="search" size={18} />
        <input autoFocus value={q} placeholder="Run a command, or calculate" aria-label="Command or calculation"
          onChange={e => { setQ(e.target.value); setAt(0); setCopied(false); list.current!.scrollTop = 0 }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
            if (e.key === 'Enter') { e.preventDefault(); if (result) copy(); else pick(found[at]) }
          }} />
      </div>
      {result && <button className="calc" onClick={copy}><strong>{result.value}</strong><span>{copied ? 'Copied' : `${result.detail}. Enter to copy`}</span></button>}
      <div ref={list} className="results">
        {!result && groups.map(g => (
          <section key={g.name}>
            <h3>{g.name}</h3>
            {g.items.map(a => {
              const i = found.indexOf(a)
              return <button key={`${i} ${a.label}`} data-action className={i === at ? 'on' : ''} onPointerMove={() => setAt(i)} onClick={() => pick(a)}><Icon name={a.icon} size={17} /><span>{a.label}</span>{a.hint && <kbd>{a.hint}</kbd>}</button>
            })}
            {g.more > 0 && <p className="quiet">{g.more} more. {q.trim() ? 'Keep typing' : 'Type'} to find them.</p>}
          </section>
        ))}
        {!result && !found.length && <p className="quiet">No command matches. You can also calculate:</p>}
        {!result && (!q || !found.length) && (
          <section className="calc-help">
            <h3>Calculate</h3>
            {CALC_HELP.map(([ex, what]) => <button key={ex} onClick={() => { setQ(ex); dialog.current!.querySelector('input')!.focus() }}><code>{ex}</code><span>{what}</span></button>)}
          </section>
        )}
      </div>
    </dialog>
  )
}
