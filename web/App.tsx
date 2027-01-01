import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Glide } from './Glide.tsx'
import { generate, presets } from '../shared/generate.ts'
import type { Preset } from '../shared/generate.ts'
import { cleanUrl, judgeOf } from '../shared/links.ts'
import { inferShape, readInput, writeInput } from '../shared/shape.ts'
import { isSolution } from '../shared/types.ts'
import type { DebugResult, Item, Lang, Meta, Problem, RunEvent, RunResult, Slot, Solution, StressEvent, Test, Toolchain } from '../shared/types.ts'
import { SolutionTabs, Timer } from './Solutions.tsx'
import { api, Saver, stream } from './api.ts'
import { listen } from './events.ts'
import { Board } from './board/Board.tsx'
import type { BoardHandle } from './board/Board.tsx'
import type { BoardData } from './board/model.ts'
import { ContextStrip, Setup, understand } from './Context.tsx'
import { Editor } from './Editor.tsx'
import { indentOf } from './editorSettings.ts'
import type { Caret } from './Editor.tsx'
import type { Put } from './Editor.tsx'
import { atCursor, forCursor, isWhole, placeSnippet } from '../shared/snippet.ts'
import type { Snippet } from '../shared/snippet.ts'
import { fetchLibrary, Library } from './Library.tsx'
import { formsOf, STL, varsIn } from '../shared/stl.ts'
import type { Entry, Form } from '../shared/stl.ts'
import { STL_OPEN } from './cppHelp.ts'
import { cppStd, readStd } from './cppStd.ts'
import { Stl } from './Stl.tsx'
import { insertStl, openLine } from './stlInsert.ts'
import type { EditorView } from '@codemirror/view'
import { asSnippet, keyOf } from '../shared/keys.ts'
import type { CommandId } from '../shared/keys.ts'
import { runCommand } from './editorCommands.ts'
import { setEditorPrefs, useEditorPrefs } from './editorSettings.ts'
import { useEditorKeys } from './editorKeys.ts'
import { caps } from './KeySettings.tsx'
import { CHECKERS, GENERATORS, loadTemplates, templates, useTemplates } from './templates.ts'
import { Icon } from './icons.tsx'
import { Palette } from './Palette.tsx'
import { openActions } from './Palette.tsx'
import type { Action } from './Palette.tsx'
import { LessonView } from './learn/LessonView.tsx'
import { Help, openHelp, TOOLS_CHANGED } from './Help.tsx'
import { Sketch } from './Sketch.tsx'
import { isLink, LAB, message, readPaste, STATS } from './common.ts'
import type { Notify } from './common.ts'
import { Home } from './Home.tsx'
import { StatusPicker } from './Status.tsx'
import { Stats } from './Stats.tsx'
import { Landing } from './Landing.tsx'
import { StatementView } from './StatementView.tsx'
import { mb, StressView, Tests } from './Tests.tsx'
import type { StressState } from './Tests.tsx'

const idFromUrl = () => decodeURIComponent(location.hash.slice(1)) || null


/** Saves still running for a workspace that was just closed. Home waits for them before listing. */
let leaving: Promise<unknown> = Promise.resolve()

const NAMES: Record<'brute' | 'checker' | 'generator', string> = { brute: 'Brute force', checker: 'Checker', generator: 'Generator' }
/** What a new file in a slot starts with. */
/** Where code goes when you never put the cursor anywhere: the first line inside main, or the end. */
function inBody(program: string, lang: Lang): NonNullable<Caret> {
  const main = lang === 'python' ? null : /\bmain\s*\([^)]*\)[^{;]*\{[ \t]*\n?/.exec(program)
  if (!main) return { at: program.length, indent: '', before: program.endsWith('\n') || !program ? '' : 'x' }
  const at = main.index + main[0].length, next = /^[ \t]*/.exec(program.slice(at))![0]
  return { at: at + next.length, indent: next || indentOf(), before: next }
}
/** A brute force is a solution too, so it starts with your starting code. */
const starter = (s: Slot): Record<Lang, string> => (isSolution(s) || s === 'brute' ? templates() : s === 'checker' ? CHECKERS : GENERATORS)
/** Passed, with nothing found by the checks either. */
const passes = (r?: RunResult) => r?.verdict === 'AC' && !r.check?.found
const FIRST: Solution[] = [{ slot: 'solution', name: 'Solution' }]
/** Code saved in another editor, as the server reports it. */
type CodeSaved = { id: string; slot: Slot; lang: Lang }
/** Share of the right column given to the code. */
const SHARE = 0.52, BOARD_SHARE = 0.545
/** The least room, in pixels, that each side of the board's divider keeps. */
const LEAST = { board: 420, code: 360 }
const savedShare = (key: string, normal: number) => { const v = Number(localStorage.getItem(key)); return v >= 0.15 && v <= 0.85 ? v : normal }

/** The line between two panes. `share` is how much of `box` the first one takes. */
function Divider({ label, upright, share, normal, box, resize }: { label: string; /** between left and right, instead of top and bottom */ upright?: boolean; share: number; normal: number; box: React.RefObject<HTMLDivElement | null>; resize: (share: number) => void }) {
  const [less, more] = upright ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  return (
    <div className={`divider${upright ? ' upright' : ''}`} role="separator" aria-orientation={upright ? 'vertical' : 'horizontal'} aria-label={label} aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(share * 100)} tabIndex={0}
      title="Drag to resize. Double-click to reset." onDoubleClick={() => resize(normal)}
      onKeyDown={e => { if (e.key === less || e.key === more) { e.preventDefault(); resize(share + (e.key === less ? -0.04 : 0.04)) } }}
      onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const r = box.current!.getBoundingClientRect()
        resize(upright ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height)
      }} />
  )
}
/** Names Heapstr made up, which a real one may replace. */
const AUTO_NAME = /^(Untitled|(?:Board|Lesson) \d{1,2} [A-Z][a-z]+( \(\d+\))?)$/

export function App() {
  const [tools, setTools] = useState<Toolchain[] | null>(null)
  const [problems, setProblems] = useState<Item[] | null>(null)
  const [id, setId] = useState(idFromUrl)
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const notify = useCallback<Notify>((text, action) => setToast({ text, action }), [])
  const refresh = useCallback(async () => {
    try {
      await leaving
      // Folders only get renamed while no problem is open here.
      setProblems(await (idFromUrl() !== LAB && idFromUrl() !== STATS ? api<Item[]>('GET', 'problems') : api<Item[]>('POST', 'problems?tidy')))
    } catch (e) { notify(message(e)) }
  }, [notify])

  useEffect(() => {
    // Your starting code comes first, so a new solution never opens with Heapstr's by mistake.
    Promise.all([api<Toolchain[]>('GET', 'toolchains'), loadTemplates()]).then(([t]) => setTools(t), e => notify(message(e)))
    const onHash = () => setId(idFromUrl())
    // C++ is named with the standard it is compiled with, which can change in Settings.
    void readStd()
    const retool = () => { void readStd(); void api<Toolchain[]>('GET', 'toolchains').then(setTools, () => {}) }
    window.addEventListener(TOOLS_CHANGED, retool)
    window.addEventListener('hashchange', onHash)
    const stop = listen(d => {
      if (d.type === 'imported') location.hash = d.id
      if (d.type === 'code') window.dispatchEvent(new CustomEvent<CodeSaved>('code-saved', { detail: d }))
    })
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener(TOOLS_CHANGED, retool); stop() }
  }, [notify])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.action ? 12000 : 6000); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (!id) document.title = 'Heapstr: a lab for competitive programming'; if (id === LAB) document.title = 'CP Lab · Heapstr'; if (id === STATS) document.title = 'Stats · Heapstr'; void refresh() }, [id, refresh])

  const remove = async (pid: string, name: string) => {
    try {
      const { key } = await api<{ key: string }>('DELETE', `problems/${pid}`)
      await refresh()
      notify(`Deleted ${name}.`, { label: 'Undo', run: () => void api('POST', `trash/${key}`).then(refresh, e => notify(message(e))) })
    } catch (e) { notify(message(e)) }
  }

  return (
    <>
      {!id ? <Landing items={problems} /> : id === STATS ? <Stats items={problems} /> : id === LAB ? <Home items={problems} notify={notify} tools={tools} remove={remove} refresh={refresh} /> : <Opened key={id} id={id} tools={tools} problems={problems ?? []} notify={notify} remove={remove} />}
      <Help />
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
  if (item === 'missing') return <main className="home"><h1>Not found</h1><p><a href={`#${LAB}`}>Back to CP Lab</a></p></main>
  if (!item) return null
  if (item.kind === 'lesson') return <LessonView initial={item} tools={o.tools} problems={o.problems} remove={o.remove} onError={o.notify} onLeave={s => { leaving = s }} />
  // Boards don't need compilers, so they never wait for them.
  if (item.kind === 'board') return <Sketch initial={item} tools={o.tools} problems={o.problems} remove={o.remove} onError={o.notify} onLeave={s => { leaving = s }} onConvert={() => { setConverted(true); void load() }} />
  return o.tools && <Workspace {...o} tools={o.tools} converted={converted} />
}

function Workspace({ id, tools, problems, notify, remove, converted }: OpenProps & { tools: Toolchain[]; converted: boolean }) {
  const [p, setP] = useState<Problem | null>(null)
  const [missing, setMissing] = useState(false)
  const [slot, setSlotRaw] = useState<Slot>('solution')
  /** the solution Run and stress testing use: the last solution tab you were on */
  const [current, setCurrent] = useState<Slot>('solution')
  const setSlot = (s: Slot) => { setSlotRaw(s); if (isSolution(s)) setCurrent(s) }
  const [view, setView] = useState<'statement' | 'test' | 'result' | 'warnings'>('test')
  const [linking, setLinking] = useState(false)
  const [share, setShare] = useState(() => savedShare('split', SHARE))
  const [boardShare, setBoardShare] = useState(() => savedShare('split-board', BOARD_SHARE))
  const split = useRef<HTMLDivElement>(null)
  const right = useRef<HTMLDivElement>(null)
  const [results, setResults] = useState<Record<string, RunResult>>({})
  /** what the results shown came from */
  const [ranWith, setRanWith] = useState<Slot>('solution')
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  /** what the compiler warned about in the last run */
  /** the test running now, or being checked */
  const [now, setNow] = useState<{ id: string; checking: boolean } | null>(null)
  const [warnings, setWarnings] = useState<{ slot: Slot; text: string } | null>(null)
  const [log, setLog] = useState<{ title: string; text: string; /** nothing is wrong */ fine?: boolean } | null>(null)
  const [stressing, setStressing] = useState<StressState>(null)
  const [setup, setSetup] = useState(false)
  const closeSetup = useCallback(() => setSetup(false), [])
  const [palette, setPalette] = useState(false)
  const [rev, setRev] = useState(0)
  const [jump, setJump] = useState<{ line: number; slot: Slot } | null>(null)
  const [put, setPut] = useState<Put & { slot: Slot } | null>(null)
  /** open, and perhaps with code to save as a new snippet */
  const [library, setLibrary] = useState<{ start?: string } | null>(null)
  /** the STL sheet, and the entry it opens on */
  const [stl, setStl] = useState<{ start?: string } | null>(null)
  useEffect(() => {
    const open = (e: Event) => setStl({ start: (e as CustomEvent<string>).detail })
    window.addEventListener(STL_OPEN, open)
    return () => window.removeEventListener(STL_OPEN, open)
  }, [])
  const editor = useRef<EditorView | null>(null), hot = useEditorKeys(), prefs = useEditorPrefs()
  const [snippets, setSnippets] = useState<Snippet[]>([])
  const picked = useRef('')
  const caret = useRef<Caret>(null)
  useTemplates()
  useEffect(() => { if (!library) fetchLibrary().then(l => setSnippets(l.snippets), () => { /* only missing from the commands */ }) }, [library])
  const [debuggable, setDebuggable] = useState(false)
  const [onSave, setOnSave] = useState(() => localStorage.getItem('run-on-save') !== 'off')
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
      const toolchain = { ...q.toolchain, ...Object.fromEntries((q.solutions ?? []).map(s => [s.slot, fix(q.toolchain[s.slot] || q.toolchain.solution)])), solution: fix(q.toolchain.solution), brute: fix(q.toolchain.brute), checker: fix(q.toolchain.checker || q.toolchain.solution), generator: fix(q.toolchain.generator || q.toolchain.solution) }
      if (JSON.stringify(toolchain) !== JSON.stringify(q.toolchain)) void api('PATCH', path, { toolchain })
      setP({ ...q, toolchain })
      // Start on the statement until there is code to come back to.
      const fresh = !Object.values(q.code.solution).some(c => c?.trim())
      if (fresh) setView('statement')
      setSetup(!fresh && !q.constraints.trim() && q.tests.length > 0)
    }, () => alive && setMissing(true))
    api<{ available: boolean }>('GET', 'debug').then(d => alive && setDebuggable(d.available), () => { /* stays hidden */ })
    return () => {
      alive = false
      abort.current?.abort()
      // Opened, did nothing, left: don't keep an empty folder around.
      leaving = saver.flush().then(() => api('POST', `${path}/discard`)).catch(() => { /* already gone */ })
    }
  }, [])

  // Pick up edits made in another editor: as they are saved, and when coming back to this window.
  useEffect(() => {
    const reload = async () => {
      const before = latest.current?.code
      if (saver.busy || !before) return
      const q = await api<Problem>('GET', path).catch(() => null)
      // Typed here in the meantime: what's on screen wins.
      if (!q || saver.busy || latest.current?.code !== before) return
      if (JSON.stringify(q.code) === JSON.stringify(before)) return
      latest.current = { ...latest.current, code: q.code }
      setP(o => o && { ...o, code: q.code })
      setJump(null)
      setRev(r => r + 1)
    }
    const onFocus = () => void reload()
    const onSaved = (e: Event) => {
      const saved = (e as CustomEvent<CodeSaved>).detail
      if (saved.id !== latest.current?.id) return
      void reload().then(() => keys.current.saved(saved))
    }
    window.addEventListener('code-saved', onSaved)
    const onLeave = () => { void saver.flush() }
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onLeave)
    window.addEventListener('pagehide', onLeave)
    return () => { window.removeEventListener('code-saved', onSaved); window.removeEventListener('focus', onFocus); window.removeEventListener('blur', onLeave); window.removeEventListener('pagehide', onLeave) }
  }, [])

  const saveBoard = useCallback((b: BoardData) => saver.queue('board', () => api('PUT', `${path}/board`, b), 600), [])
  const u = useMemo(() => understand(p?.constraints ?? '', p?.shape ?? ''), [p?.constraints, p?.shape])
  /** How many test cases each test holds, for the case picker; 1 when it can't be read. */
  const caseCounts = useMemo(() => {
    const out = new Map<string, number>()
    if (u.shape?.tests) for (const t of p?.tests ?? []) {
      if (t.input.length > 2_000_000) continue
      try { out.set(t.id, readInput(u.shape, t.input).length) } catch { /* doesn't match the format */ }
    }
    return out
  }, [u.shape, p?.tests])
  const gens = useMemo(() => (u.shape ? presets(u.shape) : null), [u.shape])

  /** Set when the solution was saved elsewhere during a run, so the newest code always gets the last word. */
  const again = useRef(false)
  const run = async (which: Slot = slot) => {
    const q = latest.current
    if (!q || busy) return
    if (!q.tests.length) return notify('Add a test first.')
    // Running it at all means you have started; Solved stays your call, since passing here isn't the judge.
    if (!q.status && isSolution(which)) patch({ status: 'trying' })
    setBusy('Compiling'); setLog(null); setWarnings(null); setResults({}); setStressing(null); setView('test'); setJump(null)
    setRanWith(which === 'brute' ? 'brute' : isSolution(which) ? which : current)
    const ctl = (abort.current = new AbortController())
    let firstBad: string | null = null
    try {
      await saver.flush()
      await stream<RunEvent>(`${path}/run`, { slot: which === 'brute' ? 'brute' : isSolution(which) ? which : current }, e => {
        if (e.type === 'compile-error') { setLog({ title: `${nameOf(e.slot)} doesn't compile`, text: e.log }); setSlot(e.slot); setView('result') }
        else if (e.type === 'error') notify(e.message)
        else if (e.type === 'result') {
          setBusy('Running')
          setResults(r => ({ ...r, [e.result.testId]: e.result }))
          if (!firstBad && e.result.verdict !== 'AC' && e.result.verdict !== 'RAN') { firstBad = e.result.testId; setSelected(firstBad) }
        }
        else if (e.type === 'warnings') setWarnings({ slot: e.slot, text: e.log })
        else if (e.type === 'running') { setBusy('Running'); setNow({ id: e.testId, checking: false }) }
        else if (e.type === 'checking') { setBusy('Checking'); setNow(e.testId ? { id: e.testId, checking: true } : null) }
        else if (e.type === 'check') {
          const { testId, check } = e
          setResults(r => (r[testId] ? { ...r, [testId]: { ...r[testId], check } } : r))
          if (!firstBad && check.found) { firstBad = testId; setSelected(testId) }
        }
      }, ctl.signal)
    } catch (e) { if (!ctl.signal.aborted) notify(message(e)) } finally { setBusy(null); setNow(null) }
  }

  const startStress = async () => {
    const q = latest.current
    if (!q || busy) return
    if (q.inputs !== 'custom' && !u.shape) { setSetup(true); return notify('Describe the input format first, so tests can be generated. Or write your own generator.') }
    if (!code('brute').trim() || code('brute') === templates()[langFor('brute')]) { setSlot('brute'); return notify('Write a brute force here first. It can be slow, as long as it is right.') }
    setBusy('Stress testing'); setLog(null); setStressing({ status: 'Compiling' }); setView('result')
    const ctl = (abort.current = new AbortController())
    let ended = false
    try {
      await saver.flush()
      await stream<StressEvent>(`${path}/stress`, { total: 300, solution: current }, e => {
        if (e.type === 'compile-error') { ended = true; setStressing(null); setSlot(e.slot); setLog({ title: `${nameOf(e.slot)} doesn't compile`, text: e.log }) }
        else if (e.type === 'error') { ended = true; setStressing(null); setLog({ title: "Couldn't stress test", text: e.message }) }
        else if (e.type === 'progress') setStressing({ status: e.shrinking ? 'Found a failure, looking for a smaller one' : `Round ${e.done} of ${e.total}`, share: e.done / e.total, shrinking: e.shrinking })
        else if (e.type === 'failure') { ended = true; setStressing({ status: '', failure: e }) }
        else if (e.type === 'clean') { ended = true; setStressing({ status: '', clean: e.total }) }
      }, ctl.signal)
    } catch (e) { if (!ctl.signal.aborted) notify(message(e)) } finally { setBusy(null); if (!ended) setStressing(null) }
  }

  /** After a save in another editor. Runs the solution, and switches language if that's a different file. */
  const saved = ({ slot: s, lang: l }: CodeSaved) => {
    const q = latest.current
    if (!q || !isSolution(s) || !onSave || !q.tests.length || !q.code[s]?.[l]?.trim()) return
    if (langFor(s) !== l) {
      const t = tools.find(x => x.lang === l)
      if (!t) return
      const toolchain = { ...q.toolchain, [s]: t.id }
      latest.current = { ...q, toolchain }
      setP(o => o && { ...o, toolchain })
      saver.queue('meta:toolchain', () => api('PATCH', path, { toolchain }), 0)
    }
    setCurrent(s)
    if (!busy) return void run(s)
    if (stressing) return // a stress test keeps the code it started with
    again.current = true
    abort.current?.abort()
  }
  useEffect(() => { if (!busy && again.current) { again.current = false; void run(current) } }, [busy])

  const keys = useRef({ run, startStress, saved, toggleTimer: () => {} })
  keys.current = { run, startStress, saved, toggleTimer: () => toggleTimer() }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT') { e.preventDefault(); return keys.current.toggleTimer() }
      if (!(e.ctrlKey || e.metaKey)) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true) }
      if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); void (e.shiftKey ? keys.current.startStress() : keys.current.run()) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Shows the result in the tab too, for when you work in another window.
  const done = p ? p.tests.filter(t => passes(results[t.id])).length : 0
  const known = p ? p.tests.filter(t => t.output.trim()).length : 0
  const score = !busy && known && Object.keys(results).length ? `${done}/${known} passed · ` : ''
  useEffect(() => { if (p) document.title = `${score}${p.name || 'Untitled'} · Heapstr` }, [score, p?.name])

  const toolFor = (s: Slot) => latest.current?.toolchain[s] || latest.current?.toolchain.solution
  const langFor = (s: Slot): Lang => tools.find(t => t.id === toolFor(s))?.lang ?? 'cpp'
  const code = (s: Slot): string => latest.current?.code[s]?.[langFor(s)] ?? ''
  const solutions = (q = latest.current): Solution[] => (q?.solutions?.length ? q.solutions : FIRST)
  const nameOf = (s: Slot) => (isSolution(s) ? solutions().find(x => x.slot === s)?.name ?? 'Solution' : NAMES[s as keyof typeof NAMES])
  function toggleTimer() {
    const q = latest.current
    if (!q) return
    const t = q.timer ?? { ms: 0 }
    patch({ timer: t.since === undefined ? { ms: t.ms, since: Date.now() } : { ms: t.ms + Date.now() - t.since } })
  }

  if (missing) return <main className="home"><h1>Problem not found</h1><p><a href={`#${LAB}`}>Back to CP Lab</a></p></main>
  if (!p) return null
  const lang = langFor(slot)

  const patch = (m: Partial<Meta>) => {
    setP(q => q && { ...q, ...m })
    for (const [k, v] of Object.entries(m)) saver.queue(`meta:${k}`, () => api('PATCH', path, { [k]: v }))
  }
  /** Switching to a custom checker saves its example too, so it is ready to run and to edit. */
  const setChecker = (checker: Meta['checker']) => {
    patch({ checker })
    if (checker !== 'custom') { if (slot === 'checker') setSlot('solution'); return }
    const lang = langFor('checker')
    if (!p.code.checker?.[lang]?.trim()) {
      const text = CHECKERS[lang]
      setP(q => q && { ...q, checker, code: { ...q.code, checker: { ...q.code.checker, [lang]: text } } })
      saver.queue(`code:checker:${lang}`, () => api('PUT', `${path}/code`, { slot: 'checker', lang, text }), 0)
    }
    setSlot('checker')
    setSetup(false)
    notify('This is your checker: a program that reads the input and your answer and says if it is right. The example accepts the same values in any order.')
  }
  /** The same for a generator. */
  const setInputs = (inputs: Meta['inputs']) => {
    patch({ inputs })
    if (inputs !== 'custom') { if (slot === 'generator') setSlot('solution'); return }
    const lang = langFor('generator')
    if (!p.code.generator?.[lang]?.trim()) {
      const text = GENERATORS[lang]
      setP(q => q && { ...q, inputs, code: { ...q.code, generator: { ...q.code.generator, [lang]: text } } })
      saver.queue(`code:generator:${lang}`, () => api('PUT', `${path}/code`, { slot: 'generator', lang, text }), 0)
    }
    setSlot('generator')
    setSetup(false)
    notify('Edit the generator to print the kind of input you need. Stress tests use it from now on.')
  }
  const makeTest = async (size: number) => {
    setBusy('Making a test')
    try {
      await saver.flush()
      const r = await api<{ input: string } | { error: string; log?: string }>('POST', `${path}/generate`, { seed: Math.floor(Math.random() * 1e9), size })
      if ('error' in r) { setStressing(null); setLog({ title: r.log ? r.error : "Couldn't make a test", text: r.log ?? r.error }); setSlot('generator'); setView('result') }
      else await newTest({ input: r.input, output: '', note: `From your generator, size ${size}` })
    } catch (e) { notify(message(e)) } finally { setBusy(null) }
  }
  const stepSlot = slot === 'brute' ? 'brute' : current
  const canStep = ['cpp', 'python', 'csharp'].includes(langFor(stepSlot)) && !!code(stepSlot).trim()
  const stepThrough = (t: Test) => {
    setSetup(false)
    // After the panel has closed, so the recording gets the space it leaves.
    requestAnimationFrame(() => requestAnimationFrame(() => board.current?.step(code(stepSlot), t.input, tools.find(x => x.id === toolFor(stepSlot))!)))
  }
  const debugRun = async (t: Test) => {
    setBusy('Debug run'); setStressing(null)
    const which = slot === 'brute' ? 'brute' : current
    try {
      await saver.flush()
      const r = await api<DebugResult>('POST', `${path}/debug`, { slot: which, test: t.id })
      setLog({ title: `${r.line ? `Line ${r.line}: ` : ''}${r.title}`, text: r.log, fine: !r.found })
      setView('result')
      if (r.line) { setSlot(which); setJump({ line: r.line, slot: which }) }
    } catch (e) { notify(message(e)) } finally { setBusy(null) }
  }
  const insertSnippet = (s: Snippet, all: Snippet[]) => {
    const now = p.code[slot]?.[lang] ?? starter(slot)[lang]
    if (isWhole(s)) return setPut({ from: 0, to: now.length, text: s.code, slot })
    if (atCursor(s)) {
      // Lines like fast input setup go where you are, lined up with the code around them.
      const guessed = !caret.current, c = caret.current ?? inBody(now, lang)
      const opens = /[{:]\s*$/.test(c.before), fresh = !!c.before.trim()
      const indent = fresh ? c.indent + (opens ? indentOf() : '') : c.indent
      // On a blank line, the first line still needs its indentation; a guessed place keeps what follows on its own line.
      const pad = !fresh && c.indent.startsWith(c.before) ? c.indent.slice(c.before.length) : ''
      const text = (fresh ? `\n${indent}` : pad) + forCursor(s.code, indent) + (guessed ? `\n${c.before}` : '')
      setJump(null)
      return setPut({ from: c.at, to: c.at, text, slot })
    }
    const place = placeSnippet(s, all, now)
    if (!place) return notify(`${s.title} is already in your code.`)
    setJump(null)
    setPut({ from: place.at, to: place.at, text: place.text, slot })
  }
  const insertEntry = (e: Entry, f: Pick<Form, 'code' | 'res'>) => {
    const view = editor.current
    if (!view) return
    // Until you put the cursor somewhere, it goes inside main.
    if (!caret.current) { const c = inBody(view.state.doc.toString(), lang); openLine(view, c.at, c.indent, c.before) }
    insertStl(view, e, f)
  }
  const openInVSCode = async () => {
    try {
      await saver.flush()
      await api('POST', `${path}/open`, { slot, lang, starter: starter(slot)[lang] })
      notify(onSave ? 'Opened in VS Code. The tests run here each time you save the solution.' : 'Opened in VS Code.')
    } catch (e) { notify(message(e)) }
  }
  const setCode = (text: string) => {
    setP(q => q && { ...q, code: { ...q.code, [slot]: { ...q.code[slot] ?? {}, [lang]: text } } })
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
      const gone = latest.current?.tests.find(x => x.id === tid), n = (latest.current?.tests.findIndex(x => x.id === tid) ?? 0) + 1
      await api('DELETE', `${path}/tests/${tid}`)
      setP(q => q && { ...q, tests: q.tests.filter(x => x.id !== tid) })
      setResults(({ [tid]: _, ...rest }) => rest)
      // It comes back as the last test, with what it had.
      if (gone) notify(`Deleted test ${n}.`, { label: 'Undo', run: () => void addTest({ input: gone.input, output: gone.output, ...(gone.note ? { note: gone.note } : {}) }) })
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
    // Fill gaps only: anything typed by hand stays. Constraints with no number in them
    // say nothing (an earlier paste that lost its formulas), so a new paste replaces them.
    const constraints = /\d/.test(p.constraints) || !s.constraints.trim() ? p.constraints : s.constraints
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
  const showInput = (input: string, how: { keep?: boolean; label?: string; at?: number } = {}) => {
    if (!u.shape) { setSetup(true); return notify('Describe the input format first, so Heapstr knows what to draw.') }
    try {
      const cases = readInput(u.shape, input), i = Math.min(how.at ?? 0, cases.length - 1)
      if (!cases[i]) return
      const label = how.label && cases.length > 1 ? `${how.label}, case ${i + 1}` : how.label
      board.current?.show(cases[i], u.shape, { ...how, label })
      // Tests pick their case beside the button; anything else says which one it drew.
      if (cases.length > 1 && how.at === undefined) notify(`Showing case 1 of ${cases.length}.`)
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
          else if (e.result.bytes !== undefined) notify('That answer is too long to save as a test.')
          else saveTest({ ...t, output: e.result.output })
        }
      })
    } catch (e) { notify(message(e)) } finally { setBusy(null) }
  }
  /** Another solution: empty, or a copy of the one you are on in the same language. */
  const addSolution = (copy: boolean) => {
    const list = solutions(p), n = Math.max(1, ...list.map(s => Number(s.slot.split('-')[1] ?? 1))) + 1
    if (list.length >= 20) return notify('That is plenty of solutions for one problem.')
    const s = `solution-${n}` as Slot, from = current, l = langFor(from), name = copy ? `${nameOf(from)} copy` : `Solution ${n}`
    const text = copy ? code(from) || templates()[l] : templates()[l]
    const next = [...list, { slot: s, name }], toolchain = { ...p.toolchain, [s]: toolFor(from)! }
    setP(q => q && { ...q, solutions: next, toolchain, code: { ...q.code, [s]: { [l]: text } } })
    latest.current = { ...p, solutions: next, toolchain, code: { ...p.code, [s]: { [l]: text } } }
    saver.queue('meta:solutions', () => api('PATCH', path, { solutions: next, toolchain }), 0)
    saver.queue(`code:${s}:${l}`, () => api('PUT', `${path}/code`, { slot: s, lang: l, text }), 0)
    setJump(null); picked.current = ''
    setSlot(s); setResults({}); setLog(null)
  }
  const renameSolution = (s: Slot, name: string) => patch({ solutions: solutions(p).map(x => (x.slot === s ? { ...x, name } : x)) })
  const removeSolution = async (s: Slot) => {
    const list = solutions(p), gone = list.find(x => x.slot === s)!, kept = p.code[s] ?? {}, tool = p.toolchain[s]
    try {
      await saver.flush()
      await api('DELETE', `${path}/code`, { slot: s })
      patch({ solutions: list.filter(x => x.slot !== s) })
      if (s === slot || s === current) { setSlot('solution'); setResults({}) }
      notify(`Deleted ${gone.name}.`, { label: 'Undo', run: () => {
        const left = solutions(latest.current), back = left.some(x => x.slot === s) ? left : left.toSpliced(list.indexOf(gone), 0, gone)
        setP(q => q && { ...q, solutions: back, toolchain: { ...q.toolchain, [s]: tool }, code: { ...q.code, [s]: kept } })
        saver.queue('meta:solutions', () => api('PATCH', path, { solutions: back, toolchain: { [s]: tool } }), 0)
        for (const [l, text] of Object.entries(kept)) if (text !== undefined) saver.queue(`code:${s}:${l}`, () => api('PUT', `${path}/code`, { slot: s, lang: l, text }), 0)
        setSlot(s)
      } })
    } catch (e) { notify(message(e)) }
  }
  const setTool = (tid: string) => {
    if (isSolution(slot)) localStorage.setItem('toolchain', tid)
    patch({ toolchain: { ...p.toolchain, [slot]: tid } })
    setResults({}); setLog(null)
  }

  // Once the list has closed: until then it keeps the focus.
  const fromList = (id: CommandId) => setTimeout(() => { if (editor.current) runCommand(editor.current, id, lang) })
  const actions: Action[] = [
    { group: 'Run', icon: 'play', label: 'Run tests', hint: 'Ctrl Enter', run: () => void run() },
    { group: 'Run', icon: 'bolt', label: 'Stress test against brute force', hint: 'Ctrl Shift Enter', run: () => void startStress() },
    { group: 'Run', icon: 'timer', label: p.timer?.since !== undefined ? 'Pause the timer' : 'Start the timer', hint: 'Alt T', run: toggleTimer },
    ...(p.timer && p.timer.since === undefined && p.timer.ms > 0 ? [{ group: 'Run', icon: 'timer', label: 'Reset the timer to zero', run: () => patch({ timer: null as unknown as undefined }) }] satisfies Action[] : []),
    { group: 'Run', icon: 'sync', label: onSave ? "Don't run the tests when I save in another editor" : 'Run the tests when I save in another editor', run: () => { localStorage.setItem('run-on-save', onSave ? 'off' : 'on'); setOnSave(!onSave) } },
    { group: 'Code', icon: 'search', label: 'Find and replace in the code', also: 'search', hint: caps(keyOf(hot, 'replace')).join(' '), run: () => fromList('replace') },
    { group: 'Code', icon: 'text', label: 'Rename the variable, function or type at the cursor', also: 'refactor symbol', hint: caps(keyOf(hot, 'rename')).join(' '), run: () => fromList('rename') },
    ...(picked.current.trim() ? [{ group: 'Code', icon: 'braces', label: 'Extract the selected code to a variable', also: 'refactor', hint: caps(keyOf(hot, 'extractVariable')).join(' '), run: () => fromList('extractVariable') }] satisfies Action[] : []),
    ...(picked.current.trim() && lang === 'cpp' ? [{ group: 'Code', icon: 'code', label: 'Extract the selected code to a function', also: 'refactor', hint: caps(keyOf(hot, 'extractFunction')).join(' '), run: () => fromList('extractFunction') }] satisfies Action[] : []),
    { group: 'Code', icon: 'arrow', label: 'Go to a line', also: 'jump number', hint: caps(keyOf(hot, 'goto')).join(' '), run: () => fromList('goto') },
    { group: 'Code', icon: 'rows', label: 'Format the code', hint: caps(keyOf(hot, 'format')).join(' '), run: () => { if (editor.current) runCommand(editor.current, 'format', lang) } },
    { group: 'Code', icon: 'copy', label: `Copy ${nameOf(current)} into a new solution`, run: () => addSolution(true) },
    { group: 'Code', icon: 'plus', label: 'New solution from the template', run: () => addSolution(false) },
    ...solutions(p).filter(s => s.slot !== slot).map((s): Action => ({ group: 'Code', icon: 'code', label: `Switch to ${s.name}`, run: () => setSlot(s.slot) })),
    { group: 'Code', icon: 'library', label: 'Open the library', run: () => setLibrary({}) },
    ...(lang === 'cpp' ? [{ group: 'Code', icon: 'library', label: 'Open the STL sheet', also: 'c++ standard library reference docs cheatsheet', run: () => setStl({}) }] satisfies Action[] : []),
    { group: 'Code', icon: 'rows', label: prefs.minimap ? 'Hide the minimap' : 'Show the minimap', run: () => setEditorPrefs({ minimap: !prefs.minimap }) },
    { group: 'Code', icon: 'code', label: prefs.brackets ? 'Turn off rainbow brackets' : 'Turn on rainbow brackets', also: 'pairs colour', run: () => setEditorPrefs({ brackets: !prefs.brackets }) },
    { group: 'Code', icon: 'rows', label: prefs.guides ? 'Hide the indent lines' : 'Show the indent lines', also: 'indentation guides', run: () => setEditorPrefs({ guides: !prefs.guides }) },
    { group: 'Code', icon: 'rows', label: prefs.bands ? 'Turn off rainbow indent' : 'Turn on rainbow indent', also: 'indentation colours', run: () => setEditorPrefs({ bands: !prefs.bands }) },
    ...(picked.current.trim() ? [{ group: 'Code', icon: 'code', label: 'Make a snippet of the selected code', also: 'tab word', run: () => openHelp('snippets', undefined, { lang, text: asSnippet(picked.current, prefs.tab) }) }] satisfies Action[] : []),
    ...(picked.current.trim() ? [{ group: 'Code', icon: 'save', label: 'Save the selected code to my library', run: () => setLibrary({ start: picked.current }) }] satisfies Action[] : []),
    { group: 'Code', icon: 'external', label: 'Open in VS Code', run: () => void openInVSCode() },
    { group: 'Code', icon: 'check', label: p.checker === 'custom' ? 'Edit the checker' : 'Use a custom checker', run: () => setChecker('custom') },
    { group: 'Code', icon: 'shuffle', label: p.inputs === 'custom' ? 'Edit the generator' : 'Write your own generator', run: () => setInputs('custom') },
    { group: 'Board', icon: 'calculator', label: 'Open the calculator', run: () => board.current?.openCalculator() },
    { group: 'Board', icon: 'plus', label: 'Add board as test', run: () => void boardToTest() },
    { group: 'Problem', icon: 'page', label: 'Read the statement', run: () => setView('statement') },
    { group: 'Problem', icon: 'sliders', label: 'Edit constraints and input format', run: () => setSetup(true) },
    ...(p.url ? [{ group: 'Problem', icon: 'external', label: 'Open the original problem page', run: () => void window.open(p.url, '_blank', 'noopener') }] satisfies Action[] : []),
    { group: 'Problem', icon: 'link', label: p.url ? 'Change the original link' : 'Add the original link', run: () => setLinking(true) },
    { group: 'Problem', icon: 'trash', label: 'Delete this problem', run: () => void saver.flush().then(() => { location.hash = LAB; remove(id, p.name || 'Untitled') }) },
    ...(gens ?? []).map((g): Action => ({ group: 'Generate a test', icon: 'shuffle', label: g.label, run: () => void usePreset(g) })),
    ...snippets.filter(s => s.lang === lang && !isWhole(s)).map((s): Action => ({ group: 'Insert a snippet', icon: 'code', label: s.title, run: () => insertSnippet(s, snippets) })),
    ...(lang === 'cpp' ? STL.filter(e => formsOf(e, cppStd()).length).map((e): Action => ({ group: 'Insert from the STL', icon: 'code', label: e.name, also: `${e.find ?? ''} ${e.name.replaceAll('_', ' ')}`, run: () => insertEntry(e, formsOf(e, cppStd(), varsIn(editor.current?.state.doc.toString() ?? ''))[0]!) })) : []),
    ...openActions(problems, id),
  ]
  const passed = p.tests.filter(t => passes(results[t.id])).length
  const ran = Object.keys(results).length
  const finished = Object.values(results), kbs = finished.flatMap(r => (r.kb === undefined ? [] : [r.kb]))
  const peak = finished.length ? `${Math.max(...finished.map(r => r.ms))} ms${kbs.length ? `, ${mb(Math.max(...kbs))}` : ''}` : ''
  const pane = (view === 'result' && !log && !stressing) || (view === 'warnings' && !warnings) ? 'test' : view
  const resize = (v: number) => { const s = Math.min(0.85, Math.max(0.15, v)); setShare(s); localStorage.setItem('split', s.toFixed(3)) }
  const resizeBoard = (v: number) => {
    const w = split.current!.clientWidth, s = Math.min(0.85, 1 - LEAST.code / w, Math.max(0.15, LEAST.board / w, v))
    setBoardShare(s)
    localStorage.setItem('split-board', s.toFixed(3))
  }
  const text = p.code[slot]?.[lang] ?? starter(slot)[lang]
  const slots = (['brute', 'checker', 'generator'] as const).filter(s => (s !== 'checker' || p.checker === 'custom') && (s !== 'generator' || p.inputs === 'custom'))

  return (
    <div className="app">
      <header className="top">
        <a href={`#${LAB}`} className="brand" aria-label="CP Lab"><img src="/logo.svg" alt="" width={24} height={24} /></a>
        <input className="title" aria-label="Problem name" value={p.name} size={Math.max(8, p.name.length)} onChange={e => patch({ name: e.target.value })} />
        {linking ? (
          <input className="linkbox" autoFocus defaultValue={p.url} placeholder="Paste the problem's address" aria-label="Address of the original problem" onFocus={e => e.target.select()}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setLink(e.currentTarget.value) } if (e.key === 'Escape') setLinking(false) }}
            onBlur={e => { if (e.target.value.trim() && e.target.value !== p.url) setLink(e.target.value); else setLinking(false) }} />
        ) : p.url ? <a className="quiet" href={p.url} target="_blank" rel="noreferrer">Original</a> : <button className="link" onClick={() => setLinking(true)}>Add link</button>}
        <StatusPicker p={p} tags={[...new Set(problems.flatMap(x => x.tags ?? []))].sort()} patch={m => patch(m as Partial<Meta>)} />
        <span className="grow" />
        <Timer value={p.timer ?? undefined} toggle={toggleTimer} reset={() => patch({ timer: null as unknown as undefined })} />
        <button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands and calculator<kbd>Ctrl K</kbd></button>
        {busy ? <button onClick={() => abort.current?.abort()}><Icon name="stop" size={15} />Stop</button> : <button onClick={() => void startStress()} title="Ctrl+Shift+Enter"><Icon name="bolt" size={15} />Stress test</button>}
        <button className="primary" disabled={!!busy} onClick={() => void run()} title="Ctrl+Enter"><Icon name="play" size={15} />{busy ?? 'Run'}</button>
      </header>
      <div className="strip-wrap">
        <ContextStrip p={p} u={u} lang={lang} open={setup} setOpen={setSetup} />
        {setup && <Setup p={p} u={u} patch={patch} setChecker={setChecker} setInputs={setInputs} onClose={closeSetup} />}
      </div>
      <div className="split" ref={split} style={{ gridTemplateColumns: `minmax(${LEAST.board}px, ${boardShare}fr) minmax(${LEAST.code}px, ${1 - boardShare}fr)` }}>
        <Board ref={board} tools={tools} fitFirst={converted} initial={p.board as BoardData | null} onSave={saveBoard} onMakeTest={() => void boardToTest()} canMakeTest={!!u.shape} onError={notify} />
        <div className="right" ref={right} style={{ gridTemplateRows: `minmax(0, ${share}fr) minmax(0, ${1 - share}fr)` }}>
          <Divider upright label="Resize the board" share={boardShare} normal={BOARD_SHARE} box={split} resize={resizeBoard} />
          <section className="code" aria-label="Code">
            <div className="tabs">
              <div className="files">
                <Glide on=".tab.on" />
                <SolutionTabs list={solutions(p)} slot={slot} current={current} pick={s => { setJump(null); picked.current = ''; setSlot(s) }} add={addSolution} rename={renameSolution} remove={s => void removeSolution(s)}>
                  {slots.map(s => <button key={s} className={`tab${slot === s ? ' on' : ''}`} aria-pressed={slot === s} onClick={() => { setJump(null); picked.current = ''; setSlot(s) }}>{NAMES[s]}</button>)}
                </SolutionTabs>
              </div>
              <div className="tools">
                <button className="tab act" title={`Tidy up the spaces and indentation${keyOf(hot, 'format') ? ` (${caps(keyOf(hot, 'format')).join('+')})` : ''}`} onClick={() => { if (editor.current) runCommand(editor.current, 'format', lang) }}>Format</button>
                <button className="tab act" title="Ready-made code, and your own" onClick={() => setLibrary({})}>Library</button>
                {lang === 'cpp' && <button className="tab act" title="The C++ standard library: what each part does and costs, ready to insert" onClick={() => setStl({})}>STL</button>}
                <button className="tab act" title="Open this problem's folder in VS Code" onClick={() => void openInVSCode()}>VS Code</button>
                <select aria-label="Language" title={tools.find(t => t.id === (p.toolchain[slot] || p.toolchain.solution))?.label} value={p.toolchain[slot] || p.toolchain.solution} onChange={e => setTool(e.target.value)}>{tools.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
              </div>
            </div>
            <Editor key={`${slot}:${lang}:${rev}`} lang={lang} initial={text} onChange={setCode} onRun={() => void run()} lively jump={jump?.slot === slot ? jump : null} put={put?.slot === slot ? put : null} picked={picked} caret={caret} held={editor} />
          </section>
          <section className="bottom" aria-label="Statement and tests">
            <Divider label="Resize code and statement" share={share} normal={SHARE} box={right} resize={resize} />
            <Tests tests={p.tests} results={results} now={busy ? now : null} selected={selected} select={t => { setSelected(t); setView('test') }} save={saveTest} add={() => void newTest({ input: '', output: '' })} remove={t => void removeTest(t)}
              show={(t, keep, at) => showInput(t.input, { keep, at, label: `Test ${p.tests.indexOf(t) + 1}` })} cases={t => caseCounts.get(t.id) ?? 1} fill={t => void fill(t)} presets={gens} onPreset={g => void usePreset(g)} canFill={!!code('brute').trim()} busy={!!busy} custom={p.checker === 'custom'} onCustom={() => setChecker('custom')}
              onStep={canStep ? stepThrough : undefined} onDebug={debuggable && langFor(slot === 'brute' ? 'brute' : 'solution') === 'cpp' ? t => void debugRun(t) : undefined} onLine={line => { setSlot(ranWith); setJump({ line, slot: ranWith }) }} ownGenerator={p.inputs === 'custom'} onOwnGenerator={() => setInputs('custom')} onMake={n => void makeTest(n)}
              lead={<>
                <button className={`tab${pane === 'statement' ? ' on' : ''}`} aria-pressed={pane === 'statement'} onClick={() => setView('statement')}>Statement</button>
                {warnings && <button className={`tab${pane === 'warnings' ? ' on' : ''}`} aria-pressed={pane === 'warnings'} data-v="warn" onClick={() => setView('warnings')}>Warnings</button>}
                {(log || stressing) && <button className={`tab${pane === 'result' ? ' on' : ''}`} aria-pressed={pane === 'result'} onClick={() => setView('result')}>{log ? (log.fine ? 'Debug run' : 'Error') : 'Stress test'}</button>}
              </>}
              summary={ran > 0 && <span className="quiet" role="status">{solutions(p).length > 1 && `${nameOf(ranWith)}: `}{passed} of {p.tests.filter(t => t.output.trim()).length} passed{peak && <span title="The slowest test, and the most memory any test used"> · {peak}</span>}</span>}>
              {pane === 'statement' ? <StatementView text={p.statement} onPaste={(h, t) => void pasteStatement(h, t)} />
                : pane === 'result' && log ? <div className="log"><div className="row"><strong className={log.fine ? 'good' : 'bad'}>{log.title}</strong><span className="grow" /><button onClick={() => { setLog(null); setView('test') }}>Close</button></div><pre>{log.text}</pre></div>
                : pane === 'warnings' && warnings ? <div className="log"><div className="row"><strong>{nameOf(warnings.slot)} compiles, with warnings</strong><span className="grow" /><button onClick={() => { setWarnings(null); setView('test') }}>Close</button></div><pre>{warnings.text}</pre></div>
                : pane === 'result' && stressing ? <StressView s={stressing} custom={p.checker === 'custom'} onClose={() => { setStressing(null); setView('test') }} onShow={() => showInput(stressing.failure!.input, { label: 'Failing input' })}
                  onSave={() => { const f = stressing.failure!; setStressing(null); void newTest({ input: f.input, output: f.expected, note: 'From stress testing' }) }} />
                : null}
            </Tests>
          </section>
        </div>
      </div>
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
      {stl && <Stl start={stl.start} vars={varsIn(text)} insert={insertEntry} onClose={() => setStl(null)} />}
      {library && <Library lang={lang} into={{ lang, insert: insertSnippet }} start={library.start} onClose={() => setLibrary(null)} />}
    </div>
  )
}
