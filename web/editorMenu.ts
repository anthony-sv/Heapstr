import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { definitionAt } from '../shared/define.ts'
import { extractVariable, notLines, trimmed } from '../shared/extract.ts'
import { keyOf } from '../shared/keys.ts'
import type { CommandId } from '../shared/keys.ts'
import type { Lang } from '../shared/types.ts'
import { copyAt, keepCopy, makeReference } from './copies.ts'
import { runCommand, say } from './editorCommands.ts'
import { editorKeys } from './editorKeys.ts'
import { PATHS } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { caps } from './KeySettings.tsx'

// The menu of a right click in the code. Shift and a right click opens the browser's own.

type Item = { label: string; icon: IconName; run: () => void; key?: string; off?: string; apart?: boolean }
let shut: (() => void) | null = null

async function clip(view: EditorView, what: 'cut' | 'copy' | 'paste') {
  view.focus()
  try {
    if (what === 'paste') {
      const text = (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n')
      if (text) view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.paste', scrollIntoView: true })
      return
    }
    const { state } = view, { main } = state.selection
    await navigator.clipboard.writeText(state.selection.ranges.map(r => state.sliceDoc(r.from, r.to)).join('\n'))
    if (what === 'cut' && !main.empty && view.state === state) view.dispatch(state.replaceSelection(''), { userEvent: 'delete.cut' })
  } catch { say(view, `The browser didn't allow that. Press ${caps(what === 'paste' ? 'Mod-v' : what === 'cut' ? 'Mod-x' : 'Mod-c').join('+')}.`) }
}

function items(view: EditorView, lang: Lang): Item[] {
  const { state } = view, { main } = state.selection, some = !main.empty, write = !state.readOnly, code = state.doc.toString()
  const cmd = (id: CommandId, label: string, icon: IconName, more: Partial<Item> = {}): Item => ({ label, icon, key: keyOf(editorKeys(), id), run: () => { runCommand(view, id, lang) }, ...more })
  // What can't be done here is greyed out, and says why. With more than one word selected it isn't about a name.
  const { from, to } = trimmed(code, main.from, main.to), d = !some || /^\w+$/.test(code.slice(from, to)) ? definitionAt(code, lang, from) : null
  const word = !d ? 'Click on a name first' : d.target ? undefined : `${d.word} isn't defined in this file`
  const pulled = some ? extractVariable(code, lang, from, to) : { error: 'Select an expression first' }
  const copied = write ? copyAt(state, main.head) : null
  return [
    ...(copied ? [...(copied.copy.fix ? [{ label: copied.copy.fix.label, icon: 'check', run: () => makeReference(view, copied) } satisfies Item] : []), { label: 'Keep the copy', icon: 'copy', run: () => keepCopy(view, copied) } satisfies Item] : []),
    cmd('definition', 'Go to definition', 'arrow', { apart: !!copied, off: word ?? (d?.here ? 'This is the definition' : undefined) }),
    ...(write ? [
      cmd('rename', 'Rename', 'text', { off: word }),
      cmd('extractVariable', 'Extract to a variable', 'braces', { apart: true, off: 'error' in pulled ? pulled.error : undefined }),
      ...(lang === 'cpp' ? [cmd('extractFunction', 'Extract to a function', 'code', { off: notLines(code, from, to) ?? undefined })] : []),
    ] : []),
    ...(write ? [{ label: 'Cut', icon: 'erase', key: 'Mod-x', run: () => void clip(view, 'cut'), apart: true, off: some ? undefined : 'Nothing is selected' } satisfies Item] : []),
    { label: 'Copy', icon: 'copy', key: 'Mod-c', run: () => void clip(view, 'copy'), apart: !write, off: some ? undefined : 'Nothing is selected' },
    ...(write ? [{ label: 'Paste', icon: 'clipboard', key: 'Mod-v', run: () => void clip(view, 'paste') } satisfies Item, cmd('comment', 'Comment', 'string', { apart: true }), cmd('format', 'Format the code', 'rows')] : []),
  ]
}

function open(view: EditorView, lang: Lang, x: number, y: number) {
  shut?.()
  const menu = document.createElement('div')
  menu.className = 'menu context code-menu'
  menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Code')
  const gone = new AbortController()
  const done = (back: boolean) => { gone.abort(); menu.remove(); shut = null; if (back) view.focus() }
  shut = () => done(false)
  for (const i of items(view, lang)) {
    const b = document.createElement('button'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
    p.setAttribute('d', PATHS[i.icon]); svg.append(p)
    b.type = 'button'; b.setAttribute('role', 'menuitem'); b.classList.toggle('apart', !!i.apart)
    const text = document.createElement('span'), key = document.createElement('span')
    text.textContent = i.label; key.className = 'code-menu-key'; key.textContent = i.key ? caps(i.key).join('+') : ''
    b.append(svg, text, key)
    // It stays in reach of the keyboard, with the reason.
    if (i.off) { b.setAttribute('aria-disabled', 'true'); b.title = i.off }
    b.addEventListener('mousedown', e => e.preventDefault())
    b.addEventListener('click', () => { if (i.off) return; done(true); i.run() })
    menu.append(b)
  }
  menu.addEventListener('contextmenu', e => e.preventDefault())
  menu.addEventListener('keydown', e => {
    const all = [...menu.querySelectorAll('button')], at = all.indexOf(document.activeElement as HTMLButtonElement), to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 } as Record<string, number>)[e.key]
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(true) }
    if (to !== undefined) { e.preventDefault(); all.at(to % all.length)?.focus() }
  })
  const { signal } = gone
  document.addEventListener('pointerdown', e => { if (!menu.contains(e.target as Node)) done(false) }, { capture: true, signal })
  for (const e of ['blur', 'resize'] as const) window.addEventListener(e, () => done(false), { signal })
  // The event of a scroll that ended before the click can still be on its way.
  const { scrollTop, scrollLeft } = view.scrollDOM
  view.scrollDOM.addEventListener('scroll', () => { if (view.scrollDOM.scrollTop !== scrollTop || view.scrollDOM.scrollLeft !== scrollLeft) done(false) }, { signal })
  document.body.append(menu)
  menu.style.left = `${Math.max(4, x + menu.offsetWidth > innerWidth - 4 ? x - menu.offsetWidth : x)}px`
  menu.style.top = `${Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 6))}px`
  const first = menu.querySelector<HTMLElement>('button:not([aria-disabled])')
  first?.focus({ preventScroll: true })
}

export const codeMenu = (lang: Lang): Extension => EditorView.domEventHandlers({
  contextmenu(e, view) {
    if (e.shiftKey && e.button === 2) return false
    e.preventDefault()
    const key = e.button !== 2 || (!e.clientX && !e.clientY), { main } = view.state.selection
    // The keyboard's menu key opens it at the cursor.
    if (key) { const at = view.coordsAtPos(main.head); open(view, lang, at?.left ?? 100, (at?.bottom ?? 100) + 4); return true }
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false)
    // A click in the selection keeps it; anywhere else moves the cursor there.
    if (main.empty || pos < main.from || pos > main.to) view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' })
    open(view, lang, e.clientX, e.clientY)
    return true
  },
})
