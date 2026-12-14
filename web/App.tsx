import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { generate, presets } from '../shared/generate.ts'
import type { Preset } from '../shared/generate.ts'
import { cleanUrl, judgeOf } from '../shared/links.ts'
import { inferShape, readInput, writeInput } from '../shared/shape.ts'
import type { Lang, Meta, Problem, RunEvent, RunResult, Slot, StressEvent, Test, Toolchain } from '../shared/types.ts'
import { api, Saver, stream } from './api.ts'
import { Board } from './board/Board.tsx'
import type { BoardHandle } from './board/Board.tsx'
import type { BoardData } from './board/model.ts'
import { ContextStrip, Setup, understand } from './Context.tsx'
import { Editor, TEMPLATES } from './Editor.tsx'
import { Icon } from './icons.tsx'
import { Palette } from './Palette.tsx'
import type { Action } from './Palette.tsx'
import { LessonView } from './learn/LessonView.tsx'
import { Sketch } from './Sketch.tsx'
import { readStatement } from './statement.ts'
import type { Statement } from './statement.ts'
import { StatementView } from './StatementView.tsx'
import { StressView, Tests } from './Tests.tsx'
import type { StressState } from './Tests.tsx'

const message = (e: unknown) => (e as Error).message
const idFromUrl = () => decodeURIComponent(location.hash.slice(1)) || null

type Notify = (text: string, action?: { label: string; run: () => void }) => void

/** Saves still running for a workspace that was just closed. Home waits for them before listing. */
let leaving: Promise<unknown> = Promise.resolve()

/** Share of the right column given to the code. */
const SHARE = 0.52
/** Names Heapstr made up, which a real one may replace. */
const AUTO_NAME = /^(Untitled|(?:Board|Lesson) \d{1,2} [A-Z][a-z]+( \(\d+\))?)$/
const isLink = (text: string) => /^https?:\/\/\S+$/.test(text.trim())

/** Reads the clipboard of a paste event, or explains why it can't. */
function readPaste(html: string, text: string): Statement | string {
  if (/MathJax_Process/.test(html)) return 'The formulas were still loading when you copied. Wait until they appear on the page, then copy and paste again.'
  const s = readStatement(html, text, x => new DOMParser().parseFromString(x, 'text/html'))
  return s.body ? s : 'Nothing to read there. Copy the statement from the problem page and paste again.'
}

export function App() {
  const [tools, setTools] = useState<Toolchain[] | null>(null)
  const [problems, setProblems] = useState<Meta[] | null>(null)
  const [id, setId] = useState(idFromUrl)
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const notify = useCallback<Notify>((text, action) => setToast({ text, action }), [])
  const refresh = useCallback(async () => {
    try {
      await leaving
      // Folders only get renamed while no problem is open here.
      setProblems(await (idFromUrl() ? api<Meta[]>('GET', 'problems') : api<Meta[]>('POST', 'problems?tidy')))
    } catch (e) { notify(message(e)) }
  }, [notify])

  useEffect(() => {
    api<Toolchain[]>('GET', 'toolchains').then(setTools, e => notify(message(e)))
    const onHash = () => setId(idFromUrl())
    window.addEventListener('hashchange', onHash)
    const events = new EventSource('/api/events')
    events.onmessage = e => { const d = JSON.parse(e.data); if (d.type === 'imported') location.hash = d.id }
    return () => { window.removeEventListener('hashchange', onHash); events.close() }
  }, [notify])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.action ? 12000 : 6000); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (!id) document.title = 'Heapstr'; void refresh() }, [id, refresh])

  const remove = async (pid: string, name: string) => {
    try {
      const { key } = await api<{ key: string }>('DELETE', `problems/${pid}`)
      await refresh()
      notify(`Deleted ${name}.`, { label: 'Undo', run: () => void api('POST', `trash/${key}`).then(refresh, e => notify(message(e))) })
    } catch (e) { notify(message(e)) }
  }

  return (
    <>
      {id ? <Opened key={id} id={id} tools={tools} problems={problems ?? []} notify={notify} remove={remove} /> : <Home problems={problems} notify={notify} tools={tools} remove={remove} />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.action && <button className="act" onClick={() => { toast.action!.run(); setToast(null) }}>{toast.action.label}</button>}
          <button aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
        </div>
      )}
    </>
  )
}

type OpenProps = { id: string; tools: Toolchain[] | null; problems: Meta[]; notify: Notify; remove: (id: string, name: string) => void }

/** Finds out whether an address is a board or a problem, and shows the right one. */
function Opened(o: OpenProps) {
  const [item, setItem] = useState<Problem | 'missing' | null>(null)
  const [converted, setConverted] = useState(false)
  const load = useCallback(() => api<Problem>('GET', `problems/${o.id}`).then(setItem, () => setItem('missing')), [o.id])
  useEffect(() => { void load() }, [load])
  if (item === 'missing') return <main className="home"><h1>Not found</h1><p><a href="#">Back to home</a></p></main>
  if (!item) return null
  if (item.kind === 'lesson') return <LessonView initial={item} tools={o.tools} problems={o.problems} remove={o.remove} onError={o.notify} onLeave={s => { leaving = s }} />
  // Boards don't need compilers, so they never wait for them.
  if (item.kind === 'board') return <Sketch initial={item} tools={o.tools} problems={o.problems} remove={o.remove} onError={o.notify} onLeave={s => { leaving = s }} onConvert={() => { setConverted(true); void load() }} />
  return o.tools && <Workspace {...o} tools={o.tools} converted={converted} />
}

function Home({ problems, tools, notify, remove }: { problems: Meta[] | null; tools: Toolchain[] | null; notify: Notify; remove: (id: string, name: string) => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const open = async (body: object) => {
    setBusy(true)
    try { location.hash = (await api<Meta>('POST', 'problems', body)).id } catch (e) { notify(message(e)); setBusy(false) }
  }
  const paste = async (html: string, text: string) => {
    if (isLink(text)) return notify("That's only the link. Open it, copy the statement itself, and paste that here.")
    const s = readPaste(html, text)
    if (typeof s === 'string') return notify(s)
    const same = problems?.find(p => p.kind === 'problem' && s.name && p.name.trim().toLowerCase() === s.name.toLowerCase())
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
      statement: s.body, constraints: s.constraints, tests: s.tests, ...(s.timeLimit ? { timeLimit: s.timeLimit } : {}), ...(s.memoryLimit ? { memoryLimit: s.memoryLimit } : {}),
    })
  }
  const [ready, setReady] = useState<{ file: string; name: string; about: string }[]>([])
  useEffect(() => { api<typeof ready>('GET', 'lessons').then(setReady, () => {}) }, [])
  const openReady = async (file: string) => { try { location.hash = (await api<Meta>('POST', `lessons/${file}`)).id } catch (e) { notify(message(e)) } }
  const start = (kind: 'board' | 'lesson') => {
    const base = `${kind === 'board' ? 'Board' : 'Lesson'} ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
    let name = base
    for (let i = 2; problems?.some(p => p.name === name); i++) name = `${base} (${i})`
    void open({ kind, name })
  }
  // Ctrl+V works anywhere on this page, without having to click the box first.
  const onPaste = useRef(paste)
  onPaste.current = paste
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if ((e.target as HTMLElement).closest?.('input') && !text.trim().includes('\n')) return
      e.preventDefault()
      void onPaste.current(e.clipboardData?.getData('text/html') ?? '', text)
    }
    document.addEventListener('paste', on)
    return () => document.removeEventListener('paste', on)
  }, [])
  return (
    <main className="home">
      <header><img src="/logo.svg" alt="" width={44} height={44} /><h1>Heapstr</h1></header>
      <section className="start" aria-labelledby="start">
        <h2 id="start">Paste a problem to start</h2>
        <ol>
          <li>Open a problem on Codeforces, AtCoder or CSES</li>
          <li>Select from the title to the last sample and copy</li>
          <li>Come back here and press <kbd>Ctrl V</kbd></li>
        </ol>
        <p className="quiet">{busy ? 'Opening…' : 'The name, limits, samples and constraints are filled in for you.'}</p>
      </section>
      <div className="ways">
      <button className="new-board" disabled={busy} onClick={() => start('board')}>
        <Icon name="pen" size={20} />
        <span><strong>Just brainstorm</strong>A blank whiteboard</span>
      </button>
      <button className="new-board" disabled={busy} onClick={() => start('lesson')}>
        <Icon name="lesson" size={20} />
        <span><strong>Make a lesson</strong>Boards and code, one step at a time</span>
      </button>
      </div>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) void open({ name: name.trim() }) }}>
        <input required value={name} onChange={e => setName(e.target.value)} placeholder="Or name an empty problem" aria-label="Name for an empty problem" />
        <button disabled={busy}>Create</button>
      </form>
      <p className="quiet">
        The <a href="https://github.com/jmerle/competitive-companion" target="_blank" rel="noreferrer">Competitive Companion</a> browser extension can also send problems here in one click, without the statement.
      </p>
      {problems && problems.length > 0 && (
        <ul>{problems.map(p => (
          <li key={p.id}>
            <a href={`#${p.id}`}><strong>{p.name || 'Untitled'}</strong><span>{p.kind === 'board' ? 'Board' : p.kind === 'lesson' ? 'Lesson' : p.group}</span></a>
            <button aria-label={`Delete ${p.name || 'Untitled'}`} title="Delete" onClick={() => remove(p.id, p.name || 'Untitled')}><Icon name="trash" size={16} /></button>
          </li>
        ))}</ul>
      )}
      {ready.some(r => !problems?.some(p => p.kind === 'lesson' && p.name === r.name)) && (
        <section className="ready"><h2>Ready-made lessons</h2><ul>{ready.filter(r => !problems?.some(p => p.kind === 'lesson' && p.name === r.name)).map(r => <li key={r.file}><button onClick={() => void openReady(r.file)}><strong>{r.name}</strong><span>{r.about}</span></button></li>)}</ul></section>
      )}
      <footer>{tools ? tools.length ? tools.map(t => <span key={t.id}>{t.label}</span>) : 'No compilers found. Install GCC, Python, .NET or a JDK, then restart.' : 'Looking for compilers…'}</footer>
    </main>
  )
}

function Workspace({ id, tools, problems, notify, remove, converted }: OpenProps & { tools: Toolchain[]; converted: boolean }) {
  const [p, setP] = useState<Problem | null>(null)
  const [missing, setMissing] = useState(false)
  const [slot, setSlot] = useState<Slot>('solution')
  const [view, setView] = useState<'statement' | 'test' | 'result'>('test')
  const [linking, setLinking] = useState(false)
  const [share, setShare] = useState(() => { const v = Number(localStorage.getItem('split')); return v >= 0.15 && v <= 0.85 ? v : SHARE })
  const right = useRef<HTMLDivElement>(null)
  const [results, setResults] = useState<Record<string, RunResult>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [log, setLog] = useState<{ title: string; text: string } | null>(null)
  const [stressing, setStressing] = useState<StressState>(null)
  const [setup, setSetup] = useState(false)
  const [palette, setPalette] = useState(false)
  const [rev, setRev] = useState(0)
  const board = useRef<BoardHandle>(null)
  const abort = useRef<AbortController | null>(null)
  const latest = useRef<Problem | null>(null)
  latest.current = p
  const saver = useMemo(() => new Saver(), [])
  saver.onError = e => notify(`Not saved: ${e.message}`)
  const path = `problems/${id}`

  useEffect(() => {
    let alive = true
    api<Problem>('GET', path).then(q => {
      if (!alive) return
      const saved = localStorage.getItem('toolchain')
      const fallback = tools.find(t => t.id === saved) ?? tools[0]
      const fix = (s: string) => (tools.some(t => t.id === s) ? s : fallback?.id ?? '')
      const toolchain = { solution: fix(q.toolchain.solution), brute: fix(q.toolchain.brute) }
      if (JSON.stringify(toolchain) !== JSON.stringify(q.toolchain)) void api('PATCH', path, { toolchain })
      document.title = `${q.name} · Heapstr`
      setP({ ...q, toolchain })
      // Start on the statement until there is code to come back to.
      const fresh = !Object.values(q.code.solution).some(c => c?.trim())
      if (fresh) setView('statement')
      setSetup(!fresh && !q.constraints.trim() && q.tests.length > 0)
    }, () => alive && setMissing(true))
    return () => {
      alive = false
      abort.current?.abort()
      // Opened, did nothing, left: don't keep an empty folder around.
      leaving = saver.flush().then(() => api('POST', `${path}/discard`)).catch(() => { /* already gone */ })
    }
  }, [])

  // Pick up edits made in another editor when coming back to this window.
  useEffect(() => {
    const onFocus = async () => {
      if (saver.busy || !latest.current) return
      const q = await api<Problem>('GET', path).catch(() => null)
      if (!q || saver.busy || !latest.current) return
      if (JSON.stringify(q.code) === JSON.stringify(latest.current.code)) return
      setP(o => o && { ...o, code: q.code })
      setRev(r => r + 1)
    }
    const onLeave = () => { void saver.flush() }
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onLeave)
    window.addEventListener('pagehide', onLeave)
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('blur', onLeave); window.removeEventListener('pagehide', onLeave) }
  }, [])

  const saveBoard = useCallback((b: BoardData) => saver.queue('board', () => api('PUT', `${path}/board`, b), 600), [])
  const u = useMemo(() => understand(p?.constraints ?? '', p?.shape ?? ''), [p?.constraints, p?.shape])
  const gens = useMemo(() => (u.shape ? presets(u.shape) : null), [u.shape])

  const run = async () => {
    const q = latest.current
    if (!q || busy) return
    if (!q.tests.length) return notify('Add a test first.')
    setBusy('Compiling'); setLog(null); setResults({}); setStressing(null); setView('test')
    const ctl = (abort.current = new AbortController())
    let firstBad: string | null = null
    try {
      await saver.flush()
      await stream<RunEvent>(`${path}/run`, { slot }, e => {
        if (e.type === 'compile-error') { setLog({ title: "Doesn't compile", text: e.log }); setView('result') }
        else if (e.type === 'error') notify(e.message)
        else if (e.type === 'result') {
          setBusy('Running')
          setResults(r => ({ ...r, [e.result.testId]: e.result }))
          if (!firstBad && e.result.verdict !== 'AC' && e.result.verdict !== 'RAN') { firstBad = e.result.testId; setSelected(firstBad) }
        }
      }, ctl.signal)
    } catch (e) { if (!ctl.signal.aborted) notify(message(e)) } finally { setBusy(null) }
  }

  const startStress = async () => {
    if (!latest.current || busy) return
    if (!u.shape) { setSetup(true); return notify('Describe the input format first, so tests can be generated.') }
    if (!code('brute').trim() || code('brute') === TEMPLATES[langFor('brute')]) { setSlot('brute'); return notify('Write a brute force here first. It can be slow, as long as it is right.') }
    setBusy('Stress testing'); setLog(null); setStressing({ status: 'Compiling' }); setView('result')
    const ctl = (abort.current = new AbortController())
    let ended = false
    try {
      await saver.flush()
      await stream<StressEvent>(`${path}/stress`, { total: 300 }, e => {
        if (e.type === 'compile-error') { ended = true; setStressing(null); setSlot(e.slot); setLog({ title: `The ${e.slot === 'brute' ? 'brute force' : 'solution'} doesn't compile`, text: e.log }) }
        else if (e.type === 'error') { ended = true; setStressing(null); setLog({ title: "Couldn't stress test", text: e.message }) }
        else if (e.type === 'progress') setStressing({ status: e.shrinking ? 'Found a failure, looking for a smaller one' : `Round ${e.done} of ${e.total}`, share: e.done / e.total })
        else if (e.type === 'failure') { ended = true; setStressing({ status: '', failure: e }) }
        else if (e.type === 'clean') { ended = true; setStressing({ status: '', clean: e.total }) }
      }, ctl.signal)
    } catch (e) { if (!ctl.signal.aborted) notify(message(e)) } finally { setBusy(null); if (!ended) setStressing(null) }
  }

  const keys = useRef({ run, startStress })
  keys.current = { run, startStress }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true) }
      if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); void (e.shiftKey ? keys.current.startStress() : keys.current.run()) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const langFor = (s: Slot): Lang => tools.find(t => t.id === latest.current?.toolchain[s])?.lang ?? 'cpp'
  const code = (s: Slot): string => latest.current?.code[s][langFor(s)] ?? ''

  if (missing) return <main className="home"><h1>Problem not found</h1><p><a href="#">Back to all problems</a></p></main>
  if (!p) return null
  const lang = langFor(slot)

  const patch = (m: Partial<Meta>) => {
    setP(q => q && { ...q, ...m })
    for (const [k, v] of Object.entries(m)) saver.queue(`meta:${k}`, () => api('PATCH', path, { [k]: v }))
  }
  const setCode = (text: string) => {
    setP(q => q && { ...q, code: { ...q.code, [slot]: { ...q.code[slot], [lang]: text } } })
    saver.queue(`code:${slot}:${lang}`, () => api('PUT', `${path}/code`, { slot, lang, text }))
  }
  const addTest = async (t: Omit<Test, 'id'>) => {
    try {
      const made = await api<Test>('POST', `${path}/tests`, t)
      setP(q => q && { ...q, tests: [...q.tests, made] })
      setSelected(made.id)
      return made
    } catch (e) { notify(message(e)); return null }
  }
  const newTest = (t: Omit<Test, 'id'>) => { setView('test'); return addTest(t) }
  const saveTest = (t: Test) => {
    setP(q => q && { ...q, tests: q.tests.map(x => (x.id === t.id ? t : x)) })
    setResults(({ [t.id]: _, ...rest }) => rest)
    saver.queue(`test:${t.id}`, () => api('PUT', `${path}/tests/${t.id}`, t))
  }
  const removeTest = async (tid: string) => {
    try {
      await saver.flush()
      await api('DELETE', `${path}/tests/${tid}`)
      setP(q => q && { ...q, tests: q.tests.filter(x => x.id !== tid) })
      setResults(({ [tid]: _, ...rest }) => rest)
    } catch (e) { notify(message(e)) }
  }
  const setLink = (raw: string) => {
    setLinking(false)
    const url = cleanUrl(raw)
    if (!url) { if (raw.trim()) notify("That doesn't look like a web address."); else if (p.url) patch({ url: '' }); return }
    patch({ url, ...(p.group ? {} : { group: judgeOf(url) }) })
  }
  const pasteStatement = async (html: string, text: string) => {
    if (isLink(text)) { setLink(text); return notify('Saved as the link to the original problem.') }
    const s = readPaste(html, text)
    if (typeof s === 'string') return notify(s)
    setP(q => q && { ...q, statement: s.body })
    saver.queue('statement', () => api('PUT', `${path}/statement`, { text: s.body }), 0)
    const known = new Set(p.tests.map(t => t.input.trim()))
    const fresh = s.tests.filter(t => !known.has(t.input.trim()))
    for (const t of fresh) await addTest(t)
    // Fill gaps only: anything typed by hand stays.
    const constraints = p.constraints.trim() ? p.constraints : s.constraints
    const untouched = !p.shape.trim() || p.shape === inferShape(p.tests.map(t => t.input), p.constraints)
    const shape = !untouched ? null : inferShape([...p.tests, ...fresh].map(t => t.input), constraints)
    patch({
      ...(s.name && (!p.name.trim() || AUTO_NAME.test(p.name)) ? { name: s.name } : {}),
      ...(s.timeLimit && s.timeLimit <= 60000 ? { timeLimit: s.timeLimit } : {}), ...(s.memoryLimit && s.memoryLimit <= 60000 ? { memoryLimit: s.memoryLimit } : {}),
      ...(constraints !== p.constraints ? { constraints } : {}), ...(shape ? { shape } : {}),
    })
    const got = [fresh.length && `${fresh.length} ${fresh.length === 1 ? 'sample' : 'samples'}`, s.timeLimit && 'limits', constraints !== p.constraints && 'constraints'].filter(Boolean)
    setView('statement')
    notify(got.length ? `Also filled in: ${got.join(', ')}.` : 'Statement saved.')
  }
  const showInput = (input: string) => {
    if (!u.shape) { setSetup(true); return notify('Describe the input format first, so Heapstr knows what to draw.') }
    try {
      const cases = readInput(u.shape, input)
      if (!cases[0]) return
      board.current?.show(cases[0], u.shape)
      if (cases.length > 1) notify(`Showing case 1 of ${cases.length}.`)
    } catch (e) { notify(message(e)) }
  }
  const boardToTest = async () => {
    if (!u.shape) { setSetup(true); return notify('Describe the input format first.') }
    try {
      const input = writeInput(u.shape, [board.current!.read()])
      readInput(u.shape, input) // rejects edits that broke the format
      if (await newTest({ input, output: '', note: 'From the board' })) notify('Added as a test. Fill in the expected answer, or get it from your brute force.')
    } catch (e) { notify(`Can't make a test: ${message(e)}.`) }
  }
  const usePreset = async (g: Preset) => {
    try { await newTest({ input: generate(u.shape!, u.c, { ...g.opts, seed: Date.now() >>> 0 }), output: '', note: g.label }) } catch (e) { notify(message(e)) }
  }
  const fill = async (t: Test) => {
    setBusy('Running brute force')
    try {
      await saver.flush()
      await stream<RunEvent>(`${path}/run`, { slot: 'brute', tests: [t.id] }, e => {
        if (e.type === 'compile-error') { setLog({ title: "The brute force doesn't compile", text: e.log }); setView('result') }
        else if (e.type === 'error') notify(e.message)
        else if (e.type === 'result') {
          if (e.result.verdict !== 'RAN') notify(`The brute force ${e.result.verdict === 'TLE' ? 'was too slow' : 'crashed'} on this test.`)
          else if (e.result.output.endsWith('… (cut)')) notify('That answer is too long to save as a test.')
          else saveTest({ ...t, output: e.result.output })
        }
      })
    } catch (e) { notify(message(e)) } finally { setBusy(null) }
  }
  const setTool = (tid: string) => {
    if (slot === 'solution') localStorage.setItem('toolchain', tid)
    patch({ toolchain: { ...p.toolchain, [slot]: tid } })
    setResults({}); setLog(null)
  }

  const actions: Action[] = [
    { label: 'Run tests', hint: 'Ctrl Enter', run: () => void run() },
    { label: 'Stress test against brute force', hint: 'Ctrl Shift Enter', run: () => void startStress() },
    { label: 'Read the statement', run: () => setView('statement') },
    { label: p.url ? 'Change the original link' : 'Add the original link', run: () => setLinking(true) },
    { label: 'Edit constraints and input format', run: () => setSetup(true) },
    { label: 'Add board as test', run: () => void boardToTest() },
    ...(gens ?? []).map(g => ({ label: `Generate: ${g.label}`, run: () => void usePreset(g) })),
    ...(p.url ? [{ label: 'Open the original problem page', run: () => void window.open(p.url, '_blank', 'noopener') }] : []),
    { label: 'Delete this problem', run: () => void saver.flush().then(() => { location.hash = ''; remove(id, p.name || 'Untitled') }) },
    { label: 'All problems', run: () => { location.hash = '' } },
    ...problems.filter(q => q.id !== id).map(q => ({ label: `Open: ${q.name}`, run: () => { location.hash = q.id } })),
  ]
  const passed = p.tests.filter(t => results[t.id]?.verdict === 'AC').length
  const ran = Object.keys(results).length
  const pane = view === 'result' && !log && !stressing ? 'test' : view
  const resize = (v: number) => { const s = Math.min(0.85, Math.max(0.15, v)); setShare(s); localStorage.setItem('split', s.toFixed(3)) }
  const text = p.code[slot][lang] ?? TEMPLATES[lang]

  return (
    <div className="app">
      <header className="top">
        <a href="#" className="brand" aria-label="All problems"><img src="/logo.svg" alt="" width={24} height={24} /></a>
        <input className="title" aria-label="Problem name" value={p.name} size={Math.max(8, p.name.length)} onChange={e => patch({ name: e.target.value })} />
        {linking ? (
          <input className="linkbox" autoFocus defaultValue={p.url} placeholder="Paste the problem's address" aria-label="Address of the original problem" onFocus={e => e.target.select()}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setLink(e.currentTarget.value) } if (e.key === 'Escape') setLinking(false) }}
            onBlur={e => { if (e.target.value.trim() && e.target.value !== p.url) setLink(e.target.value); else setLinking(false) }} />
        ) : p.url ? <a className="quiet" href={p.url} target="_blank" rel="noreferrer">Original</a> : <button className="link" onClick={() => setLinking(true)}>Add link</button>}
        <span className="grow" />
        <button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands and calculator<kbd>Ctrl K</kbd></button>
        {busy ? <button onClick={() => abort.current?.abort()}><Icon name="stop" size={15} />Stop</button> : <button onClick={() => void startStress()} title="Ctrl+Shift+Enter"><Icon name="bolt" size={15} />Stress test</button>}
        <button className="primary" disabled={!!busy} onClick={() => void run()} title="Ctrl+Enter"><Icon name="play" size={15} />{busy ?? 'Run'}</button>
      </header>
      <ContextStrip p={p} u={u} lang={lang} open={setup} setOpen={setSetup} />
      {setup && <Setup p={p} u={u} patch={patch} onClose={() => setSetup(false)} />}
      <div className="split">
        <Board ref={board} tools={tools} fitFirst={converted} initial={p.board as BoardData | null} onSave={saveBoard} onMakeTest={() => void boardToTest()} canMakeTest={!!u.shape} />
        <div className="right" ref={right} style={{ gridTemplateRows: `minmax(0, ${share}fr) minmax(0, ${1 - share}fr)` }}>
          <section className="code" aria-label="Code">
            <div className="tabs">
              {(['solution', 'brute'] as const).map(s => <button key={s} className={`tab${slot === s ? ' on' : ''}`} aria-pressed={slot === s} onClick={() => setSlot(s)}>{s === 'solution' ? 'Solution' : 'Brute force'}</button>)}
              <span className="grow" />
              <select aria-label="Language" value={p.toolchain[slot]} onChange={e => setTool(e.target.value)}>{tools.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            </div>
            <Editor key={`${slot}:${lang}:${rev}`} lang={lang} initial={text} onChange={setCode} onRun={() => void run()} />
          </section>
          <section className="bottom" aria-label="Statement and tests">
            <div className="divider" role="separator" aria-orientation="horizontal" aria-label="Resize code and statement" aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(share * 100)} tabIndex={0}
              title="Drag to resize. Double-click to reset." onDoubleClick={() => resize(SHARE)}
              onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); resize(share + (e.key === 'ArrowUp' ? -0.04 : 0.04)) } }}
              onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) }}
              onPointerMove={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = right.current!.getBoundingClientRect(); resize((e.clientY - r.top) / r.height) }} />
            <Tests tests={p.tests} results={results} selected={selected} select={t => { setSelected(t); setView('test') }} save={saveTest} add={() => void newTest({ input: '', output: '' })} remove={t => void removeTest(t)}
              show={t => showInput(t.input)} fill={t => void fill(t)} presets={gens} onPreset={g => void usePreset(g)} canFill={!!code('brute').trim()} busy={!!busy}
              lead={<>
                <button className={`tab${pane === 'statement' ? ' on' : ''}`} aria-pressed={pane === 'statement'} onClick={() => setView('statement')}>Statement</button>
                {(log || stressing) && <button className={`tab${pane === 'result' ? ' on' : ''}`} aria-pressed={pane === 'result'} onClick={() => setView('result')}>{log ? 'Error' : 'Stress test'}</button>}
              </>}
              summary={ran > 0 && <span className="quiet" role="status">{passed} of {p.tests.filter(t => t.output.trim()).length} passed</span>}>
              {pane === 'statement' ? <StatementView text={p.statement} onPaste={(h, t) => void pasteStatement(h, t)} />
                : pane === 'result' && log ? <div className="log"><div className="row"><strong className="bad">{log.title}</strong><span className="grow" /><button onClick={() => { setLog(null); setView('test') }}>Close</button></div><pre>{log.text}</pre></div>
                : pane === 'result' && stressing ? <StressView s={stressing} onClose={() => { setStressing(null); setView('test') }} onShow={() => showInput(stressing.failure!.input)}
                  onSave={() => { const f = stressing.failure!; setStressing(null); void newTest({ input: f.input, output: f.expected, note: 'From stress testing' }) }} />
                : null}
            </Tests>
          </section>
        </div>
      </div>
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
    </div>
  )
}
