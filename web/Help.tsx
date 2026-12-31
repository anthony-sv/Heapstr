import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Glide } from './Glide.tsx'
import { api } from './api.ts'
import { Editor } from './Editor.tsx'
import { Icon } from './icons.tsx'
import { FormatHelp } from './FormatHelp.tsx'
import { DrawnHelp } from './learn/Drawn.tsx'
import { ownTemplate, saveTemplate, useTemplates } from './templates.ts'
import { useEditorKeys } from './editorKeys.ts'
import { EditorHotkeys, findCommands, Snippets } from './KeySettings.tsx'
import type { CompileSettings, Lang, Toolchain } from '../shared/types.ts'
import { setEditorPrefs, SIZES, useEditorPrefs } from './editorSettings.ts'
import { Appearance } from './Appearance.tsx'

const OPEN = 'heapstr-help'
/** Opens the help from anywhere, such as the commands. */
export const openHelp = (tab: Tab = 'keys', code?: string, snippet?: Opened['snippet']) => window.dispatchEvent(new CustomEvent(OPEN, { detail: { tab, code, snippet } }))

type Tab = 'keys' | 'snippets' | 'look' | 'settings' | 'drawn' | 'format'
type Opened = { tab: Tab; /** the code being stepped through, for what its hints say */ code?: string; /** code to make a new snippet from */ snippet?: { lang: Lang; text: string } }
const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = MAC ? '⌘' : 'Ctrl', ALT = MAC ? '⌥' : 'Alt'

/** Each line is the keys, then what they do. A + joins keys pressed together; / separates other ways. */
const KEYS: [string, [string, string][]][] = [
  ['Everywhere', [
    ['Mod K', 'Commands, the quick calculator and the theme'],
    ['?', 'This help'],
    ['Mod Shift ;', 'Settings'],
  ]],
  ['Home', [
    ['Alt N', 'New: then P for a problem, B for a board, L for a lesson, F for a folder'],
    ['Right-click', 'New folder, or move something into one'],
    ['Drag a card or folder', 'Onto a folder to put it in, or onto a step of the path at the top to move it there'],
    ['Esc', 'Up one folder'],
    ['Rest on a row', 'In the list view: a preview of it, without opening it'],
    ['Alt O', 'Import a lesson file'],
    ['Alt L', 'Import your own code library'],
    ['Mod V', 'Paste a problem from anywhere on the page'],
  ]],
  ['Problem', [
    ['Mod Enter', 'Run the tests'],
    ['Mod Shift Enter', 'Stress test'],
    ['Alt T', 'Start or pause the timer'],
    ['Double-click a tab', 'Rename a solution'],
    ['← → / ↑ ↓', 'Resize, on a divider. Double-click it to reset'],
  ]],
  ['Writing code', [
    ['Mod + click', 'Go to where a function, variable or type is defined'],
    ['Alt + click', 'Another cursor'],
    ['Alt + drag', 'Select a box'],
    ['Tab', 'Turn a word such as fori into code, or indent. The words are in Settings'],
    ['F3 / Shift F3', 'Next or previous thing found'],
  ]],
  ['Board tools', [
    ['V', 'Select'],
    ['P', 'Pen. Again for the highlighter'],
    ['A', 'Arrow'],
    ['S', 'Figure'],
    ['T', 'Text'],
    ['E', 'Eraser. Again to switch between part and whole'],
    ['H', 'Pan'],
    ['Esc', 'Back to Select, and close menus'],
  ]],
  ['On the board', [
    ['Mod Z', 'Undo'],
    ['Mod Shift Z / Mod Y', 'Redo'],
    ['Mod A', 'Pick everything'],
    ['Mod D', 'Duplicate what is picked'],
    ['Delete', 'Delete what is picked'],
    ['Mod V', 'Paste a picture, a GIF or its address'],
    ['Enter', 'Type on the selected figure or arrow'],
    ['C', 'Add a code block'],
    ['=', 'Calculator'],
    ['F', 'Zoom to fit'],
    ['I', 'Pick a colour from the screen, with the pen (Chrome and Edge)'],
    ['[ / ]', 'Smaller or bigger eraser'],
  ]],
  ['Mouse on the board', [
    ['Drag', 'Pick everything in a box, from an empty spot'],
    ['Shift + click', 'Add to what is picked, or take out of it'],
    ['Drag the frame', 'Move what is picked, from its edge or the move button under it'],
    ['Drag a corner', 'Resize. Figures stretch; Shift keeps their proportions'],
    ['Drag the turn button', 'Turn. Shift turns in steps of 15°; double-click straightens it'],
    ['Space + drag / Middle\u00a0drag', 'Pan'],
    ['Mod + wheel', 'Zoom'],
    ['Shift + wheel', 'Scroll sideways'],
    ['Shift + drag', 'True circle or square, while drawing a figure'],
    ['Shift + drag', 'Add or remove an edge, between two nodes'],
    ['Double-click', 'Type on a figure or arrow'],
    ['Right-click', 'Add things, or change what you clicked'],
  ]],
  ['Figure, corner by corner', [
    ['Enter / Double-click', 'Finish'],
    ['Backspace', 'Remove the last corner'],
    ['Esc', 'Cancel'],
  ]],
  ['Calculator', [
    ['Enter / =', 'Answer'],
    ['↑ ↓', 'Earlier sums'],
    ['Esc', 'Close'],
  ]],
  ['Lists: commands, library and STL sheet', [
    ['↑ ↓', 'Move'],
    ['Enter', 'Pick'],
    ['Esc', 'Close'],
  ]],
  ['Presenting a lesson', [
    ['→ / Space / Page\u00a0Down', 'Next'],
    ['← / Page\u00a0Up', 'Back'],
    ['D', 'Draw, on a page that runs code'],
    ['Esc', 'Stop presenting'],
  ]],
]

const Keys = ({ k }: { k: string }) => (
  <span className="help-keys">
    {k.split(' / ').map((way, i) => (
      <span key={i}>
        {i > 0 && <span className="help-or">or</span>}
        {way.split(/ (?:\+ )?/).map((key, j, all) => <span key={j}><kbd>{key === 'Mod' ? MOD : key === 'Alt' ? ALT : key}</kbd>{j < all.length - 1 && way.includes(' + ') && <span className="help-or">+</span>}</span>)}
      </span>
    ))}
  </span>
)

const LANGS: [Lang, string][] = [['cpp', 'C++'], ['python', 'Python'], ['csharp', 'C#'], ['java', 'Java']]
/** Tells the app the compilers' names changed: C++ shows the standard it is compiled with. */
export const TOOLS_CHANGED = 'heapstr-tools'

/** How C++ is compiled. */
function Compiler() {
  const [c, setC] = useState<CompileSettings | null>(null)
  const [extra, setExtra] = useState('')
  const [said, setSaid] = useState('')
  const [canCheck, setCanCheck] = useState<boolean | null>(null)
  useEffect(() => {
    api<CompileSettings>('GET', 'compile').then(x => { setC(x); setExtra(x.extra) }, () => setSaid("Couldn't read the compiler settings."))
    api<{ available: boolean }>('GET', 'debug').then(d => setCanCheck(d.available), () => setCanCheck(false))
  }, [])
  const change = async (p: Partial<CompileSettings>) => {
    try { const x = await api<CompileSettings>('PUT', 'compile', p); setC(x); setExtra(x.extra); setSaid(''); window.dispatchEvent(new Event(TOOLS_CHANGED)) } catch (e) { setSaid((e as Error).message) }
  }
  if (!c) return <p className="quiet">{said || 'Loading…'}</p>
  return (
    <div className="help-compile">
      <div className="help-row"><span>Standard</span>
        <div className="help-choice" role="radiogroup" aria-label="C++ standard">{(['17', '20', '23'] as const).map(v => <button key={v} role="radio" aria-checked={c.std === v} className={c.std === v ? 'on' : ''} onClick={() => void change({ std: v })}>C++{v}</button>)}</div>
      </div>
      <label className="help-check"><input type="checkbox" checked={c.local} onChange={e => void change({ local: e.target.checked })} /><span><b>Define <code>LOCAL</code></b><small>For <code>#ifdef LOCAL</code> debug output. Turn it off if your template opens files under LOCAL.</small></span></label>
      <label className="help-check"><input type="checkbox" checked={c.warnings} onChange={e => void change({ warnings: e.target.checked })} /><span><b>Warnings</b><small><code>-Wall -Wextra -Wshadow</code>. They show under Warnings when you run the tests.</small></span></label>
      <label className="help-check"><input type="checkbox" checked={c.checks && canCheck !== false} disabled={canCheck === false} onChange={e => void change({ checks: e.target.checked })} /><span><b>Check every test for overflow and bad memory</b>
        <small>{canCheck === false ? 'Needs GCC in WSL on Windows, or GCC on Linux or a Mac.'
          : <>After the tests, each one runs again with <code>-fsanitize=address,undefined -D_GLIBCXX_DEBUG</code>. Times and verdicts come from the normal run.</>}</small></span></label>
      <form className="help-row" onSubmit={e => { e.preventDefault(); void change({ extra }) }}>
        <span>More flags</span>
        <input value={extra} spellCheck={false} placeholder="-fsanitize=undefined -D_GLIBCXX_DEBUG" aria-label="More flags for GCC" onChange={e => setExtra(e.target.value)} onBlur={() => { if (extra !== c.extra) void change({ extra }) }} />
      </form>
      <p className="quiet">{said || 'Always -O2, as on Codeforces. More flags go to GCC only, after the others.'}</p>
    </div>
  )
}

/** Font size, tab width and Vim keys. */
function EditorSettings() {
  const p = useEditorPrefs()
  return (
    <div className="help-compile">
      <div className="help-row"><span>Font size</span>
        <select value={p.size} aria-label="Font size" onChange={e => setEditorPrefs({ size: Number(e.target.value) })}>{SIZES.map(s => <option key={s} value={s}>{s} px</option>)}</select>
      </div>
      <div className="help-row"><span>Indent</span>
        <div className="help-choice" role="radiogroup" aria-label="Indent width">{([2, 4, 8] as const).map(t => <button key={t} role="radio" aria-checked={p.tab === t} className={p.tab === t ? 'on' : ''} onClick={() => setEditorPrefs({ tab: t })}>{t} spaces</button>)}</div>
      </div>
      <div className="help-row"><span>Braces</span>
        <div className="help-choice" role="radiogroup" aria-label="Where the formatter puts an opening brace">{([['same', 'Same line'], ['next', 'Next line']] as const).map(([b, name]) => <button key={b} role="radio" aria-checked={p.braces === b} className={p.braces === b ? 'on' : ''} onClick={() => setEditorPrefs({ braces: b })}>{name}</button>)}</div>
        <small className="quiet">When you format C++, C# or Java</small>
      </div>
      <label className="help-check"><input type="checkbox" checked={p.vim} onChange={e => setEditorPrefs({ vim: e.target.checked })} /><span><b>Vim keys</b><small>Normal, insert and visual modes, and <code>:w</code>-style commands. Esc stays in the editor while you type.</small></span></label>
      <label className="help-check"><input type="checkbox" checked={p.suggest} onChange={e => setEditorPrefs({ suggest: e.target.checked })} /><span><b>Suggest as I type</b><small>Your variables and snippets, and in C++ the standard library and what comes after a dot. Enter or Tab takes one, Esc hides them, and Ctrl+Space asks for them at any time.</small></span></label>
      <h4>C++</h4>
      <label className="help-check"><input type="checkbox" checked={p.docs} onChange={e => setEditorPrefs({ docs: e.target.checked })} /><span><b>Explain what I point at</b><small>What a function of the standard library does and costs, and with clangd also types, sizes and alignment.</small></span></label>
      <label className="help-check"><input type="checkbox" checked={p.errors} onChange={e => setEditorPrefs({ errors: e.target.checked })} /><span><b>Underline what won't compile</b><small>When you stop typing. Needs clangd, which comes with LLVM and with Visual Studio's Clang tools.</small></span></label>
      <label className="help-check"><input type="checkbox" checked={p.copies} onChange={e => setEditorPrefs({ copies: e.target.checked })} /><span><b>Point out copies I may not want</b><small>A forgotten <code>&amp;</code>: a change that only reaches a copy, or a whole container copied for nothing. Add <code>// heapstr: copy</code> to a line to keep one.</small></span></label>
    </div>
  )
}

/** The code new solutions start with, one language at a time. */
function StartingCode() {
  const all = useTemplates()
  const [lang, setLang] = useState<Lang>('cpp')
  const [draft, setDraft] = useState<string | null>(null)
  const [rev, setRev] = useState(0)
  const [said, setSaid] = useState('')
  const mine = ownTemplate(lang) !== undefined, text = draft ?? all[lang]
  const pick = (l: Lang) => { setLang(l); setDraft(null); setSaid(''); setRev(r => r + 1) }
  const save = async (code: string | null) => {
    try { await saveTemplate(lang, code); setDraft(null); setRev(r => r + 1); setSaid(code === null ? "Back to Heapstr's." : 'Saved. New solutions start with it.') } catch (e) { setSaid((e as Error).message) }
  }
  return (
    <div className="help-start">
      <div className="help-start-bar">
        <div className="help-choice" role="radiogroup" aria-label="Language">
          {LANGS.map(([l, name]) => <button key={l} role="radio" aria-checked={lang === l} className={lang === l ? 'on' : ''} onClick={() => pick(l)}>{name}{ownTemplate(l) !== undefined && <i className="help-dot" title="Your own" />}</button>)}
        </div>
        <span className="grow" />
        {mine && draft === null && <button onClick={() => void save(null)}>Use Heapstr's</button>}
        {draft !== null && <button onClick={() => { setDraft(null); setRev(r => r + 1) }}>Cancel</button>}
        <button className="primary" disabled={draft === null || draft === all[lang]} onClick={() => void save(draft)}>Save</button>
      </div>
      <div className="help-start-code"><Editor key={`${lang}:${rev}`} lang={lang} initial={text} onChange={setDraft} onRun={() => {}} /></div>
      <p className="quiet">{said || (mine ? 'Your starting code. ' : "Heapstr's starting code. ") + 'Every solution and brute force you have not written yet starts with this; code you wrote keeps what it has. C++ is compiled with LOCAL defined, so #ifdef LOCAL debug output works.'}</p>
    </div>
  )
}

function Panel({ first, code, snippet, onClose }: { first: Tab; code?: string; snippet?: Opened['snippet']; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState(first)
  const [q, setQ] = useState('')
  const hot = useEditorKeys()
  const [tools, setTools] = useState<Toolchain[] | null | 'failed'>(null)
  useEffect(() => { if (tab === 'settings' && !tools) api<Toolchain[]>('GET', 'toolchains').then(setTools, () => setTools('failed')) }, [tab])
  useEffect(() => { const d = dialog.current!; d.showModal(); d.querySelector<HTMLInputElement>('.help-find')?.focus(); return () => d.close() }, [])
  // Open already on another tab: go to the settings from there.
  useEffect(() => { const go = (e: KeyboardEvent) => { if (isSettings(e)) setTab('settings') }; window.addEventListener('keydown', go, true); return () => window.removeEventListener('keydown', go, true) }, [])
  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q])
  const shown = useMemo(() => {
    return KEYS.map(([group, rows]) => [group, rows.filter(([k, what]) => words.every(w => `${group} ${k.replace(/Mod/g, MOD).replace(/Alt/g, ALT)} ${what}`.toLowerCase().includes(w)))] as const).filter(([, rows]) => rows.length)
  }, [words])
  return (
    <dialog ref={dialog} className="help" aria-label="Help and settings" onClose={onClose} onClick={e => e.target === dialog.current && onClose()}>
      <header className="help-head">
        <div className="help-tabs" role="tablist">
          <Glide on="button.on" line />
          <button role="tab" aria-selected={tab === 'keys'} className={tab === 'keys' ? 'on' : ''} onClick={() => setTab('keys')}><Icon name="keyboard" size={16} />Shortcuts</button>
          <button role="tab" aria-selected={tab === 'snippets'} className={tab === 'snippets' ? 'on' : ''} onClick={() => setTab('snippets')}><Icon name="code" size={16} />Snippets</button>
          <button role="tab" aria-selected={tab === 'drawn'} className={tab === 'drawn' ? 'on' : ''} onClick={() => setTab('drawn')}><Icon name="braces" size={16} />Step-through</button>
          <button role="tab" aria-selected={tab === 'format'} className={tab === 'format' ? 'on' : ''} onClick={() => setTab('format')}><Icon name="rows" size={16} />Input format</button>
          <button role="tab" aria-selected={tab === 'look'} className={tab === 'look' ? 'on' : ''} onClick={() => setTab('look')}><Icon name="palette" size={16} />Appearance</button>
          <button role="tab" aria-selected={tab === 'settings'} className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}><Icon name="sliders" size={16} />Settings</button>
        </div>
        <button className="help-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
      </header>
      {tab === 'look' ? <Appearance /> : tab === 'snippets' ? <div className="help-body"><Snippets start={snippet} /></div> : tab === 'drawn' ? <div className="help-body"><DrawnHelp code={code} /></div> : tab === 'format' ? <div className="help-body"><FormatHelp /></div> : tab === 'keys' ? (
        <div className="help-body">
          <input className="help-find" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a shortcut, such as undo or zoom" aria-label="Find a shortcut" spellCheck={false} />
          <EditorHotkeys words={words} />
          <div className="help-groups">
            {shown.map(([group, rows]) => (
              <section key={group}>
                <h3>{group}</h3>
                <dl>{rows.map(([k, what]) => <div key={k + what}><dt><Keys k={k} /></dt><dd>{what}</dd></div>)}</dl>
              </section>
            ))}
            {!shown.length && !findCommands(hot, words).length && <p className="quiet">No shortcut for that.</p>}
          </div>
        </div>
      ) : (
        <div className="help-body">
          <div className="help-setting top">
            <span>Languages</span>
            <div className="help-langs">
              {tools === null ? <p className="quiet">Looking for compilers…</p>
                : tools === 'failed' ? <p className="quiet">Couldn't ask Heapstr which compilers it found.</p>
                : <>
                  <ul>{LANGS.map(([l, name]) => {
                    const found = tools.filter(t => t.lang === l)
                    return <li key={l}><strong>{name}</strong>{found.length ? <span>{found.map(t => t.label.replace(/^[^·]*·\s*/, '')).join(', ')}</span> : <span className="quiet">Not found</span>}</li>
                  })}</ul>
                  <p className="quiet">Heapstr looks for these when it starts. After installing one, restart Heapstr.</p>
                </>}
            </div>
          </div>
          <div className="help-setting top">
            <span>C++ compiler</span>
            <Compiler />
          </div>
          <div className="help-setting top">
            <span>Editor</span>
            <EditorSettings />
          </div>
          <div className="help-setting top">
            <span>Starting code</span>
            <StartingCode />
          </div>
        </div>
      )}
    </dialog>
  )
}

const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], .cm-editor')

/** Ctrl+Shift+; by where the key is, or by what it types: on a Spanish keyboard the ; is somewhere else. */
const isSettings = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.code === 'Semicolon' || e.key === ';')

/** A small round button in the corner, and the panel it opens. */
export function Help() {
  const [open, setOpen] = useState<Opened | null>(null)
  useEffect(() => {
    const show = (e: Event) => setOpen((e as CustomEvent<Opened>).detail ?? { tab: 'keys' })
    const key = (e: KeyboardEvent) => { if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target) && !document.querySelector('dialog[open]')) { e.preventDefault(); setOpen({ tab: 'keys' }) } }
    // Before the code editor sees it, where Ctrl+; does something else.
    const settings = (e: KeyboardEvent) => { if (!isSettings(e)) return; e.preventDefault(); e.stopPropagation(); setOpen(o => o ?? { tab: 'settings' }) }
    window.addEventListener('keydown', settings, true)
    window.addEventListener(OPEN, show)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener(OPEN, show); window.removeEventListener('keydown', key); window.removeEventListener('keydown', settings, true) }
  }, [])
  return (
    <>
      <button type="button" className="help-button" aria-label="Help and settings" title="Help and settings (?)" onClick={() => setOpen({ tab: 'keys' })}><Icon name="help" size={19} /></button>
      {open && <Panel first={open.tab} code={open.code} snippet={open.snippet} onClose={() => setOpen(null)} />}
    </>
  )
}
