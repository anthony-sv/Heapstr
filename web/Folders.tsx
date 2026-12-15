import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Preview } from '../shared/preview.ts'
import type { Folder } from '../shared/types.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { Thumb } from './Thumb.tsx'

/** What a card carries while it is dragged, so folders know it is one of ours and not a file. */
export const DRAG = 'application/x-heapstr-item'
/** The same for a folder being dragged into another. */
export const DRAG_FOLDER = 'application/x-heapstr-folder'
export const dragged = (d: DataTransfer) => d.types.includes(DRAG) || d.types.includes(DRAG_FOLDER)
/** What was dropped: a problem, board or lesson, or a folder. */
export const dropped = (d: DataTransfer): { folder: boolean; id: string } | null => {
  const f = d.getData(DRAG_FOLDER), i = d.getData(DRAG)
  return f ? { folder: true, id: f } : i ? { folder: false, id: i } : null
}
/** One of the four small previews in a folder: something in it, or a folder inside it. */
export type Mini = { key: string; preview?: Preview; folder?: string }

export type MenuItem = { label: string; icon: IconName; run: () => void; /** a line above it */ apart?: boolean; danger?: boolean }

/** A right-click menu that stays on the screen, and works with the arrow keys. */
export function HomeMenu({ at, items, close }: { at: { x: number; y: number }; items: MenuItem[]; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  useLayoutEffect(() => {
    const el = box.current!
    setPos({ x: Math.min(at.x, innerWidth - el.offsetWidth - 8), y: Math.min(at.y, innerHeight - el.offsetHeight - 8) })
    el.querySelector('button')?.focus()
  }, [at])
  return (
    <div ref={box} className="menu context home-menu" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={e => e.preventDefault()}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close() }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll('button')]
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
      }}>
      {items.map(i => <button key={i.label} role="menuitem" className={`${i.apart ? 'apart' : ''}${i.danger ? ' danger' : ''}`} onClick={() => { close(); i.run() }}><Icon name={i.icon} size={16} />{i.label}</button>)}
    </div>
  )
}

/**
 * A folder: a pane of glass with a tab, and the first four things in it, as their usual previews.
 * Things dragged onto it go in; double-clicking the name renames it.
 */
export function FolderCard({ f, inside, count, editing, dropping, open, startRename, rename, onDrop, onDragOver, onDragLeave, onMenu }: {
  f: Folder; inside: Mini[]; count: number; editing: boolean; dropping: boolean
  open: () => void; startRename: () => void; /** null when it was left as it was */ rename: (name: string | null) => void
  onDrop: (what: { folder: boolean; id: string }) => void; onDragOver: () => void; onDragLeave: () => void; onMenu: (e: React.MouseEvent) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) input.current?.select() }, [editing])
  return (
    <li className={`folder${dropping ? ' drop' : ''}`} onContextMenu={onMenu}
      onDragOver={e => { if (dragged(e.dataTransfer)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; onDragOver() } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onDragLeave() }}
      onDrop={e => { const what = dropped(e.dataTransfer); if (!what) return; e.preventDefault(); e.stopPropagation(); if (what.id !== f.id) onDrop(what) }}>
      <button className="card" onClick={open} aria-label={`Open the folder ${f.name}, ${count} inside`} draggable={!editing}
        onDragStart={e => { e.dataTransfer.setData(DRAG_FOLDER, f.id); e.dataTransfer.effectAllowed = 'move' }}>
        <span className="folder-shape">
          <span className="folder-tab" />
          <span className="folder-body">
            {[0, 1, 2, 3].map(i => {
              const m = inside[i]
              if (!m) return <span key={i} className="mini empty" />
              return m.folder !== undefined
                ? <span key={m.key} className="mini sub" title={m.folder}><Icon name="folder" size={16} /><span>{m.folder}</span></span>
                : <span key={m.key} className="mini"><Thumb p={m.preview ?? null} /></span>
            })}
          </span>
        </span>
        {!editing && <strong><Icon name="folder" size={15} /><span onDoubleClick={e => { e.stopPropagation(); startRename() }}>{f.name}</span></strong>}
        {!editing && <small>{count === 0 ? 'Empty. Drag things here' : `${count} inside`}</small>}
      </button>
      {editing && (
        <input ref={input} className="folder-name" defaultValue={f.name} aria-label="Folder name" maxLength={60}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }}
          onBlur={e => rename(e.target.value.trim() || null)} />
      )}
    </li>
  )
}
