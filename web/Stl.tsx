import { useEffect, useMemo, useRef, useState } from 'react'
import { entryOf, formsOf, searchStl, STL_GROUPS } from '../shared/stl.ts'
import type { Entry, Form, Vars } from '../shared/stl.ts'
import { colored } from './cppHelp.ts'
import { cppStd } from './cppStd.ts'

/** C++ in colour. */
function Cpp({ code, out }: { code: string; out?: string }) {
  const host = useRef<HTMLElement>(null)
  useEffect(() => { const h = host.current!; h.replaceChildren(); colored(code, h) }, [code])
  return out === undefined ? <code ref={host} /> : <pre className="stl-example"><code ref={host} /><span>→ {out}</span></pre>
}

/** The standard library as contests use it: look something up, and put it in your code. */
export function Stl({ start, vars, insert, onClose }: { /** the entry to open on */ start?: string; vars: Vars; insert: (e: Entry, f: Pick<Form, 'code' | 'res'>) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(start && entryOf(start) ? start : '')
  const [copied, setCopied] = useState('')
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null)
  useEffect(() => { const d = dialog.current!; d.showModal(); return () => d.close() }, [])
  const std = cppStd()
  const found = useMemo(() => searchStl(q).filter(e => formsOf(e, std).length), [q])
  const now = found.find(e => e.name === at) ?? found[0], forms = now ? formsOf(now, std, vars) : []
  // While searching, the best answer comes first, whatever group it is in.
  const groups = useMemo(() => (q.trim() ? [['Best first', found] as const] : STL_GROUPS.map(g => [g, found.filter(e => e.group === g)] as const).filter(g => g[1].length)), [found])
  useEffect(() => { list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [now])
  const step = (d: number) => { const all = groups.flatMap(g => g[1]), next = all[Math.max(0, Math.min(all.length - 1, all.indexOf(now!) + d))]; if (next) setAt(next.name) }
  const put = (f?: Pick<Form, 'code' | 'res'>) => { if (now && f) { onClose(); insert(now, f) } }
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => { setCopied(text); setTimeout(() => setCopied(''), 1500) }, () => { /* the code can still be selected */ })
  const line = (f: Pick<Form, 'code' | 'res'>, label: string, main: boolean) => (
    <div className="stl-form" key={f.code}>
      {label && <span className="stl-label">{label}</span>}
      <Cpp code={f.code} />
      <button onClick={() => copy(f.code)}>{copied === f.code ? 'Copied' : 'Copy'}</button>
      <button className={main ? 'primary' : ''} onClick={() => put(f)}>Insert</button>
    </div>
  )
  return (
    <dialog ref={dialog} className="library stl" aria-label="STL sheet" onClose={onClose} onClick={e => e.target === dialog.current && onClose()}>
      <div className="lib-side">
        <input autoFocus value={q} placeholder="A name, or what you want to do" aria-label="Search the STL sheet" spellCheck={false} onChange={e => { setQ(e.target.value); setAt('') }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
            if (e.key === 'Enter') { e.preventDefault(); put(forms[0]) }
          }} />
        <div className="lib-list" ref={list}>
          {groups.map(([g, items]) => <section key={g}><h3>{g}</h3>{items.map(e => <button key={e.name} className={/^[a-z_]/.test(e.name) && !e.name.includes(' ') ? 'stl-name' : ''} aria-current={e === now} onClick={() => setAt(e.name)} onDoubleClick={() => put(formsOf(e, std, vars)[0])}>{e.name}</button>)}</section>)}
          {!found.length && <p className="quiet">Nothing matches. Try what you want to do, like “first greater than x” or “remove duplicates”.</p>}
        </div>
        <p className="stl-foot quiet">For C++{std}, as set in Settings.</p>
      </div>
      <div className="lib-main stl-main">
        {now ? <>
          <div className="row"><h2 className={now.name.includes(' ') ? '' : 'stl-name'}>{now.name}</h2><span className="stl-cost">{now.cost}</span></div>
          <p>{now.about}</p>
          <div className="stl-forms">{forms.map((f, i) => line(f, f.label, i === 0))}{now.more?.map(([code, what]) => line({ code }, what, false))}</div>
          {now.trap && <p className="stl-trap"><b>Careful:</b> {now.trap}</p>}
          <div><h3>Example</h3><Cpp code={now.ex} out={now.out} /></div>
          {now.members && <div>
            <h3>What it can do</h3>
            <table className="stl-members"><tbody>{now.members.filter(m => Number(m[3] ?? 17) <= Number(std)).map(m => (
              <tr key={m[0]}><td><button title="Insert it" onClick={() => put({ code: m[0] })}><Cpp code={m[0]} /></button></td><td>{m[1]}</td><td>{m[2]}</td></tr>
            ))}</tbody></table>
            {now.members.some(m => m[1].includes('*')) && <p className="quiet">* on average: now and then one takes longer.</p>}
          </div>}
          {now.breaks && <p className="quiet"><b>Iterators and references that stop being good:</b> {now.breaks}</p>}
        </> : <p className="quiet">Nothing to show.</p>}
        <button className="lib-close" aria-label="Close" title="Close" onClick={onClose}>×</button>
      </div>
    </dialog>
  )
}
