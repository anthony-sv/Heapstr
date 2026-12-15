import { useEffect, useMemo, useRef, useState } from 'react'
import { atCursor, GROUPS, isWhole, withNeeds } from '../shared/snippet.ts'
import type { Library as Lib, Snippet, Where } from '../shared/snippet.ts'
import type { Lang } from '../shared/types.ts'
import { api } from './api.ts'
import { message } from './common.ts'
import type { Notify } from './common.ts'
import { Editor } from './Editor.tsx'
import { Icon } from './icons.tsx'
import { saveTemplate } from './templates.ts'

const LANGS: [Lang, string][] = [['cpp', 'C++'], ['python', 'Python'], ['csharp', 'C#'], ['java', 'Java']]
const ORDER = Object.values(GROUPS)
const nameOf = (l: Lang) => LANGS.find(x => x[0] === l)![1]
const idOf = (s: Snippet) => `${s.from}:${s.lang}:${s.file}`
export const fetchLibrary = () => api<Lib>('GET', 'library')
export const matches = (s: Snippet, words: string[]) => { const t = `${s.title} ${s.group} ${s.key} ${s.about}`.toLowerCase(); return words.every(w => t.includes(w)) }

type Draft = { file?: string; lang: Lang; title: string; about: string; needs: string[]; where?: Where; code: string }
const WHERE: [Where | '', string][] = [['', 'Guess from the code'], ['top', 'Above main'], ['cursor', 'Where the cursor is']]

/** Ready-made code to look up, copy and insert, next to your own. */
export function Library({ lang, into, start, addFolder, onClose }: {
  /** the language to begin with */
  lang: Lang
  /** puts a snippet in the program that's open; absent where there is none */
  into?: { lang: Lang; insert: (s: Snippet, all: Snippet[]) => void }
  /** code to save as a new snippet */
  start?: string
  /** opens on the form for adding a folder of your own code */
  addFolder?: boolean
  onClose: () => void
}) {
  const [lib, setLib] = useState<Lib | null>(null)
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<Lang>(lang)
  const [at, setAt] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(start === undefined ? null : { lang, title: '', about: '', needs: [], code: start })
  const [folder, setFolder] = useState<string | null>(addFolder ? '' : null)
  // Said in here, because a dialog covers the app's own messages.
  const [said, setSaid] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const notify: Notify = (text, action) => setSaid({ text, action })
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), said.action ? 12000 : 4000); return () => clearTimeout(t) }, [said])
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null)
  useEffect(() => { const d = dialog.current!; d.showModal(); d.querySelector<HTMLElement>('[data-first]')?.focus(); return () => d.close() }, [])
  const load = async () => { try { setLib(await fetchLibrary()) } catch (e) { notify(message(e)) } }
  useEffect(() => { void load() }, [])

  const all = lib?.snippets ?? []
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const found = useMemo(() => {
    const place = (s: Snippet) => { const i = ORDER.indexOf(s.group); return s.from === 'own' ? -2 : s.from === 'folder' ? -1 : i < 0 ? 99 : i }
    const hits = all.filter(s => s.lang === only && matches(s, words)).sort((a, b) => place(a) - place(b) || a.group.localeCompare(b.group) || a.title.localeCompare(b.title))
    // What the title says counts for more than what the notes say.
    return words.length ? hits.map((s, i) => ({ s, i, t: matches({ ...s, about: '' }, words) ? 0 : 1 })).sort((a, b) => a.t - b.t || a.i - b.i).map(x => x.s) : hits
  }, [lib, only, q])
  const now = found.find(s => idOf(s) === at) ?? found[0]
  const groups = useMemo(() => {
    const m = new Map<string, Snippet[]>()
    for (const s of found) { const g = s.from === 'own' ? 'Mine' : s.from === 'folder' ? s.group === 'Mine' ? 'My folder' : `My folder · ${s.group}` : s.group; m.set(g, [...m.get(g) ?? [], s]) }
    return [...m]
  }, [found])
  const order = groups.flatMap(g => g[1])
  useEffect(() => { list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [now])

  const needs = now ? withNeeds(now, all).slice(0, -1) : []
  const copy = async (s: Snippet) => {
    try { await navigator.clipboard.writeText(withNeeds(s, all).map(x => x.code).join('\n')); notify(`Copied ${s.title}.`) } catch { notify("Couldn't copy. Select the code and press Ctrl+C.") }
  }
  const canInsert = !!now && into?.lang === now.lang
  const useAsStart = async (s: Snippet) => {
    try { await saveTemplate(s.lang, s.code); notify(`New ${nameOf(s.lang)} solutions start with ${s.title} now. Change it in Settings.`) } catch (e) { notify(message(e)) }
  }
  const insert = () => { if (now && canInsert) { onClose(); into!.insert(now, all) } }
  const save = async () => {
    if (!draft) return
    try {
      const { file } = await api<{ file: string }>('PUT', 'library/own', draft)
      setDraft(null); setQ(''); setOnly(draft.lang); setAt(`own:${draft.lang}:${file}`)
      await load()
    } catch (e) { notify(message(e)) }
  }
  const remove = async (s: Snippet) => {
    try {
      await api('DELETE', 'library/own', { file: s.file })
      await load()
      const { title, about, needs, code } = s
      notify(`Deleted ${title}.`, { label: 'Undo', run: () => void api('PUT', 'library/own', { file: s.file, lang: s.lang, title, about, needs, code }).then(load, e => notify(message(e))) })
    } catch (e) { notify(message(e)) }
  }
  const saveFolder = async (path: string) => {
    try {
      const next = await api<Lib>('PUT', 'library/folder', { path })
      const mine = next.snippets.filter(s => s.from === 'folder')
      setLib(next); setFolder(null); setQ(''); setSaid(null)
      if (!next.folder) return
      if (!mine.length) return notify('No C++, Python, C# or Java files in that folder yet. They appear here once there are some.')
      const first = mine.find(s => s.lang === only) ?? mine[0]!
      setOnly(first.lang); setAt(idOf(first))
      notify(`Added ${mine.length} ${mine.length === 1 ? 'file' : 'files'} from your folder to the list.`)
    } catch (e) { notify(message(e)) }
  }
  const step = (d: number) => { const i = order.findIndex(s => s === now); const next = order[Math.max(0, Math.min(order.length - 1, i + d))]; if (next) setAt(idOf(next)) }

  return (
    <dialog ref={dialog} className="library" aria-label="Library" onCancel={e => { if (draft) { e.preventDefault(); setDraft(null) } }} onClose={onClose} onClick={e => e.target === dialog.current && !draft && onClose()}>
      {draft ? (
        <form className="lib-edit" onSubmit={e => { e.preventDefault(); void save() }}>
          <div className="row"><h2>{draft.file ? 'Edit snippet' : 'New snippet'}</h2><span className="grow" /><button type="button" onClick={() => setDraft(null)}>Cancel</button><button className="primary" disabled={!draft.title.trim() || !draft.code.trim()}>Save</button></div>
          <div className="lib-fields">
            <label>Name<input autoFocus data-first maxLength={60} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
            <label>Language<select value={draft.lang} disabled={!!draft.file} onChange={e => setDraft({ ...draft, lang: e.target.value as Lang, needs: [] })}>{LANGS.map(([l, n]) => <option key={l} value={l}>{n}</option>)}</select></label>
            <label>Where it goes<select value={draft.where ?? ''} onChange={e => setDraft({ ...draft, where: (e.target.value || undefined) as Where | undefined })}>{WHERE.map(([w, n]) => <option key={w} value={w}>{n}</option>)}</select></label>
          </div>
          <label>Notes<textarea rows={3} placeholder="What it does, how fast it is, how to call it" value={draft.about} onChange={e => setDraft({ ...draft, about: e.target.value })} /></label>
          <div className="lib-code"><Editor key={draft.lang} lang={draft.lang} initial={draft.code} onChange={code => setDraft(d => d && { ...d, code })} onRun={() => {}} /></div>
        </form>
      ) : <>
        <div className="lib-side">
          <input autoFocus data-first value={q} placeholder="Search the library" aria-label="Search the library" onChange={e => { setQ(e.target.value); setAt(null) }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
              if (e.key === 'Enter' && now) { e.preventDefault(); if (canInsert) insert(); else void copy(now) }
            }} />
          <div className="tabs-text" role="group" aria-label="Language">{LANGS.map(([l, n]) => <button key={l} aria-pressed={only === l} onClick={() => { setOnly(l); setAt(null) }}>{n}</button>)}</div>
          <div className="lib-list" ref={list}>
            {groups.map(([g, items]) => <section key={g}><h3>{g}</h3>{items.map(s => <button key={idOf(s)} aria-current={s === now} onClick={() => setAt(idOf(s))} onDoubleClick={insert}>{s.title}</button>)}</section>)}
            {lib && !found.length && <p className="quiet">{q ? 'Nothing matches.' : `Nothing in ${nameOf(only)} yet. Add your own below.`}</p>}
          </div>
          {folder !== null ? (
            <form className="lib-folder" onSubmit={e => { e.preventDefault(); void saveFolder(folder) }}>
              <p className="quiet">If you already keep your own templates or algorithms in a folder, give its path. Every C++, Python, C# and Java file in it joins this list, ready to insert. Heapstr only reads them.</p>
              <label>Folder path<input autoFocus value={folder} placeholder="C:\code\library" spellCheck={false} onChange={e => setFolder(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setFolder(null) } }} /></label>
              <div className="row"><button className="primary">{folder.trim() || !lib?.folder ? 'Use it' : 'Stop using it'}</button><button type="button" onClick={() => setFolder(null)}>Cancel</button></div>
            </form>
          ) : (
            <div className="lib-foot">
              <button onClick={() => setDraft({ lang: only, title: q.trim(), about: '', needs: [], code: '' })}><Icon name="plus" size={15} />New snippet</button>
              <button title={lib?.folder || 'Show the code files you already keep in a folder'} onClick={() => setFolder(lib?.folder ?? '')}><Icon name="open" size={15} />{lib?.folder ? 'My folder' : 'Add my folder'}</button>
              {lib?.missing && <p className="caution">Your folder isn't there any more.</p>}
            </div>
          )}
        </div>
        <div className="lib-main">
          {now ? <>
            <div className="row">
              <h2>{now.title}</h2><span className="grow" />
              {now.from === 'own' && <><button onClick={() => void remove(now)}>Delete</button><button onClick={() => setDraft({ file: now.file, lang: now.lang, title: now.title, about: now.about, needs: now.needs, where: now.where, code: now.code })}>Edit</button></>}
              <button onClick={() => void copy(now)}>Copy</button>
              {isWhole(now) && <button title="New solutions start with this program" onClick={() => void useAsStart(now)}>Use as my starting code</button>}
              {canInsert && <button className="primary" onClick={insert} title={isWhole(now) ? undefined : atCursor(now) ? 'Goes where the cursor is' : 'Goes above main, with anything it needs'}>{isWhole(now) ? 'Replace my code' : atCursor(now) ? 'Insert at the cursor' : 'Insert'}</button>}
            </div>
            {now.about && <p className="lib-about">{now.about}</p>}
            {needs.length > 0 && <p className="quiet">Brings along {needs.map(s => s.title).join(', ')}.</p>}
            <div className="lib-code"><Editor key={idOf(now) + now.code.length} lang={now.lang} initial={now.code} readOnly onChange={() => {}} onRun={() => {}} /></div>
          </> : <p className="quiet">{lib ? 'Nothing to show.' : 'Loading…'}</p>}
          <button className="lib-close" aria-label="Close" title="Close" onClick={onClose}>×</button>
        </div>
      </>}
      {said && <div className="toast" role="status"><span>{said.text}</span>{said.action && <button type="button" className="act" onClick={() => { said.action!.run(); setSaid(null) }}>{said.action.label}</button>}<button type="button" aria-label="Dismiss" onClick={() => setSaid(null)}>×</button></div>}
    </dialog>
  )
}
