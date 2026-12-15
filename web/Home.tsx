import { useEffect, useRef, useState } from 'react'
import { lessonFromFile } from '../shared/lesson.ts'
import type { Preview } from '../shared/preview.ts'
import { STATUSES } from '../shared/types.ts'
import type { Folder, Item, Meta, Problem, Status, Toolchain } from '../shared/types.ts'
import { DRAG, DRAG_FOLDER, dragged, dropped, FolderCard, FolderShape, HomeMenu, Peek } from './Folders.tsx'
import type { MenuItem, Mini, PeekAt } from './Folders.tsx'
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
import { STATUS_NAMES, StatusMark } from './Status.tsx'

type Ready = { file: string; name: string; about: string; preview: Preview }
type Tab = 'all' | Meta['kind']
const KIND_NAMES: [Meta['kind'], string][] = [['problem', 'Problems'], ['board', 'Boards'], ['lesson', 'Lessons']]
const MAX_FILE = 20 * 2 ** 20

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = MAC ? '⌘' : 'Ctrl', ALT = MAC ? '⌥' : 'Alt'
const KINDS: [Meta['kind'], string, IconName, string][] = [['problem', 'Problem', 'code', 'P'], ['board', 'Board', 'pen', 'B'], ['lesson', 'Lesson', 'lesson', 'L']]

/** What New makes: a letter picks one, or the arrows and Enter. */
function NewMenu({ pick, folder, close }: { pick: (k: Meta['kind']) => void; folder: () => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current!.querySelector('button')!.focus() }, [])
  return (
    <div ref={box} className="new-menu" role="menu" aria-label="New"
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
      onKeyDown={e => {
        const hit = KINDS.find(k => k[3] === e.key.toUpperCase())
        if (hit && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); return pick(hit[0]) }
        if (e.key.toUpperCase() === 'F' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); return folder() }
        if (e.key === 'Escape') { e.preventDefault(); return close() }
        const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll('button')]
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
      }}>
      {KINDS.map(([k, label, icon, key]) => <button key={k} role="menuitem" onClick={() => pick(k)}><Icon name={icon} size={18} /><span>{label}</span><kbd>{key}</kbd></button>)}
      <button role="menuitem" className="apart" onClick={folder}><Icon name="folder" size={18} /><span>Folder</span><kbd>F</kbd></button>
    </div>
  )
}

export function Home({ items, tools, notify, remove, refresh }: { items: Item[] | null; tools: Toolchain[] | null; notify: Notify; remove: (id: string, name: string) => void; refresh: () => Promise<void> }) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [only, setOnly] = useState<Status | null>(null)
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

  // ---- folders ----
  const [folders, setFolders] = useState<Folder[]>([])
  const loadFolders = () => api<Folder[]>('GET', 'folders').then(setFolders, () => { /* shown as having none */ })
  useEffect(() => { void loadFolders() }, [])
  /** the folder being looked at; kept for the session, so coming back from a problem lands there again */
  const [inside, setInsideRaw] = useState<string | null>(() => sessionStorage.getItem('home-folder'))
  const setInside = (f: string | null) => { setInsideRaw(f); if (f) sessionStorage.setItem('home-folder', f); else sessionStorage.removeItem('home-folder') }
  const here = folders.find(f => f.id === inside) ?? null
  /** Esc: up one folder. Read through a ref, since the key handler is set up once. */
  const upRef = useRef(() => {})
  const setInsideUp = () => upRef.current()
  const [editing, setEditing] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  /** Cards, or a list with a preview on hover. Remembered. */
  const [view, setViewRaw] = useState<'grid' | 'list'>(() => (localStorage.getItem('home-view') === 'list' ? 'list' : 'grid'))
  const setView = (v: 'grid' | 'list') => { setViewRaw(v); localStorage.setItem('home-view', v); setPeek(null) }
  const [sort, setSort] = useState<{ by: 'name' | 'updated'; up: boolean }>({ by: 'updated', up: false })
  // ---- the preview that follows the pointer in the list view ----
  const [peek, setPeek] = useState<PeekAt | null>(null)
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined), pointer = useRef({ x: 0, y: 0 })
  /** Rest on a row for a moment and it shows; moving on, scrolling, clicking or dragging hides it. */
  const hover = (make: () => Omit<PeekAt, 'x' | 'y'>) => ({
    onMouseEnter: (e: React.MouseEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY }
      // Over the columns after the name, so every name in the list stays readable.
      const after = (e.currentTarget.children[1] as HTMLElement | undefined)?.getBoundingClientRect().left
      clearTimeout(peekTimer.current)
      peekTimer.current = setTimeout(() => setPeek({ ...pointer.current, after, ...make() }), 380)
    },
    onMouseMove: (e: React.MouseEvent) => { pointer.current = { x: e.clientX, y: e.clientY }; setPeek(p => (p ? { ...p, ...pointer.current } : p)) },
    onMouseLeave: () => { clearTimeout(peekTimer.current); setPeek(null) },
    onMouseDown: () => { clearTimeout(peekTimer.current); setPeek(null) },
    onDragStart: () => { clearTimeout(peekTimer.current); setPeek(null) },
  })
  useEffect(() => {
    const hide = () => { clearTimeout(peekTimer.current); setPeek(null) }
    window.addEventListener('scroll', hide, true)
    return () => window.removeEventListener('scroll', hide, true)
  }, [])
  const folderOf = (p: Item) => (p.place && folders.some(f => f.id === p.place) ? p.place : null)
  /** The folder a folder is in, or null at the top (also when that one has gone). */
  const parentOf = (f: Folder) => (f.parent && folders.some(x => x.id === f.parent) ? f.parent : null)
  /** From the top down to this folder. */
  const pathTo = (id: string | null): Folder[] => {
    const out: Folder[] = []
    for (let f = folders.find(x => x.id === id); f && !out.includes(f); f = folders.find(x => x.id === parentOf(f!))) out.unshift(f)
    return out
  }
  const pathName = (id: string | null) => (id ? pathTo(id).map(f => f.name).join(' › ') : 'Home')
  const nameOfFolder = (id: string | null) => folders.find(f => f.id === id)?.name ?? 'Home'
  /** This folder and every folder inside it, however deep. */
  const within = (id: string): Set<string> => {
    const all = new Set([id])
    for (let grew = true; grew;) { grew = false; for (const f of folders) if (!all.has(f.id) && f.parent && all.has(f.parent)) { all.add(f.id); grew = true } }
    return all
  }
  /** Saves where something is shown. Used straight by Undo, whose idea of the list is from before the move. */
  const place = async (id: string, where: string | null) => {
    try { await api('PATCH', `problems/${id}`, { place: where ?? '' }); await refresh(); return true } catch (e) { notify(message(e)); return false }
  }
  const moveTo = async (id: string, to: string | null, undo = true) => {
    const p = items?.find(x => x.id === id)
    if (!p || folderOf(p) === to) return
    const was = folderOf(p)
    if (await place(id, to) && undo) notify(`Moved ${p.name || 'Untitled'} to ${nameOfFolder(to)}.`, { label: 'Undo', run: () => void place(id, was) })
  }
  const setParent = async (id: string, parent: string | null) => {
    try { await api('PATCH', `folders/${id}`, { parent: parent ?? '' }); await loadFolders(); return true } catch (e) { notify(message(e)); return false }
  }
  const moveFolder = async (id: string, to: string | null) => {
    const f = folders.find(x => x.id === id)
    if (!f || parentOf(f) === to || id === to) return
    if (to && within(id).has(to)) return notify("A folder can't go inside itself.")
    const was = parentOf(f)
    if (await setParent(id, to)) notify(`Moved ${f.name} to ${nameOfFolder(to)}.`, { label: 'Undo', run: () => void setParent(id, was) })
  }
  /** Whatever was dropped onto a folder, or onto a step of the path. */
  const drop = (what: { folder: boolean; id: string }, to: string | null) => void (what.folder ? moveFolder(what.id, to) : moveTo(what.id, to))
  const newFolder = async (withItem?: string, parent = here?.id ?? null) => {
    try {
      // Names that differ, so two new folders are never mistaken for each other.
      const taken = new Set(folders.map(x => x.name))
      let fresh = 'New folder'
      for (let i = 2; taken.has(fresh); i++) fresh = `New folder ${i}`
      const f = await api<Folder>('POST', 'folders', { name: fresh, parent: parent ?? '' })
      setFolders(all => [...all, f])
      if (withItem) await moveTo(withItem, f.id, false)
      setEditing(f.id)
    } catch (e) { notify(message(e)) }
  }
  const renameFolder = async (id: string, name: string | null) => {
    setEditing(null)
    if (!name || name === folders.find(f => f.id === id)?.name) return
    setFolders(all => all.map(f => (f.id === id ? { ...f, name } : f)))
    try { await api('PATCH', `folders/${id}`, { name }) } catch (e) { notify(message(e)); void loadFolders() }
  }
  /** A few names, then how many more: "Div 2, Pairs and 3 more". */
  const some = (names: string[]) => (names.length <= 3 ? names.join(names.length === 2 ? ' and ' : ', ').replace(/, ([^,]*)$/, ' and $1') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`)
  /** Deletes a folder. What was in it moves up a level, or with `everything`, goes to the trash. Both can be undone. */
  const deleteFolder = async (f: Folder, everything = false) => {
    const members = (items ?? []).filter(p => p.place === f.id), subs = folders.filter(x => x.parent === f.id)
    const up = parentOf(f)
    try {
      const gone = await api<{ keys: string[]; folders: Folder[] }>('DELETE', `folders/${f.id}${everything ? '?everything' : ''}`)
      if (inside && within(f.id).has(inside)) setInside(up)
      await loadFolders(); await refresh()
      const moved = [...subs.map(x => x.name), ...members.map(p => p.name || 'Untitled')]
      const said = everything ? `Deleted ${f.name} and the ${gone.keys.length + gone.folders.length - 1} things in it.`
        : moved.length ? `Deleted the folder ${f.name}. ${some(moved)} ${moved.length === 1 ? 'is' : 'are'} now in ${nameOfFolder(up)}.` : `Deleted the folder ${f.name}.`
      notify(everything && gone.keys.length + gone.folders.length === 1 ? `Deleted the folder ${f.name}.` : said, { label: 'Undo', run: () => void (async () => {
        if (everything) {
          await api('POST', 'folders/restore', { folders: gone.folders })
          for (const k of gone.keys) await api('POST', `trash/${k}`)
        } else {
          await api('POST', 'folders/restore', { folders: [f] })
          for (const p of members) await api('PATCH', `problems/${p.id}`, { place: f.id })
          for (const x of subs) await api('PATCH', `folders/${x.id}`, { parent: f.id })
        }
        await loadFolders(); await refresh()
      })().catch(e => notify(message(e))) })
    } catch (e) { notify(message(e)) }
  }
  /** Folders to move something to, each named by its whole path. */
  const targets = (except: Set<string>) => folders.filter(f => !except.has(f.id)).map(f => ({ id: f.id, label: pathName(f.id) })).sort((a, b) => a.label.localeCompare(b.label))
  const itemMenu = (p: Item): MenuItem[] => [
    { label: 'Open', icon: KIND_ICON[p.kind], run: () => { location.hash = p.id } },
    ...targets(new Set(folderOf(p) ? [folderOf(p)!] : [])).map((t, i): MenuItem => ({ label: `Move to ${t.label}`, icon: 'folder', apart: i === 0, run: () => void moveTo(p.id, t.id) })),
    { label: 'New folder with this', icon: 'plus', apart: !folders.length, run: () => void newFolder(p.id, folderOf(p)) },
    ...(folderOf(p) ? [{ label: `Take out of ${nameOfFolder(folderOf(p))}`, icon: 'back', run: () => void moveTo(p.id, parentOf(folders.find(f => f.id === folderOf(p))!)) }] satisfies MenuItem[] : []),
    { label: 'Delete', icon: 'trash', apart: true, danger: true, run: () => remove(p.id, p.name || 'Untitled') },
  ]
  const folderMenu = (f: Folder): MenuItem[] => [
    { label: 'Open', icon: 'folder', run: () => setInside(f.id) },
    { label: 'Rename', icon: 'text', run: () => setEditing(f.id) },
    { label: 'New folder inside', icon: 'plus', run: () => void newFolder(undefined, f.id) },
    ...targets(new Set([...within(f.id), ...(parentOf(f) ? [parentOf(f)!] : [])])).map((t, i): MenuItem => ({ label: `Move to ${t.label}`, icon: 'folder', apart: i === 0, run: () => void moveFolder(f.id, t.id) })),
    ...(parentOf(f) ? [{ label: `Take out of ${nameOfFolder(parentOf(f))}`, icon: 'back', run: () => void moveFolder(f.id, parentOf(folders.find(x => x.id === parentOf(f))!)) }] satisfies MenuItem[] : []),
    ...((items ?? []).some(p => p.place === f.id) || folders.some(x => x.parent === f.id)
      ? [{ label: `Delete the folder, keep what is in it`, icon: 'trash', apart: true, run: () => void deleteFolder(f) },
        { label: 'Delete the folder and everything in it', icon: 'trash', danger: true, run: () => void deleteFolder(f, true) }] satisfies MenuItem[]
      : [{ label: 'Delete the folder', icon: 'trash', apart: true, danger: true, run: () => void deleteFolder(f) }] satisfies MenuItem[]),
  ]
  upRef.current = () => setInside(here ? parentOf(here) : null)
  const openMenu = (e: React.MouseEvent, list: MenuItem[]) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, items: list }) }

  const open = async (body: object) => {
    setBusy(true)
    // Made while looking inside a folder, it goes in that folder.
    try { location.hash = (await api<Meta>('POST', 'problems', { ...body, ...(here ? { place: here.id } : {}) })).id } catch (e) { notify(message(e)); setBusy(false) }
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
      // Esc leaves the folder, unless it is clearing the search or closing a menu first.
      const t = e.target as HTMLElement
      if (e.key === 'Escape' && !t.closest?.('.menu, .folder-name') && !(t instanceof HTMLInputElement && t.value)) { setInsideUp(); return }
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
    { group: 'Folders', icon: 'folder', label: 'New folder', hint: `${ALT} N, F`, run: () => void newFolder() },
    { group: 'View', icon: view === 'grid' ? 'rows' : 'tiles', label: view === 'grid' ? 'Show as a list' : 'Show as cards', run: () => setView(view === 'grid' ? 'list' : 'grid') },
    ...(here ? [{ group: 'Folders', icon: 'back', label: `Up to ${nameOfFolder(parentOf(here))}`, hint: 'Esc', run: () => setInside(parentOf(here)) }, { group: 'Folders', icon: 'home', label: 'Back to Home', run: () => setInside(null) }] satisfies Action[] : []),
    ...targets(new Set(inside ? [inside] : [])).map((t): Action => ({ group: 'Folders', icon: 'folder', label: `Open ${t.label}`, run: () => setInside(t.id) })),
    ...openActions(items ?? [], '').filter(a => a.icon !== 'home'),
  ]

  const name = q.trim()
  const words = name.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (...s: string[]) => words.every(w => s.join(' ').toLowerCase().includes(w))
  // A search looks everywhere; otherwise you see what is in the folder you are in, or at the top.
  // Tags, the status and the difficulty are found by search too: "dp 1600", "upsolve".
  const found = (items ?? []).filter(p => (name ? hit(p.name, p.group, pathName(folderOf(p)), ...(p.tags ?? []), p.status ? STATUS_NAMES[p.status] : '', p.rating ? String(p.rating) : '') : folderOf(p) === (here?.id ?? null)))
  /** Fits the filters: the kind, and the status if one is picked. */
  const fits = (p: Item) => (tab === 'all' || p.kind === tab) && (!only || p.status === only)
  const shown = found.filter(fits)
  /** How many of each kind there are here, inside folders too: what the filter offers. */
  const scope = (items ?? []).filter(p => (name ? found.includes(p) : !here || within(here.id).has(folderOf(p) ?? '')))
  const kindsHere = KIND_NAMES.map(([k]) => [k, scope.filter(p => p.kind === k).length] as const).filter(([, n]) => n > 0)
  /** What a folder shows: its folders first, then what is directly in it. With a tab picked, only folders that hold that kind, at any depth. */
  const holds = (f: Folder) => (tab === 'all' && !only) || (items ?? []).some(p => fits(p) && within(f.id).has(folderOf(p) ?? ''))
  const ofKind = (f: Folder) => (items ?? []).filter(p => folderOf(p) === f.id && fits(p))
  const statusesHere = STATUSES.map(st => [st, scope.filter(p => p.status === st).length] as const).filter(([, n]) => n > 0)
  const subsOf = (f: Folder) => folders.filter(x => parentOf(x) === f.id && holds(x))
  const minis = (f: Folder): Mini[] => [...subsOf(f).map(x => ({ key: x.id, folder: x.name })), ...ofKind(f).map(p => ({ key: p.id, preview: p.preview }))]
  const shownFolders = folders.filter(f => (name ? hit(f.name) : parentOf(f) === (here?.id ?? null) && holds(f)))
  const included = here ? [] : ready.filter(r => (tab === 'all' || tab === 'lesson') && hit(r.name, r.about) && !items?.some(p => p.kind === 'lesson' && p.name === r.name))
  const below = included.length > 0
  const nothing = name ? `Nothing here matches “${name}”.`
    : here ? 'This folder is empty. Drag things onto it, or right-click one and pick Move to. Folders can go in folders too.'
    : tab === 'board' ? `No boards yet. Press New below, or ${ALT}+N then B, to draw something.`
    : tab === 'lesson' ? `No lessons of your own yet. Press New below, or ${ALT}+N then L${below ? ', or open one that comes with Heapstr' : ''}.`
    : tab === 'problem' ? `No problems yet. Paste one anywhere on this page, or press ${ALT}+N then P to start with an empty one.`
    : 'Paste a problem and you get its statement, its tests, your code and a whiteboard in one window. Boards and lessons start from a blank page.'
  return (
    <main className={`home${over ? ' over' : ''}`} onContextMenu={e => {
      if ((e.target as HTMLElement).closest('input, textarea, a, .card, .menu, .home-dock, .home-head')) return
      openMenu(e, [{ label: 'New folder', icon: 'folder', run: () => void newFolder() }, ...(here ? [{ label: `Up to ${nameOfFolder(parentOf(here))}`, icon: 'back', run: () => setInside(parentOf(here)) }] satisfies MenuItem[] : [])])
    }}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setOver(false) }}
      onDrop={e => { e.preventDefault(); setOver(false); void importFile(e.dataTransfer.files[0]) }}>
      <div className="home-head"><div className="inner">
      <header className="home-top"><a href="#" className="lab-mark" aria-label="About Heapstr" title="About Heapstr"><img src="/logo.svg" alt="" width={30} height={30} /></a><h1>CP Lab</h1><span className="grow" /><a className="lab-stats" href="#stats" title="Solved, time and topics"><Icon name="chart" size={16} />Stats</a><button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands<kbd>{MOD} K</kbd></button><ThemeButton /></header>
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
        {here && !name && (
        <nav className="crumbs" aria-label="Where you are">
          {[null, ...pathTo(here.id).slice(0, -1).map(f => f.id)].map(id => (
            <span key={id ?? 'home'} className="crumb">
              <button className={dropOn === `path:${id}` ? 'drop' : ''} onClick={() => setInside(id)}
                onDragOver={e => { if (dragged(e.dataTransfer)) { e.preventDefault(); setDropOn(`path:${id}`) } }} onDragLeave={() => setDropOn(null)}
                onDrop={e => { const what = dropped(e.dataTransfer); setDropOn(null); if (what) { e.preventDefault(); drop(what, id) } }}>
                {id ? <><Icon name="folder" size={15} />{nameOfFolder(id)}</> : <><Icon name="home" size={16} />Home</>}
              </button>
              <span aria-hidden="true">›</span>
            </span>
          ))}
          {editing === here.id
            ? <input className="folder-name" autoFocus defaultValue={here.name} aria-label="Folder name" maxLength={60} onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }} onBlur={e => void renameFolder(here.id, e.target.value.trim() || null)} />
            : <strong onDoubleClick={() => setEditing(here.id)} title="Double-click to rename"><Icon name="folder" size={17} />{here.name}</strong>}
        </nav>
        )}
        <span className="grow" />
        {/* One workspace, filtered: not separate places. It only shows when there is a mix to filter. */}
        {(tab !== 'all' || kindsHere.length > 1) && (
          <div className="kind-filter" role="group" aria-label="Show only">
            <span>Show only</span>
            {KIND_NAMES.filter(([k]) => tab === k || kindsHere.some(([x]) => x === k)).map(([k, label]) => (
              <button key={k} aria-pressed={tab === k} title={tab === k ? 'Show everything again' : `Hide everything but ${label.toLowerCase()}`} onClick={() => setTab(tab === k ? 'all' : k)}>
                <Icon name={KIND_ICON[k]} size={15} />{label}<i>{kindsHere.find(([x]) => x === k)?.[1] ?? 0}</i>
              </button>
            ))}
          </div>
        )}
        {(only || statusesHere.length > 0) && (
          <div className="kind-filter status-filter" role="group" aria-label="Status">
            {STATUSES.filter(st => only === st || statusesHere.some(([x]) => x === st)).map(st => (
              <button key={st} aria-pressed={only === st} data-status={st} title={only === st ? 'Show every status again' : `Show only problems marked ${STATUS_NAMES[st].toLowerCase()}`} onClick={() => setOnly(only === st ? null : st)}>
                <span className="status-mark" data-status={st}><i aria-hidden="true" /></span>{STATUS_NAMES[st]}<i>{statusesHere.find(([x]) => x === st)?.[1] ?? 0}</i>
              </button>
            ))}
          </div>
        )}
        <div className="view-switch" role="group" aria-label="View">
          <button aria-pressed={view === 'grid'} title="Cards" aria-label="Show as cards" onClick={() => setView('grid')}><Icon name="tiles" size={16} /></button>
          <button aria-pressed={view === 'list'} title="List, with a preview when you rest on a row" aria-label="Show as a list" onClick={() => setView('list')}><Icon name="rows" size={16} /></button>
        </div>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = '' }} />
      </div>

      {items && !shown.length && !shownFolders.length && <p className="nothing">{nothing}</p>}
      {view === 'list' && (shown.length > 0 || shownFolders.length > 0) && (() => {
        const order = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
        const rows = [...shown].sort((a, b) => (sort.by === 'name' ? order(a.name, b.name) : b.updated - a.updated) * (sort.up ? -1 : 1))
        const head = (by: 'name' | 'updated', label: string) => (
          <button title={by === 'name' ? 'Sort by name' : 'Sort by when it last changed'} className={sort.by === by ? 'on' : ''}
            onClick={() => setSort(sort.by === by ? { by, up: !sort.up } : { by, up: false })}>{label}{sort.by === by && <Icon name={sort.up ? 'up' : 'down'} size={13} />}</button>
        )
        const where = (p: Item) => (name && folderOf(p) ? `in ${pathName(folderOf(p))}` : p.kind === 'problem' ? [p.tags?.join(', '), p.group].filter(Boolean).join(' · ') : '')
        return (
          <div className="rows" role="table" aria-label="Your work">
            <div className="row head" role="row">{head('name', 'Name')}<span>Kind</span><span>{name ? 'Where' : 'Details'}</span>{head('updated', 'Changed')}<span /></div>
            {[...shownFolders].sort((a, b) => order(a.name, b.name)).map(f => (
              <div key={f.id} role="row" className={`row folder${dropOn === f.id ? ' drop' : ''}`} onContextMenu={e => openMenu(e, folderMenu(f))}
                onDragOver={e => { if (dragged(e.dataTransfer)) { e.preventDefault(); setDropOn(f.id) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOn(d => (d === f.id ? null : d)) }}
                onDrop={e => { const what = dropped(e.dataTransfer); setDropOn(null); if (what && what.id !== f.id) { e.preventDefault(); drop(what, f.id) } }}
                {...hover(() => ({ title: f.name, sub: minis(f).length ? `${minis(f).length} inside` : 'Empty', body: <FolderShape inside={minis(f)} /> }))}>
                {editing === f.id
                  ? <input className="folder-name" autoFocus defaultValue={f.name} aria-label="Folder name" maxLength={60} onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }} onBlur={e => void renameFolder(f.id, e.target.value.trim() || null)} />
                  : <button className="row-name" draggable onDragStart={e => { e.dataTransfer.setData(DRAG_FOLDER, f.id); e.dataTransfer.effectAllowed = 'move' }} onClick={() => { setQ(''); setInside(f.id) }} onDoubleClick={() => setEditing(f.id)}>
                    <Icon name="folder" size={17} /><span>{f.name}</span></button>}
                <span>Folder</span><span>{minis(f).length ? `${minis(f).length} inside` : 'Empty'}</span><span /><span />
              </div>
            ))}
            {rows.map(p => (
              <div key={p.id} role="row" className="row" onContextMenu={e => openMenu(e, itemMenu(p))}
                {...hover(() => ({ title: p.name || 'Untitled', sub: [ago(p.updated), p.kind === 'problem' && p.group, folderOf(p) && `in ${pathName(folderOf(p))}`].filter(Boolean).join(' · '), body: <Thumb p={p.preview} /> }))}>
                <a className="row-name" href={`#${p.id}`} draggable onDragStart={e => { e.dataTransfer.setData(DRAG, p.id); e.dataTransfer.effectAllowed = 'move' }}>
                  <Icon name={KIND_ICON[p.kind]} size={17} /><span>{p.name || 'Untitled'}</span><StatusMark status={p.status} rating={p.rating} bare /></a>
                <span>{p.status ? STATUS_NAMES[p.status] : { problem: 'Problem', board: 'Board', lesson: 'Lesson' }[p.kind]}</span>
                <span className="row-where">{where(p)}</span>
                <span>{ago(p.updated)}</span>
                <button className="bin" aria-label={`Delete ${p.name || 'Untitled'}`} title="Delete" onClick={() => remove(p.id, p.name || 'Untitled')}><Icon name="trash" size={15} /></button>
              </div>
            ))}
          </div>
        )
      })()}
      {view === 'grid' && (shown.length > 0 || shownFolders.length > 0) && (
        <ul className="cards">{shownFolders.map(f => (
          <FolderCard key={f.id} f={f} inside={minis(f)} count={minis(f).length} editing={editing === f.id} dropping={dropOn === f.id}
            open={() => { setQ(''); setInside(f.id) }} startRename={() => setEditing(f.id)} rename={n => void renameFolder(f.id, n)}
            onDrop={what => { setDropOn(null); drop(what, f.id) }} onDragOver={() => setDropOn(f.id)} onDragLeave={() => setDropOn(d => (d === f.id ? null : d))}
            onMenu={e => openMenu(e, folderMenu(f))} />
        ))}{shown.map(p => (
          <li key={p.id} onContextMenu={e => openMenu(e, itemMenu(p))}>
            <a href={`#${p.id}`} draggable onDragStart={e => { e.dataTransfer.setData(DRAG, p.id); e.dataTransfer.effectAllowed = 'move' }}>
              <Thumb p={p.preview} />
              <strong><Icon name={KIND_ICON[p.kind]} size={15} /><span>{p.name || 'Untitled'}</span></strong>
              <small><StatusMark status={p.status} rating={p.rating} />{ago(p.updated)}{p.kind === 'problem' && p.group && ` · ${p.group}`}{name && folderOf(p) && ` · in ${pathName(folderOf(p))}`}</small>
            </a>
            <button className="bin" aria-label={`Delete ${p.name || 'Untitled'}`} title="Delete" onClick={() => remove(p.id, p.name || 'Untitled')}><Icon name="trash" size={16} /></button>
          </li>
        ))}</ul>
      )}
      {below && (
        <section>
          <h2>Comes with Heapstr</h2>
          {view === 'grid' ? (
            <ul className="cards">{included.map(r => (
              <li key={r.file}><button className="card" onClick={() => void openReady(r.file)}><Thumb p={r.preview} /><strong><Icon name="lesson" size={15} /><span>{r.name}</span></strong><small>{r.about}</small></button></li>
            ))}</ul>
          ) : (
            <div className="rows" role="table" aria-label="Comes with Heapstr">
              {included.map(r => (
                <div key={r.file} role="row" className="row" {...hover(() => ({ title: r.name, sub: r.about, body: <Thumb p={r.preview} /> }))}>
                  <button className="row-name" onClick={() => void openReady(r.file)}><Icon name="lesson" size={17} /><span>{r.name}</span></button>
                  <span>Lesson</span><span className="row-where">{r.about}</span><span /><span />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      </div>
      <div className="home-dock">
        {choosing && <NewMenu pick={k => { setChoosing(false); start(k) }} folder={() => { setChoosing(false); void newFolder() }} close={() => setChoosing(false)} />}
        <Dock label="Start something">
          <Orb icon="plus" label="New" hint={`${ALT} N`} text tint disabled={busy} expanded={choosing} onClick={() => setChoosing(!choosing)} />
          <Orb icon="open" label="Import lesson" hint={`${ALT} O`} text tint onClick={() => file.current!.click()} />
          <Orb icon="library" label="Import library" hint={`${ALT} L`} text tint onClick={() => setLibrary('folder')} />
        </Dock>
      </div>
      {library && <Library lang="cpp" addFolder={library === 'folder'} onClose={() => setLibrary(false)} />}
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
      {menu && <HomeMenu at={menu} items={menu.items} close={() => setMenu(null)} />}
      {peek && view === 'list' && !menu && <Peek at={peek} />}
    </main>
  )
}
