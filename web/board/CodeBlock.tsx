import { useEffect, useRef, useState } from 'react'
import type { ScratchResult, Toolchain } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Editor } from '../Editor.tsx'
import { TEMPLATES } from '../templates.ts'
import { Icon } from '../icons.tsx'
import type { CodeObj } from './model.ts'
import { drag } from './objects.tsx'
import type { Tool } from './objects.tsx'

/** The saved compiler if it's installed here, otherwise the closest one that is. */
export const pickTool = (tools: Toolchain[] | null, id: string | null, lang?: string) =>
  tools?.find(t => t.id === id) ?? tools?.find(t => t.lang === lang) ?? tools?.[0]

export function CodeBlock({ o, tools, tool, zoom, change, commit, remove, select }: {
  o: CodeObj; tools: Toolchain[] | null; tool: Tool; zoom: number; change: (o: CodeObj, transient?: boolean) => void; commit: () => void; remove: () => void; select: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ScratchResult | null>(null)
  const tc = pickTool(tools, o.toolchain, o.lang)
  const lang = tc?.lang ?? o.lang
  const code = o.codes[lang] ?? TEMPLATES[lang]
  // The editor owns its text while you type. It's only rebuilt when undo changes the text underneath it.
  const typed = useRef(code)
  const [rev, setRev] = useState(0)
  useEffect(() => { if (typed.current !== code) { typed.current = code; setRev(r => r + 1) } }, [code])
  const now = useRef(o)
  now.current = o

  const run = async () => {
    if (!tc || busy) return
    setBusy(true)
    try { setResult(await api<ScratchResult>('POST', 'scratch', { toolchain: tc.id, code: typed.current, input: now.current.input })) } catch (e) {
      setResult({ ok: false, output: '', error: (e as Error).message, ms: null })
    } finally { setBusy(false) }
  }
  const hold = (e: React.PointerEvent) => { if (tool === 'select' && e.button === 0) { e.stopPropagation(); if (!e.currentTarget.contains(document.activeElement)) select() } }
  const out = result?.output ?? ''
  return (
    <div className="code-block" style={{ width: o.w, height: o.h }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commit() }}>
      <div className="code-head">
        <select aria-label="Language" value={tc?.id ?? ''} disabled={!tools?.length} onPointerDown={e => e.stopPropagation()}
          onChange={e => { const t = tools!.find(x => x.id === e.target.value)!; localStorage.setItem('toolchain', t.id); setResult(null); commit(); change({ ...now.current, toolchain: t.id, lang: t.lang }) }}>
          {tc ? tools!.map(t => <option key={t.id} value={t.id}>{t.label}</option>) : <option value="">{tools ? 'No compilers found' : 'Looking for compilers…'}</option>}
        </select>
        <span className="grow" />
        <button className="primary" disabled={!tc || busy} title="Ctrl+Enter" onPointerDown={e => e.stopPropagation()} onClick={() => void run()}><Icon name="play" size={14} />{busy ? 'Running' : 'Run'}</button>
        <button className="plain" aria-label="Delete code" title="Delete" onPointerDown={e => e.stopPropagation()} onClick={remove}><Icon name="trash" size={15} /></button>
      </div>
      <div className="code-body" onPointerDown={hold}>
        <Editor key={`${lang}:${rev}`} lang={lang} initial={code} onRun={() => void run()}
          onChange={text => { typed.current = text; change({ ...now.current, lang, codes: { ...now.current.codes, [lang]: text } }, true) }} />
      </div>
      <div className="code-io" onPointerDown={hold}>
        <label>Input<textarea spellCheck={false} value={o.input} onChange={e => change({ ...o, input: e.target.value }, true)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() } }} /></label>
        <div className="code-out" role="status">
          <span>Output{result?.ms != null && ` · ${result.ms} ms`}</span>
          <pre tabIndex={0} className={result ? '' : 'quiet'}>
            {result ? <>{out.slice(0, 20_000)}{out.length > 20_000 && '\n… (cut)'}{result.error && <b className={result.ok ? 'quiet' : 'bad'}>{out && '\n'}{result.error}</b>}{!out && !result.error && <span className="quiet">Finished without printing anything.</span>}</> : busy ? 'Running…' : 'Press Run'}
          </pre>
        </div>
      </div>
      <div className="code-size" title="Drag to resize" onPointerDown={e => {
        if (tool !== 'select') return
        e.stopPropagation()
        const { w, h } = o
        drag(e, zoom, (dx, dy) => change({ ...now.current, w: Math.round(Math.max(340, w + dx)), h: Math.round(Math.max(260, h + dy)) }, true), moved => { if (moved) commit() })
      }} />
    </div>
  )
}
