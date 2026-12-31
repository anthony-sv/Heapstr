import { useEffect, useRef, useState } from 'react'
import { settle } from '../../shared/lesson.ts'
import { withHints } from '../../shared/hints.ts'
import type { RunLang, Trace } from '../../shared/lesson.ts'
import type { ScratchResult, Toolchain } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Editor } from '../Editor.tsx'
import { TEMPLATES } from '../templates.ts'
import { Icon } from '../icons.tsx'
import { clear, describe, isDrawn, toInput, toObjs } from './fromTrace.ts'
import type { Drawn } from './fromTrace.ts'
import type { CodeObj, Obj } from './model.ts'
import { placeGraphs } from '../learn/draw.ts'
import type { Places } from '../learn/draw.ts'
import { Recorder } from './Recorder.tsx'
import { drag } from './objects.tsx'
import type { Tool } from './objects.tsx'

/** The saved compiler if it's installed here, otherwise the closest one that is. */
export const pickTool = (tools: Toolchain[] | null, id: string | null, lang?: string) =>
  tools?.find(t => t.id === id) ?? tools?.find(t => t.lang === lang) ?? tools?.[0]

/** A recording needs room for the drawing beside the code. It only lasts until you go back to editing, so it is never saved. */
const ROOM = { w: 780, h: 480 }
const PLAIN = (error: string): ScratchResult => ({ ok: true, output: '', error, ms: null })

/** Languages whose runs can be recorded. */
export const RECORDS = (lang: string): lang is RunLang => lang === 'python' || lang === 'cpp' || lang === 'csharp'

export function CodeBlock({ o, objs, picked, put, tools, tool, zoom, change, commit, remove, select, start, started }: {
  o: CodeObj; /** everything on the board */ objs: Obj[]; /** id of what is selected */ picked: string | null; put: (made: Obj[]) => void; tools: Toolchain[] | null; tool: Tool; zoom: number; change: (o: CodeObj, transient?: boolean) => void; commit: () => void; remove: () => void; select: () => void; /** record at once; a new number asks again */ start?: number; started?: () => void
}) {
  const [busy, setBusy] = useState<'run' | 'trace' | null>(null)
  const [result, setResult] = useState<ScratchResult | null>(null)
  const tc = pickTool(tools, o.toolchain, o.lang)
  const lang = tc?.lang ?? o.lang
  const code = o.codes[lang] ?? TEMPLATES[lang]
  // The editor owns its text while you type. It's only rebuilt when undo changes the text underneath it.
  const typed = useRef(code)
  const [rev, setRev] = useState(0)
  useEffect(() => { if (typed.current !== code) { typed.current = code; setRev(r => r + 1) } }, [code])
  const now = useRef(o), around = useRef(objs)
  now.current = o
  around.current = objs

  const run = async () => {
    if (!tc || busy) return
    setBusy('run')
    try { setResult(await api<ScratchResult>('POST', 'scratch', { toolchain: tc.id, code: typed.current, input: now.current.input })) } catch (e) {
      setResult({ ok: false, output: '', error: (e as Error).message, ms: null })
    } finally { setBusy(null) }
  }

  const [rec, setRec] = useState<{ trace: Trace; places: Places; code: string; lang: RunLang; input: string } | null>(null)
  // Coming back from a recording puts the cursor in the code, so typing and the mouse wheel work there at once.
  const back = useRef(false)
  const edit = () => { back.current = true; setRec(null) }
  const [room, setRoom] = useState(ROOM)
  const [choosing, setChoosing] = useState(false)
  // Undo can change the code under a recording, which then no longer fits it.
  const live = rec && rec.lang === lang && rec.code === code && rec.input === o.input ? rec : null
  const shown = live ? { w: Math.max(o.w, room.w), h: Math.max(o.h, room.h) } : { w: o.w, h: o.h }
  const record = async () => {
    if (busy) return
    if (!RECORDS(lang)) return setResult(PLAIN('Stepping through works for C++, Python and C#. Pick one of them in the list above to use it.'))
    const job = { lang, toolchain: tc?.id, code: typed.current, input: now.current.input }
    if (!job.code.trim()) return setResult(PLAIN('Write some code first.'))
    setBusy('trace'); setResult(null)
    try {
      const trace = settle(withHints(await api<Trace>('POST', 'trace', job), job.code))
      if (job.code !== typed.current || job.input !== now.current.input) setResult(PLAIN('The code changed while it was being recorded. Press Step through again.'))
      else { commit(); setRoom(ROOM); back.current = false; setRec({ trace, places: placeGraphs(trace, around.current.filter(q => q.type === 'graph')), ...job }) }
    } catch (e) { setResult({ ok: false, output: '', error: (e as Error).message, ms: null }) } finally { setBusy(null) }
  }
  useEffect(() => { if (start) { started?.(); void record() } }, [start])
  const drawings = objs.filter(isDrawn)
  const fill = (d: Drawn) => { setChoosing(false); commit(); change({ ...now.current, input: toInput(d) }) }
  const fromDrawing = () => {
    const d = drawings.find(q => q.id === picked) ?? (drawings.length === 1 ? drawings[0] : undefined)
    if (d) fill(d); else setChoosing(!choosing)
  }
  const still = (e: React.PointerEvent) => e.stopPropagation()
  const hold = (e: React.PointerEvent) => { if (tool === 'select' && e.button === 0) { e.stopPropagation(); if (!e.currentTarget.contains(document.activeElement)) select() } }
  const out = result?.output ?? ''
  return (
    <div className={`code-block${live ? ' recording' : ''}`} style={{ width: shown.w, height: shown.h }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commit() }}>
      <div className="code-head">
        <select aria-label="Language" value={tc?.id ?? ''} disabled={!tools?.length} onPointerDown={e => e.stopPropagation()}
          onChange={e => { const t = tools!.find(x => x.id === e.target.value)!; localStorage.setItem('toolchain', t.id); setResult(null); commit(); change({ ...now.current, toolchain: t.id, lang: t.lang }) }}>
          {tc ? tools!.map(t => <option key={t.id} value={t.id}>{t.label}</option>) : <option value="">{tools ? 'No compilers found' : 'Looking for compilers…'}</option>}
        </select>
        <span className="grow" />
        {live ? <button onPointerDown={still} onClick={edit} title="Escape">Edit code</button> : <>
        <button disabled={!tc || !!busy} aria-disabled={!RECORDS(lang)} title={RECORDS(lang) ? 'Record a run and watch the variables change' : 'Works for C++, Python and C#'} onPointerDown={still} onClick={() => void record()}>{busy === 'trace' ? 'Recording' : 'Step through'}</button>
        <button className="primary" disabled={!tc || !!busy} title="Ctrl+Enter" onPointerDown={e => e.stopPropagation()} onClick={() => void run()}><Icon name="play" size={14} />{busy === 'run' ? 'Running' : 'Run'}</button></>}
        <button className="plain" aria-label="Delete code" title="Delete" onPointerDown={e => e.stopPropagation()} onClick={remove}><Icon name="trash" size={15} /></button>
      </div>
      {live ? <div className="rec-hold" style={{ display: 'contents' }} onPointerDown={hold}><Recorder trace={live.trace} places={live.places} code={live.code} lang={live.lang} input={live.input} onClose={edit}
        onPut={f => {
          const { objs: made, skipped } = toObjs(live.trace, f.after, f.changed, live.places, { x: Math.round(o.x + shown.w + 100), y: o.y + 10 })
          if (made.length) put(clear(made, objs))
          return skipped.length ? `${skipped.join(', ')} ${skipped.length > 1 ? 'are' : 'is'} too big to draw` : made.length ? 'Added' : 'Nothing to add'
        }} /></div> : <>
      <div className="code-body" onPointerDown={hold}>
        <Editor key={`${lang}:${rev}`} lang={lang} initial={code} lively focus={back.current} onRun={() => void run()}
          onChange={text => { typed.current = text; change({ ...now.current, lang, codes: { ...now.current.codes, [lang]: text } }, true) }} />
      </div>
      <div className="code-io" onPointerDown={hold}>
        <div>
          <div className="io-head">Input{drawings.length > 0 && <span className="io-from" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setChoosing(false) }}>
            <button className="link" aria-expanded={drawings.length > 1 ? choosing : undefined} title="Write what you drew as input: the size, then the values, edges or rows" onPointerDown={still} onClick={fromDrawing}>From drawing</button>
            {choosing && <div className="menu" onPointerDown={still}>{drawings.map(d => <button key={d.id} onClick={() => fill(d)}>{describe(d)}</button>)}</div>}
          </span>}</div>
          <textarea aria-label="Input" spellCheck={false} value={o.input} onChange={e => change({ ...o, input: e.target.value }, true)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() } }} />
        </div>
        <div className="code-out" role="status">
          <span>Output{result?.ms != null && ` · ${result.ms} ms`}</span>
          <pre tabIndex={0} className={result ? '' : 'quiet'}>
            {result ? <>{out.slice(0, 20_000)}{out.length > 20_000 && '\n… (cut)'}{result.error && <b className={result.ok ? 'quiet' : 'bad'}>{out && '\n'}{result.error}</b>}{!out && !result.error && <span className="quiet">Finished without printing anything.</span>}</> : busy === 'run' ? 'Running…' : busy ? 'Recording…' : 'Press Run'}
          </pre>
        </div>
      </div>
      </>}
      <div className="code-size" title="Drag to resize" onPointerDown={e => {
        if (tool !== 'select') return
        e.stopPropagation()
        const { w, h } = shown
        if (live) return drag(e, zoom, (dx, dy) => setRoom({ w: Math.round(Math.max(ROOM.w, w + dx)), h: Math.round(Math.max(ROOM.h, h + dy)) }), () => {})
        drag(e, zoom, (dx, dy) => change({ ...now.current, w: Math.round(Math.max(340, w + dx)), h: Math.round(Math.max(260, h + dy)) }, true), moved => { if (moved) commit() })
      }} />
    </div>
  )
}
