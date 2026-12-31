import { useRef, useState } from 'react'
import { badKey, COMMANDS, keyOf, rebind, tidyKey, WORDS } from '../shared/keys.ts'
import type { CommandId, EditorKeys, Expand } from '../shared/keys.ts'
import type { Lang } from '../shared/types.ts'
import { saveEditorKeys, useEditorKeys } from './editorKeys.ts'

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const SHOWN: Record<string, string> = { Mod: MAC ? '⌘' : 'Ctrl', Alt: MAC ? '⌥' : 'Alt', Meta: MAC ? '⌘' : 'Win', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ' ': 'Space' }
/** The caps of a key, such as Ctrl, Shift and K. */
export const caps = (key: string) => { const k = tidyKey(key) ?? key; return k.split(/-(?!$)/).map(p => SHOWN[p] ?? (p.length === 1 ? p.toUpperCase() : p)) }
export const Caps = ({ k }: { k: string }) => <span className="help-keys"><span>{caps(k).map((c, i) => <kbd key={i}>{c}</kbd>)}</span></span>

/** What was pressed, or null while only Ctrl, Alt or Shift is down. Letters and digits go by their place, since Alt changes what they type on a Mac. */
function pressed(e: React.KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(e.key)) return null
  const plain = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code), base = plain && (e.altKey || e.shiftKey || /^[a-z\d]$/i.test(e.key)) && (!plain[2] || !e.shiftKey || /^\d$/.test(e.key)) ? (plain[1]?.toLowerCase() ?? plain[2]!) : e.key.length === 1 ? e.key.toLowerCase() : e.key
  // A sign that Shift types already says so: Ctrl+: and not Ctrl+Shift+:
  const shift = e.shiftKey && !(base.length === 1 && !/[a-z\d]/.test(base))
  return tidyKey([...(MAC ? (e.metaKey ? ['Mod'] : e.ctrlKey ? ['Ctrl'] : []) : e.ctrlKey ? ['Mod'] : []), ...(e.altKey ? ['Alt'] : []), ...(shift ? ['Shift'] : []), base].join('-'))
}

/** The commands that match what was typed in the search. */
export const findCommands = (k: EditorKeys, words: string[]) => COMMANDS.filter(c => words.every(w => `code editor ${c.group} ${c.label} ${caps(keyOf(k, c.id)).join(' ')}`.toLowerCase().includes(w)))

/** The code editor's commands, each with a key that can be changed. */
export function EditorHotkeys({ words }: { words: string[] }) {
  const k = useEditorKeys()
  const [on, setOn] = useState<CommandId | null>(null)
  const [said, setSaid] = useState('')
  const change = (id: CommandId, key: string | null) => {
    const r = rebind(k, id, key)
    setOn(null)
    setSaid(r.from ? `"${r.from}" had that key, and has none now.` : '')
    saveEditorKeys(r.keys).catch(e => setSaid((e as Error).message))
  }
  const rows = findCommands(k, words)
  if (!rows.length) return null
  return (
    <section className="hot">
      <div className="hot-head"><h3>Code editor</h3><span className="quiet" role="status">{said || (on ? 'Press the keys you want. Backspace for none, Esc to leave it.' : 'Click a key to change it.')}</span>
        {Object.keys(k.keys).length > 0 && <button onClick={() => { setSaid(''); saveEditorKeys({ ...k, keys: {} }).catch(e => setSaid((e as Error).message)) }}>Reset all</button>}</div>
      <div className="hot-rows">{rows.map(c => {
        const key = keyOf(k, c.id), own = k.keys[c.id] !== undefined
        return (
          <div key={c.id}>
            <span>{c.label}</span>
            {own && <button className="hot-reset" title={`Back to ${caps(c.key).join(' ')}`} aria-label={`${c.label}: back to ${caps(c.key).join(' ')}`} onClick={() => change(c.id, null)}>Reset</button>}
            <button className={`hot-key${on === c.id ? ' on' : ''}`} aria-label={`${c.label}: ${key ? caps(key).join(' ') : 'no key'}. Change it`} onClick={() => { setOn(c.id); setSaid('') }} onBlur={() => setOn(o => (o === c.id ? null : o))}
              onKeyDown={e => {
                if (on !== c.id) return
                e.preventDefault(); e.stopPropagation()
                if (e.key === 'Escape') return setOn(null)
                if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey) return change(c.id, '')
                const p = pressed(e), bad = p && badKey(p)
                if (bad) setSaid(bad); else if (p) change(c.id, p)
              }}>{on === c.id ? 'Press keys' : key ? <Caps k={key} /> : <span className="quiet">None</span>}</button>
          </div>
        )
      })}</div>
    </section>
  )
}

const LANGS: [Expand['lang'], string][] = [['cpp', 'C++'], ['python', 'Python'], ['csharp', 'C#'], ['java', 'Java'], ['all', 'Every language']]

/** The snippets: words Tab turns into code, one language at a time. `start` is code to make a new one from. */
export function Snippets({ start }: { start?: { lang: Lang; text: string } }) {
  const k = useEditorKeys(), all = k.words ?? WORDS
  const [lang, setLang] = useState<Lang | 'all'>(start?.lang ?? 'cpp')
  const [open, setOpen] = useState<{ at: number | null; word: string; text: string } | null>(start?.text ? { at: null, word: '', text: start.text } : null)
  const area = useRef<HTMLTextAreaElement>(null)
  /** Makes what is selected a place to fill in. */
  const hole = () => {
    const t = area.current!, name = t.value.slice(t.selectionStart, t.selectionEnd)
    if (/[{}\n]/.test(name)) return setSaid('Select one name to fill in, without braces.')
    t.setRangeText(`\${${name}}`, t.selectionStart, t.selectionEnd, 'end'); setOpen({ ...open!, text: t.value }); setSaid(''); t.focus()
  }
  const [said, setSaid] = useState('')
  const save = (words: Expand[] | undefined) => {
    const { words: _, ...rest } = k
    setOpen(null); setSaid('')
    saveEditorKeys(words ? { ...rest, words } : rest).catch(e => setSaid((e as Error).message))
  }
  const done = () => {
    const word = open!.word.trim()
    if (!/^\w{1,30}$/.test(word)) return setSaid('A word has letters, digits and _ only.')
    if (!open!.text.trim()) return setSaid('Write the code it stands for.')
    if (all.some((w, i) => i !== open!.at && w.word === word && w.lang === lang)) return setSaid(`There is already a ${word} here.`)
    const made = { word, lang, text: open!.text.replace(/\n+$/, '') }
    save(open!.at === null ? [...all, made] : all.map((w, i) => (i === open!.at ? made : w)))
  }
  const form = open && (
    <form className="words-edit" onSubmit={e => { e.preventDefault(); done() }}>
      <input autoFocus value={open.word} placeholder="What you type, such as fori" aria-label="Word" spellCheck={false} maxLength={30} onChange={e => setOpen({ ...open, word: e.target.value })} />
      <textarea ref={area} value={open.text} rows={Math.min(14, Math.max(4, open.text.split('\n').length + 1))} placeholder={'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}'} aria-label="Code" spellCheck={false}
        onKeyDown={e => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); const t = e.currentTarget; t.setRangeText('\t', t.selectionStart, t.selectionEnd, 'end'); setOpen({ ...open, text: t.value }) } }} onChange={e => setOpen({ ...open, text: e.target.value })} />
      <div className="help-start-bar"><button className="primary">Save</button><button type="button" title="Select a name in the code first. Tab goes from one place to the next." onClick={hole}>Make the selection a place to fill in</button><button type="button" onClick={() => { setOpen(null); setSaid('') }}>Cancel</button><span className="grow" />
        {open.at !== null && <button type="button" onClick={() => save(all.filter((_, i) => i !== open.at))}>Delete</button>}</div>
    </form>
  )
  return (
    <div className="help-start">
      <div className="help-start-bar">
        <div className="help-choice" role="radiogroup" aria-label="Language">{LANGS.map(([l, name]) => <button key={l} role="radio" aria-checked={lang === l} className={lang === l ? 'on' : ''} onClick={() => { setLang(l); setOpen(null); setSaid('') }}>{name}</button>)}</div>
        <span className="grow" />
        {k.words && <button onClick={() => save(undefined)}>Use Heapstr's</button>}
        <button onClick={() => { setOpen({ at: null, word: '', text: '' }); setSaid('') }}>New snippet</button>
      </div>
      {open?.at === null && form}
      <div className="words">
        {all.map((w, i) => (w.lang !== lang ? null : open?.at === i ? <div key={i}>{form}</div> : <button key={i} onClick={() => { setOpen({ at: i, word: w.word, text: w.text }); setSaid('') }}><b>{w.word}</b><code>{w.text.replace(/\$\{([^{}]*)\}/g, (_, n: string) => n || '…').replace(/\s*\n\s*/g, ' ')}</code></button>))}
        {!all.some(w => w.lang === lang) && !open && <p className="quiet">No snippets here yet.</p>}
      </div>
      <p className="quiet" role="status">{said || <>Type the word in your code and press Tab. In a snippet, <code>{'${n}'}</code> is a place to fill in, and Tab goes to the next one.</>}</p>
    </div>
  )
}
