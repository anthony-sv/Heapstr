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
import { setTheme, useDark } from './theme.ts'
import { Thumb } from './Thumb.tsx'

type Ready = { file: string; name: string; about: string; preview: Preview }
type Tab = 'all' | Meta['kind']
const TABS: [Tab, string][] = [['all', 'All'], ['problem', 'Problems'], ['board', 'Boards'], ['lesson', 'Lessons']]
const ICON: Record<Meta['kind'], IconName> = { problem: 'code', board: 'pen', lesson: 'lesson' }
const MAX_FILE = 20 * 2 ** 20

export function Home({ items, tools, notify, remove }: { items: Item[] | null; tools: Toolchain[] | null; notify: Notify; remove: (id: string, name: string) => void }) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [busy, setBusy] = useState(false)
  const dark = useDark()
  const [library, setLibrary] = useState(false)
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

  const name = q.trim()
  const words = name.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (...s: string[]) => words.every(w => s.join(' ').toLowerCase().includes(w))
  const found = (items ?? []).filter(p => hit(p.name, p.group))
  const shown = found.filter(p => tab === 'all' || p.kind === tab)
  const included = ready.filter(r => (tab === 'all' || tab === 'lesson') && hit(r.name, r.about) && !items?.some(p => p.kind === 'lesson' && p.name === r.name))
  const below = included.length > 0
  const nothing = name ? `Nothing here matches “${name}”.`
    : tab === 'board' ? 'No boards yet. Press New board below to draw something.'
    : tab === 'lesson' ? `No lessons of your own yet. Press New lesson${below ? ', or open one that comes with Heapstr' : ''}.`
    : tab === 'problem' ? 'No problems yet. Paste one above, or press New problem below to start with an empty one.'
    : 'Paste a problem and you get its statement, its tests, your code and a whiteboard in one window. Boards and lessons start from a blank page.'
  return (
    <main className={`home${over ? ' over' : ''}`}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setOver(false) }}
      onDrop={e => { e.preventDefault(); setOver(false); void importFile(e.dataTransfer.files[0]) }}>
      <div className="home-head"><div className="inner">
      <header className="home-top"><img src="/logo.svg" alt="" width={30} height={30} /><h1>Heapstr</h1></header>
      <form className="home-start" onSubmit={e => { e.preventDefault(); if (name && shown[0]) location.hash = shown[0].id; else if (name) void open({ name }) }}>
        <div className="finder">
          <Icon name="search" size={20} />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Paste a problem, or search" aria-label="Paste a problem, or search your work" aria-describedby="how" />
          {!q && <kbd>Ctrl V</kbd>}
        </div>
        {name && <button type="button" className="primary create" disabled={busy} title={`Create an empty problem called “${name}”`} onClick={() => void open({ name })}><Icon name="plus" size={17} />Create problem</button>}
      </form>
      <p id="how" className="how">
        {busy ? 'Opening…' : name ? shown[0] ? `Press Enter to open “${shown[0].name || 'Untitled'}”, or create a new problem with this name.` : `Press Enter to create an empty problem called “${name}”.`
          : 'On Codeforces, AtCoder or CSES, copy everything from the title to the last sample, then press Ctrl+V here.'}
      </p>
      </div></div>

      <div className="inner home-body">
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
              <strong><Icon name={ICON[p.kind]} size={15} /><span>{p.name || 'Untitled'}</span></strong>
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

      <footer>
        <p>{tools ? tools.length ? `Runs ${tools.map(t => t.label).join(', ')}` : 'No compilers found. Install GCC, Python, .NET or a JDK, then restart Heapstr.' : 'Looking for compilers…'}</p>
        <p>The <a href="https://github.com/jmerle/competitive-companion" target="_blank" rel="noreferrer">Competitive Companion</a> extension can send problems here too.</p>
      </footer>
      </div>
      <div className="home-dock">
        <Dock label="Start something">
          <Orb icon="code" label="New problem" text tint disabled={busy} onClick={() => start('problem')} />
          <Orb icon="pen" label="New board" text tint disabled={busy} onClick={() => start('board')} />
          <Orb icon="lesson" label="New lesson" text tint disabled={busy} onClick={() => start('lesson')} />
          <Orb icon="open" label="Open file" text tint onClick={() => file.current!.click()} />
          <Orb icon="library" label="Library" text tint onClick={() => setLibrary(true)} />
          <i />
          <Orb icon={dark ? 'sun' : 'moon'} label={dark ? 'Light' : 'Dark'} text onClick={() => setTheme(dark ? 'light' : 'dark')} />
        </Dock>
      </div>
      {library && <Library lang="cpp" onClose={() => setLibrary(false)} />}
    </main>
  )
}
