import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openHelp } from '../Help.tsx'
import { carryPictures } from '../board/images.ts'
import { emptyLesson, lessonToFile } from '../../shared/lesson.ts'
import type { Lesson, Note, Page, RunLang, RunPage } from '../../shared/lesson.ts'
import type { Meta, Problem, Toolchain } from '../../shared/types.ts'
import { api, Saver } from '../api.ts'
import { Board } from '../board/Board.tsx'
import { uid } from '../board/model.ts'
import type { BoardData } from '../board/model.ts'
import { LAB } from '../common.ts'
import { Editor } from '../Editor.tsx'
import { Icon } from '../icons.tsx'
import { Palette } from '../Palette.tsx'
import type { Action } from '../Palette.tsx'
import { openActions } from '../Palette.tsx'
import { Present } from './Present.tsx'
import { Stage } from './Stage.tsx'
import { framesOf, useRuns } from './useRuns.ts'
import type { Run } from './useRuns.ts'

const STARTER = 'a = [3, 1, 4, 1, 5]\nbest = a[0]\nfor i in range(len(a)):\n    if a[i] > best:\n        best = a[i]\nprint(best)\n'
const STARTER_CPP = '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    vector<int> a = {3, 1, 4, 1, 5};\n    int best = a[0];\n    for (int i = 0; i < (int)a.size(); i++) {\n        if (a[i] > best)\n            best = a[i];\n    }\n    cout << best << "\\n";\n}\n'
const STARTER_CS = 'int[] a = [3, 1, 4, 1, 5];\nint best = a[0];\nfor (int i = 0; i < a.Length; i++) {\n    if (a[i] > best)\n        best = a[i];\n}\nConsole.WriteLine(best);\n'
const STARTERS: Record<RunLang, string> = { python: STARTER, cpp: STARTER_CPP, csharp: STARTER_CS }
const nameOf = (p: Page, i: number) => p.title.trim() || (p.type === 'run' ? 'Code' : `Page ${i + 1}`)

export function LessonView({ initial, tools, problems, onLeave, remove, onError }: {
  initial: Problem; tools: Toolchain[] | null; problems: Meta[]; onLeave: (saved: Promise<unknown>) => void; remove: (id: string, name: string) => void
  onError: (text: string, action?: { label: string; run: () => void }) => void
}) {
  const [name, setName] = useState(initial.name)
  const [lesson, setLesson] = useState<Lesson>(() => initial.lesson ?? emptyLesson(uid()))
  const [at, setAt] = useState(0)
  const [trusted, setTrusted] = useState(initial.trusted !== false)
  const [steps, setSteps] = useState<Record<string, number>>({})
  const [presenting, setPresenting] = useState<{ page: number; step: number } | null>(null)
  const [palette, setPalette] = useState(false)
  const [adding, setAdding] = useState(false)
  const saver = useMemo(() => new Saver(), [])
  saver.onError = e => onError(`Not saved: ${e.message}`)
  const path = `problems/${initial.id}`
  const runs = useRuns(lesson.pages, trusted)

  const update = useCallback((fn: (p: Page[]) => Page[]) => setLesson(l => {
    const next = { ...l, pages: fn(l.pages) }
    saver.queue('lesson', () => api('PUT', `${path}/lesson`, next), 600)
    return next
  }), [])
  const patch = useCallback((id: string, p: Partial<RunPage> | { board: unknown } | { title: string }) => update(ps => ps.map(q => (q.id === id ? { ...q, ...p } as Page : q))), [update])

  useEffect(() => { document.title = `${name || 'Lesson'} · Heapstr` }, [name])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true) } }
    const flush = () => { void saver.flush() }
    window.addEventListener('keydown', onKey); window.addEventListener('blur', flush); window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('keydown', onKey); window.removeEventListener('blur', flush); window.removeEventListener('pagehide', flush)
      onLeave(saver.flush().then(() => api('POST', `${path}/discard`)).catch(() => { /* already gone */ }))
    }
  }, [])

  const pages = lesson.pages
  const here = Math.min(at, pages.length - 1)
  const page = pages[here]!
  const insert = (p: Page) => { update(ps => [...ps.slice(0, here + 1), p, ...ps.slice(here + 1)]); setAt(here + 1); setAdding(false) }
  const move = (by: number) => {
    const to = here + by
    if (to < 0 || to >= pages.length) return
    update(ps => { const c = [...ps]; [c[here], c[to]] = [c[to]!, c[here]!]; return c })
    setAt(to)
  }
  const drop = () => {
    const gone = page, i = here
    update(ps => ps.filter(p => p.id !== gone.id))
    setAt(Math.max(0, i - 1))
    onError(`Deleted "${nameOf(gone, i)}".`, { label: 'Undo', run: () => { update(ps => [...ps.slice(0, i), gone, ...ps.slice(i)]); setAt(i) } })
  }
  const setAbout = (about: string) => setLesson(l => {
    const next = { ...l, about }
    saver.queue('lesson', () => api('PUT', `${path}/lesson`, next), 600)
    return next
  })
  const save = async () => {
    // Pictures go inside the file, so it opens the same on another computer.
    const pages = await Promise.all(lesson.pages.map(async p => (p.type === 'board' ? { ...p, board: await carryPictures(p.board) } : p)))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lessonToFile(name.trim() || 'Untitled lesson', { ...lesson, pages })], { type: 'application/json' }))
    a.download = `${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'lesson'}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    onError('Lesson exported. Anyone with Heapstr can open the file from their home screen.')
  }
  const allow = () => { setTrusted(true); saver.queue('trusted', () => api('PATCH', path, { trusted: true }), 0) }
  const codePages = lesson.pages.filter(p => p.type === 'run').length
  const present = (from = { page: here, step: steps[page.id] ?? 0 }) => setPresenting(from)
  const actions: Action[] = [
    { group: 'Present', icon: 'play', label: 'Present from here', run: () => present() },
    { group: 'Present', icon: 'screen', label: 'Present from the start', run: () => present({ page: 0, step: 0 }) },
    { group: 'Lesson', icon: 'share', label: 'Export this lesson', run: () => void save() },
    { group: 'Lesson', icon: 'trash', label: 'Delete this lesson', run: () => void saver.flush().then(() => { location.hash = LAB; remove(initial.id, name || 'Untitled') }) },
    ...openActions(problems, initial.id),
  ]
  return (
    <div className="app">
      <header className="top sketch-top">
        <a href={`#${LAB}`} className="brand" aria-label="CP Lab"><img src="/logo.svg" alt="" width={24} height={24} /></a>
        <input className="title" aria-label="Lesson name" value={name} size={Math.max(8, name.length)} onChange={e => { const v = e.target.value; setName(v); saver.queue('name', () => api('PATCH', path, { name: v })) }} />
        <span className="grow" />
        <button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands and calculator<kbd>Ctrl K</kbd></button>
        <button onClick={() => void save()}>Export</button>
        <button className="primary" disabled={!trusted && codePages > 0} onClick={() => present()}><Icon name="play" size={15} />Present</button>
      </header>
      {!trusted && codePages > 0 && (
        <div className="trust" role="alert">
          <p><strong>This lesson came from a file and contains programs.</strong> It would run on your computer with your permissions. Read the code on {codePages === 1 ? 'its code page' : `its ${codePages} code pages`} first, and only allow it if you trust where it came from.</p>
          <button onClick={allow}>Allow it to run</button>
        </div>
      )}
      <div className="lesson">
        <aside className="pages" aria-label="Pages">
          <ol>{pages.map((p, i) => <li key={p.id}><button className={i === here ? 'on' : ''} aria-current={i === here ? 'page' : undefined} onClick={() => setAt(i)}><Icon name={p.type === 'run' ? 'code' : 'text'} size={15} /><span>{nameOf(p, i)}</span></button></li>)}</ol>
          <label className="about">What it's about<textarea value={lesson.about ?? ''} placeholder="One line, shown with the lesson" rows={3} onChange={e => setAbout(e.target.value)} /></label>
          <div className="pages-tools">
            <button aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name="plus" size={15} />Add page</button>
            {adding && <div className="menu">
              <button onClick={() => insert({ id: uid(), type: 'board', title: '', board: null })}><Icon name="text" size={17} />Blank board</button>
              {page.type === 'board' && <button onClick={() => insert({ id: uid(), type: 'board', title: page.title, board: structuredClone(page.board) })}><Icon name="table" size={17} />Copy of this board</button>}
              <button onClick={() => insert({ id: uid(), type: 'run', title: '', code: STARTER, input: '', notes: {}, show: 'changes' })}><Icon name="code" size={17} />Code to step through</button>
            </div>}
          </div>
        </aside>
        <section className="page">
          <div className="page-head">
            <input aria-label="Page title" placeholder="Page title" value={page.title} onChange={e => patch(page.id, { title: e.target.value })} />
            <button disabled={!here} onClick={() => move(-1)}>Move up</button>
            <button disabled={here === pages.length - 1} onClick={() => move(1)}>Move down</button>
            <button disabled={pages.length === 1} onClick={drop}>Delete page</button>
          </div>
          {page.type === 'board'
            ? <div className="sketch"><Board key={page.id} tools={tools} initial={page.board as BoardData | null} fitFirst onSave={b => patch(page.id, { board: b })} onMakeTest={() => {}} canMakeTest={false} onError={onError} /></div>
            : <RunEditor key={page.id} page={page} trusted={trusted} run={runs[page.id]} step={steps[page.id] ?? 0} setStep={n => setSteps(s => ({ ...s, [page.id]: n }))} patch={p => patch(page.id, p)} />}
        </section>
      </div>
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
      {presenting && <Present pages={pages} runs={runs} tools={tools} from={presenting} onClose={p => { setPresenting(null); setAt(p.page); const q = pages[p.page]; if (q) setSteps(s => ({ ...s, [q.id]: p.step })) }} />}
    </div>
  )
}

function RunEditor({ page, trusted, run, step, setStep, patch }: { page: RunPage; trusted: boolean; run: Run | undefined; step: number; setStep: (n: number) => void; patch: (p: Partial<RunPage>) => void }) {
  const [editing, setEditing] = useState(Object.values(STARTERS).includes(page.code))
  const asked = useRef(false)
  const [preview, setPreview] = useState(false)
  const frames = useMemo(() => framesOf(page, run), [page, run])
  const n = Math.min(step, Math.max(0, frames.length - 1))
  const frame = frames[n]
  const note = (frame && page.notes[frame.key]) ?? {}
  const t = run?.trace
  const write = (p: Note) => {
    if (!frame) return
    const next = { ...note, ...p }
    const { [frame.key]: _, ...rest } = page.notes
    patch({ notes: next.say || next.ask ? { ...rest, [frame.key]: next } : rest })
  }
  const marks = frames.flatMap((f, i) => (page.notes[f.key] ? [{ i, ask: !!page.notes[f.key]!.ask }] : []))
  const problem = run?.error ?? (t?.error ? `${t.error.line ? `Line ${t.error.line}: ` : ''}${t.error.text}` : t?.cut ? 'Stopped recording after 3,000 steps. Use a smaller input, or check for an endless loop.' : null)
  const go = (i: number) => setStep(Math.max(0, Math.min(frames.length - 1, i)))
  const editor = (
    <div className="run-edit">
      <Editor key={page.lang ?? 'python'} lang={page.lang ?? 'python'} initial={page.code} focus={asked.current} onChange={code => patch({ code })} onRun={() => setEditing(false)} />
      <label>Input<textarea spellCheck={false} value={page.input} placeholder="What the program reads, if anything" onChange={e => patch({ input: e.target.value })} /></label>
    </div>
  )
  return (
    <div className="run-page">
      <div className="run-tools">
        <button onClick={() => { asked.current = true; setEditing(!editing) }}>{editing ? 'Done editing' : 'Edit code'}</button>
        <label>Show <select value={page.show} onChange={e => patch({ show: e.target.value as RunPage['show'] })}><option value="changes">steps that change something</option><option value="all">every line</option></select></label>
        <label>Language <select value={page.lang ?? 'python'} onChange={e => {
          const lang = e.target.value as RunLang
          // Swaps the example too, as long as nothing else was written.
          patch({ lang, ...(Object.values(STARTERS).includes(page.code) || !page.code.trim() ? { code: STARTERS[lang] } : {}) })
          setEditing(true)
        }}><option value="python">Python</option><option value="cpp">C++</option><option value="csharp">C#</option></select></label>
        <button className="link" onClick={() => openHelp('drawn', page.code)}>What gets drawn</button>
        {problem && <span className="bad">{problem}</span>}
      </div>
      {t && frame ? <Stage t={t} frame={frame} code={page.code} lang={page.lang} id={page.id} hidden={preview && !!note.ask} ask={note.ask} say={note.say} side={editing ? editor : undefined} />
        : <div className="stage"><div className="stage-draw"><p className="quiet pad">{problem ? 'Fix the code to see its steps.' : run ? 'Write a program, and its steps appear here.' : trusted ? 'Recording…' : 'The steps appear here once you allow the code to run.'}</p></div><div className="stage-code">{editor}</div></div>}
      {frame && <>
        <div className="run-bar">
          <button disabled={!n} onClick={() => go(n - 1)}>Back</button>
          <div className="run-track">
            <input type="range" min={0} max={frames.length - 1} value={n} aria-label="Step" onChange={e => go(e.target.valueAsNumber)} />
            {marks.map(m => <i key={m.i} className={m.ask ? 'ask' : ''} style={{ left: `${(m.i / Math.max(1, frames.length - 1)) * 100}%` }} />)}
          </div>
          <span className="quiet">{n + 1} of {frames.length}</span>
          <button disabled={n === frames.length - 1} onClick={() => go(n + 1)}>Next</button>
        </div>
        <div className="run-notes" key={frame.key}>
          <label>Say at this step<textarea value={note.say ?? ''} placeholder="Optional. Markdown and $math$ work here." onChange={e => write({ say: e.target.value })} /></label>
          <label>Ask before it happens<textarea value={note.ask ?? ''} placeholder="Optional. The step stays hidden until you press Show." onChange={e => write({ ask: e.target.value })} onFocus={() => setPreview(true)} onBlur={() => setPreview(false)} /></label>
        </div>
      </>}
    </div>
  )
}
