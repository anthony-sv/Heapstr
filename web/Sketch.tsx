import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Meta, Problem, Toolchain } from '../shared/types.ts'
import { api, Saver } from './api.ts'
import { Board } from './board/Board.tsx'
import type { BoardHandle } from './board/Board.tsx'
import type { BoardData } from './board/model.ts'
import { LAB } from './common.ts'
import { Icon } from './icons.tsx'
import { Library } from './Library.tsx'
import { openActions, Palette } from './Palette.tsx'
import type { Action } from './Palette.tsx'

/** Just the whiteboard: no tests or statement, and code only if you add a block. */
export function Sketch({ initial, tools, problems, onLeave, onConvert, remove, onError }: {
  initial: Problem; tools: Toolchain[] | null; problems: Meta[]; onLeave: (saved: Promise<unknown>) => void; onConvert: () => void; remove: (id: string, name: string) => void; onError: (text: string) => void
}) {
  const [name, setName] = useState(initial.name)
  const [palette, setPalette] = useState(false)
  const [library, setLibrary] = useState(false)
  const board = useRef<BoardHandle>(null)
  const saver = useMemo(() => new Saver(), [])
  saver.onError = e => onError(`Not saved: ${e.message}`)
  const path = `problems/${initial.id}`
  const save = useCallback((b: BoardData) => saver.queue('board', () => api('PUT', `${path}/board`, b), 600), [])

  useEffect(() => { document.title = `${name || 'Board'} · Heapstr` }, [name])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true) } }
    const flush = () => { void saver.flush() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', flush)
      window.removeEventListener('pagehide', flush)
      onLeave(saver.flush().then(() => api('POST', `${path}/discard`)).catch(() => { /* already gone */ }))
    }
  }, [])

  const convert = async () => {
    try { await saver.flush(); await api('PATCH', path, { kind: 'problem' }); onConvert() } catch (e) { onError((e as Error).message) }
  }
  const actions: Action[] = [
    { group: 'Board', icon: 'calculator', label: 'Open the calculator', run: () => board.current?.openCalculator() },
    { group: 'Board', icon: 'library', label: 'Open the library', run: () => setLibrary(true) },
    { group: 'Board', icon: 'code', label: 'Turn into a problem', run: () => void convert() },
    { group: 'Board', icon: 'trash', label: 'Delete this board', run: () => void saver.flush().then(() => { location.hash = LAB; remove(initial.id, name || 'Untitled') }) },
    ...openActions(problems, initial.id),
  ]
  return (
    <div className="app">
      <header className="top sketch-top">
        <a href={`#${LAB}`} className="brand" aria-label="CP Lab"><img src="/logo.svg" alt="" width={24} height={24} /></a>
        <input className="title" aria-label="Board name" value={name} size={Math.max(8, name.length)}
          onChange={e => { const v = e.target.value; setName(v); saver.queue('name', () => api('PATCH', path, { name: v })) }} />
        <span className="grow" />
        <button className="search" onClick={() => setPalette(true)}><Icon name="search" size={15} />Commands and calculator<kbd>Ctrl K</kbd></button>
        <button title="Adds code, tests and a statement. The board stays as it is." onClick={() => void convert()}>Turn into a problem</button>
      </header>
      <div className="sketch"><Board ref={board} tools={tools} initial={initial.board as BoardData | null} onSave={save} onMakeTest={() => {}} canMakeTest={false} onError={onError} /></div>
      {palette && <Palette actions={actions} onClose={() => setPalette(false)} />}
      {library && <Library lang="cpp" onClose={() => setLibrary(false)} />}
    </div>
  )
}
