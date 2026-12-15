import { useEffect, useRef, useState } from 'react'
import { lessonFromFile } from '../shared/lesson.ts'
import type { Preview } from '../shared/preview.ts'
import type { Item, Meta, Problem, Toolchain } from '../shared/types.ts'
import { api } from './api.ts'
import { ago, isLink, message, readPaste } from './common.ts'
import type { Notify } from './common.ts'
import { Dock, Orb } from './Dock.tsx'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { Library } from './Library.tsx'
import { openHelp } from './Help.tsx'
import { KIND_ICON, openActions, Palette } from './Palette.tsx'
import type { Action } from './Palette.tsx'
import { ThemeButton } from './ThemeButton.tsx'
import { Thumb } from './Thumb.tsx'

type Ready = { file: string; name: string; about: string; preview: Preview }
type Tab = 'all' | Meta['kind']
const TABS: [Tab, string][] = [['all', 'All'], ['problem', 'Problems'], ['board', 'Boards'], ['lesson', 'Lessons']]
const MAX_FILE = 20 * 2 ** 20

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = MAC ? '⌘' : 'Ctrl', ALT = MAC ? '⌥' : 'Alt'
const KINDS: [Meta['kind'], string, IconName, string][] = [['problem', 'Problem', 'code', 'P'], ['board', 'Board', 'pen', 'B'], ['lesson', 'Lesson', 'lesson', 'L']]

/** What New makes: a letter picks one, or the arrows and Enter. */
function NewMenu({ pick, close }: { pick: (k: Meta['kind']) => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current!.querySelector('button')!.focus() }, [])
  return (
    <div ref={box} className="new-menu" role="menu" aria-label="New"
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
      onKeyDown={e => {
        const hit = KINDS.find(k => k[3] === e.key.toUpperCase())
        if (hit && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); return pick(hit[0]) }
        if (e.key === 'Escape') { e.preventDefault(); return close() }
        const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll('button')]
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
      }}>
      {KINDS.map(([k, label, icon, key]) => <button key={k} role="menuitem" onClick={() => pick(k)}><Icon name={icon} size={18} /><span>{label}</span><kbd>{key}</kbd></button>)}
    </div>
  )
}

export function Home({ items, tools, notify, remove }: { items: Item[] | null; tools: Toolchain[] | null; notify: Notify; remove: (id: string, name: string) => void }) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [busy, setBusy] = useState(false)
  /** open, and whether on the form for adding your folder */
  const [library, setLibrary] = useState<false | 'browse' | 'folder'>(false)
  const [palette, setPalette] = useState(false)
  /** the little menu for New: problem, board or lesson */
  const [choosing, setChoosing] = useState(false)
  const [over, setOver] = useState(false)
  const [ready, setReady] = useState<Ready[]>([])
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { api<Ready[]>('GET', 'lessons').then(setReady, () => {}) }, [])

  const open = async (body: object) => {
    setBusy(true)
    try { location.hash = (await api<Meta>('POST', 'problems', body)).id } catch (e) { notify(message(e)); setBusy(false) }
  }
  const openReady = async (f: string) => { try { location.hash = (await api<Meta>('POST', `lessons/${f}`)).id } catch (e) { notify(message(e)) } }
  const start = (kind: Meta['kind']) => {
    const base = `${{ problem: 'Problem', board: 'Board', lesson: 'Lesson' }[kind]} ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
    let name = base
    for (let i = 2; items?.some(p => p.name === name); i++) name = `${base} (${i})`
    void open({ kind, name })
  }
  const importFile = async (f: File | undefined) => {
    if (!f) return
    let data: unknown = null
    if (f.size <= MAX_FILE) try { data = JSON.parse(await f.text()) } catch { /* reported below */ }
    const l = lessonFromFile(data)
    if (!l) return notify("That isn't a Heapstr lesson file.")
    await open({ kind: 'lesson', name: l.name, lesson: l.lesson, trusted: false })
  }
  const paste = async (html: string, text: string) => {
    if (isLink(text)) return notify("That's only the link. Open it, copy the statement itself, and paste that here.")
    const s = readPaste(html, text)
    if (typeof s === 'string') return notify(s)
    const same = items?.find(p => p.kind === 'problem' && s.name && p.name.trim().toLowerCase() === s.name.toLowerCase())
    if (same) {
      // Already here, perhaps from Competitive Companion: add the statement to it instead of making a copy.
      try {
        const old = await api<Problem>('GET', `problems/${same.id}`)
        if (!old.statement) await api('PUT', `problems/${same.id}/statement`, { text: s.body })
        if (!old.constraints.trim() && s.constraints) await api('PATCH', `problems/${same.id}`, { constraints: s.constraints })
        notify(old.statement ? 'You already had this problem.' : 'You already had this problem, so the statement was added to it.')
        location.hash = same.id
      } catch (e) { notify(message(e)) }
      return
    }
    const heading = /^#+ (.+)$/m.exec(s.body)?.[1]
    await open({
      name: s.name ?? (heading && !/^(input|output|problem statement|constraints|examples?)$/i.test(heading) ? heading : 'Untitled'),
      statement: s.body, constraints: s.constraints, tests: s.tests,
      ...(s.timeLimit ? { timeLimit: s.timeLimit } : {}), ...(s.memoryLimit ? { memoryLimit: s.memoryLimit } : {}),
    })
  }
  // Ctrl+V works anywhere on this page, without having to click the field first.
  const onPaste = useRef(paste)
  onPaste.current = paste
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if ((e.target as HTMLElement).closest?.('dialog')) return
      // A single line pasted into the field is a name or a search.
      if ((e.target as HTMLElement).closest?.('input') && !text.trim().includes('\n') && !isLink(text)) return
      e.preventDefault()
      void onPaste.current(e.clipboardData?.getData('text/html') ?? '', text)
    }
    document.addEventListener('paste', on)
    return () => document.removeEventListener('paste', on)
  }, [])

  // Ctrl+N belongs to the browser in a normal tab (a new window), so Alt+N is the one that always works.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey, k = e.code
      if (mod && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setChoosing(false); return setPalette(true) }
      if (document.querySelector('dialog[open]')) return
      if ((e.altKey || mod) && !e.shiftKey && k === 'KeyN') { e.preventDefault(); setChoosing(true) }
      else if ((e.altKey || mod) && !e.shiftKey && k === 'KeyO') { e.preventDefault(); file.current!.click() }
      else if (e.altKey && !mod && k === 'KeyL') { e.preventDefault(); setLibrary('folder') }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  const actions: Action[] = [
    { group: 'New', icon: 'code', label: 'New problem', hint: `${ALT} N, P`, run: () => start('problem') },
    { group: 'New', icon: 'pen', label: 'New board', hint: `${ALT} N, B`, run: () => start('board') },
    { group: 'New', icon: 'lesson', label: 'New lesson', hint: `${ALT} N, L`, run: () => start('lesson') },
    { group: 'Import', icon: 'open', label: 'Import a lesson file', hint: `${ALT} O`, run: () => file.current!.click() },
    { group: 'Import', icon: 'library', label: 'Import your code library', hint: `${ALT} L`, run: () => setLibrary('folder') },
    { group: 'Import', icon: 'library', label: 'Browse the library', run: () => setLibrary('browse') },
    ...openActions(items ?? [], '').filter(a => a.icon !== 'home'),
  ]

  const name = q.trim()
  const words = name.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (...s: string[]) => words.every(w => s.join(' ').toLowerCase().includes(w))
  const found = (items ?? []).filter(p => hit(p.name, p.group))
  const shown = found.filter(p => tab === 'all' || p.kind === tab)
  const included = ready.filter(r => (tab === 'all' || tab === 'lesson') && hit(r.name, r.about) && !items?.some(p => p.kind === 'lesson' && p.name === r.name))
  const below = included.length > 0
  const nothing = name ? `Nothing here matches “${name}”.`
    : tab === 'board' ? `No boards yet. Press New below, or ${ALT}+N then B, to draw something.`
    : tab === 'lesson' ? `No lessons of your own yet. Press New below, or ${ALT}+N then L${below ? ', or open one that comes with Heapstr' : ''}.`
    : tab === 'problem' ? `No problems yet. Paste one anywhere on this page, or press ${ALT}+N then P to start with an empty one.`
    : 'Paste a problem and you get its statement, its tests, your code and a whiteboard in one window. Boards and lessons start from a blank page.'
  return (
    <main className={`home${over ? ' over' : ''}`}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setOver(false) }}
      onDrop={e => { e.preventDefault(); setOver(false); void importFile(e.dataTransfer.files[0]) }}>
      <div className="home-head"><div className="inner">
      <header className="home-top"><img src="/logo.svg" alt="" width={30} height={30} /><h1>Heapstr</h1><span className="grow" /><button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands<kbd>{MOD} K</kbd></button><ThemeButton /></header>
      <form className="home-start" role="search" onSubmit={e => { e.preventDefault(); if (name && shown[0]) location.hash = shown[0].id }}>
        <div className="finder">
          <Icon name="search" size={20} />
          <input autoFocus type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search your problems, boards and lessons" aria-label="Search your problems, boards and lessons" />
          {name && shown[0] && <kbd>Enter to open</kbd>}
        </div>
      </form>
      {/* Not under the search box's wing: pasting works wherever you are on the page. */}
      <p className="how" role="status">
        <Icon name="clipboard" size={17} />
        {busy ? 'Opening the problem…' : <span>To add a problem, copy it on Codeforces, AtCoder or CSES, from its title to the last sample, and press <kbd>{MOD} V</kbd> anywhere on this page. The <a href="https://github.com/jmerle/competitive-companion" target="_blank" rel="noreferrer">Competitive Companion</a> extension can send them too.</span>}
      </p>
      </div></div>

      <div className="inner home-body">
      {/* Which compilers there are lives in Settings; it only needs a word here when there are none. */}
      {tools && !tools.length && (
        <p className="no-tools" role="alert"><Icon name="code" size={17} /><span>No compilers found, so code can't run yet. Install GCC, Python, .NET or a JDK, then restart Heapstr.</span><button className="link" onClick={() => openHelp('settings')}>Languages</button></p>
      )}
      <div className="home-bar">
        <div className="tabs-text" role="group" aria-label="Show">
          {TABS.map(([t, label]) => {
            const n = t === 'all' ? found.length : found.filter(p => p.kind === t).length
            return <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}{n > 0 && <span>{n}</span>}</button>
          })}
        </div>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = '' }} />
      </div>

      {items && !shown.length && <p className="nothing">{nothing}</p>}
      {shown.length > 0 && (
        <ul className="cards">{shown.map(p => (
          <li key={p.id}>
            <a href={`#${p.id}`}>
              <Thumb p={p.preview} />
              <strong><Icon name={KIND_ICON[p.kind]} size={15} /><span>{p.name || 'Untitled'}</span></strong>
              <small>{ago(p.updated)}{p.kind === 'problem' && p.group && ` · ${p.group}`}</small>
            </a>
            <button className="bin" aria-label={`Delete ${p.name || 'Untitled'}`} title="Delete" onClick={() => remove(p.id, p.name || 'Untitled')}><Icon name="trash" size={16} /></button>
          </li>
        ))}</ul>
      )}
      {below && (
        <section>
          <h2>Comes with Heapstr</h2>
          <ul className="cards">{included.map(r => (
            <li key={r.file}><button className="card" onClick={() => void openReady(r.file)}><Thumb p={r.preview} /><strong><Icon name="lesson" size={15} /><span>{r.name}</span></strong><small>{r.about}</small></button></li>
          ))}</ul>
        </section>
      )}

      </div>
      <div className="home-dock">
        {choosing && <NewMenu pick={k => { setChoosing(false); start(k) }} close={() => setChoosing(false)} />}
        <Dock label="Start something">
          <Orb icon="plus" label="New" hint={`${ALT} N`} text tint disabled={busy} expanded={choosing} onClick={() => setChoosing(!choosing)} />
          <Orb icon="open" label="Import lesson" hint={`${ALT} O`} text tint onClick={() => file.current!.click()} />
          <Orb icon="library" label="Import library" hint={`${ALT} L`} text tint onClick={() => setLibrary('folder')} />
        </Dock>
      </div>
      {library && <Library lang="cpp" addFolder={library === 'folder'} onClose={() => setLibrary(false)} />}
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
    </main>
  )
}
