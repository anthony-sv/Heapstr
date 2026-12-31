import type { Lang } from './types.ts'

// The code editor's hotkeys, and words that Tab turns into code. A key is written as CodeMirror takes it: Mod is Ctrl,
// or ⌘ on a Mac, as in "Mod-Shift-k".

export const COMMANDS = [
  { id: 'format', group: 'Code', label: 'Format the code', key: 'Shift-Alt-f' },
  { id: 'definition', group: 'Code', label: 'Go to where a name is defined', key: 'F12' },
  { id: 'rename', group: 'Code', label: 'Rename a variable, function or type', key: 'F2' },
  { id: 'extractVariable', group: 'Code', label: 'Turn the selected expression into a variable', key: 'Mod-Alt-v' },
  { id: 'extractFunction', group: 'Code', label: 'Turn the selected lines into a function (C++)', key: 'Mod-Alt-m' },
  { id: 'back', group: 'Code', label: 'Go back to where you were', key: 'Alt-ArrowLeft' },
  { id: 'comment', group: 'Code', label: 'Comment lines, or uncomment them', key: 'Mod-/' },
  { id: 'blockComment', group: 'Code', label: 'Comment what is selected', key: 'Shift-Alt-a' },
  { id: 'skip', group: 'Code', label: 'Skip these lines in step-through, or stop skipping them', key: 'F9' },
  { id: 'below', group: 'Lines', label: 'New line below', key: 'Alt-Enter' },
  { id: 'above', group: 'Lines', label: 'New line above', key: 'Shift-Alt-Enter' },
  { id: 'finish', group: 'Lines', label: 'End the line with ; and start the next', key: 'Mod-;' },
  { id: 'copyDown', group: 'Lines', label: 'Copy the line down', key: 'Shift-Alt-ArrowDown' },
  { id: 'copyUp', group: 'Lines', label: 'Copy the line up', key: 'Shift-Alt-ArrowUp' },
  { id: 'moveDown', group: 'Lines', label: 'Move the line down', key: 'Alt-ArrowDown' },
  { id: 'moveUp', group: 'Lines', label: 'Move the line up', key: 'Alt-ArrowUp' },
  { id: 'deleteLine', group: 'Lines', label: 'Delete the line', key: 'Mod-Shift-k' },
  { id: 'join', group: 'Lines', label: 'Join with the next line', key: 'Mod-j' },
  { id: 'indent', group: 'Lines', label: 'Indent', key: 'Mod-]' },
  { id: 'dedent', group: 'Lines', label: 'Indent less', key: 'Mod-[' },
  { id: 'next', group: 'Select', label: 'Select the word, then its next copy too', key: 'Mod-d' },
  { id: 'every', group: 'Select', label: 'Select every copy of the selection', key: 'Mod-Shift-l' },
  { id: 'cursorDown', group: 'Select', label: 'Another cursor below', key: 'Mod-Alt-ArrowDown' },
  { id: 'cursorUp', group: 'Select', label: 'Another cursor above', key: 'Mod-Alt-ArrowUp' },
  { id: 'line', group: 'Select', label: 'Select the line', key: 'Alt-l' },
  { id: 'wider', group: 'Select', label: 'Select what is around the selection', key: 'Mod-i' },
  { id: 'find', group: 'Move', label: 'Find', key: 'Mod-f' },
  { id: 'replace', group: 'Move', label: 'Find and replace', key: 'Mod-h' },
  { id: 'goto', group: 'Move', label: 'Go to a line', key: 'Mod-g' },
  { id: 'bracket', group: 'Move', label: 'Go to the matching bracket', key: 'Mod-Shift-\\' },
  { id: 'fold', group: 'Move', label: 'Fold the block', key: 'Mod-Shift-[' },
  { id: 'unfold', group: 'Move', label: 'Unfold it', key: 'Mod-Shift-]' },
] as const
export type CommandId = (typeof COMMANDS)[number]['id']

/** A word that Tab turns into code. ${n} is a place to fill in, Tab goes to the next, and the same name twice is typed once. */
export type Expand = { word: string; lang: Lang | 'all'; text: string }
/** Only what differs from the defaults: a command's key, or '' for none. `words` replaces the ones Heapstr starts with. */
export type EditorKeys = { keys: Partial<Record<CommandId, string>>; words?: Expand[] }

export const WORDS: Expand[] = [
  { word: 'fori', lang: 'cpp', text: 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}' },
  { word: 'ford', lang: 'cpp', text: 'for (int ${i} = ${n} - 1; ${i} >= 0; ${i}--) {\n\t${}\n}' },
  { word: 'fora', lang: 'cpp', text: 'for (auto& ${x} : ${a}) {\n\t${}\n}' },
  { word: 'lam', lang: 'cpp', text: 'auto ${f} = [&](${int x}) {\n\t${}\n};' },
  { word: 'inn', lang: 'cpp', text: 'int ${n};\ncin >> ${n};' },
  { word: 'inv', lang: 'cpp', text: 'vector<${int}> ${a}(${n});\nfor (auto& x : ${a}) cin >> x;' },
  { word: 'fori', lang: 'python', text: 'for ${i} in range(${n}):\n\t${}' },
  { word: 'ford', lang: 'python', text: 'for ${i} in range(${n} - 1, -1, -1):\n\t${}' },
  { word: 'inn', lang: 'python', text: '${n} = int(input())' },
  { word: 'inv', lang: 'python', text: '${a} = list(map(int, input().split()))' },
  { word: 'fori', lang: 'csharp', text: 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}' },
  { word: 'fora', lang: 'csharp', text: 'foreach (var ${x} in ${a}) {\n\t${}\n}' },
  { word: 'fori', lang: 'java', text: 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}' },
  { word: 'fora', lang: 'java', text: 'for (int ${x} : ${a}) {\n\t${}\n}' },
]

/** Selected code as the text of a snippet: without the indentation it had where it was, and with tabs, which become yours. */
export function asSnippet(code: string, tab: number): string {
  const lines = code.replace(/\r/g, '').replace(/^\s*\n/, '').trimEnd().split('\n'), lead = (s: string) => /^ */.exec(s)![0].length
  const spaced = lines.map(l => l.replace(/^[ \t]+/, s => s.replace(/\t/g, ' '.repeat(tab)))), full = spaced.slice(1).filter(l => l.trim())
  // The first line may have been selected from its middle. Then the last one, usually its closing brace, says how deep it was.
  const own = lead(spaced[0]!) || (full.length ? Math.min(...full.map(lead)) : 0)
  return spaced.map((l, i) => { const n = Math.max(0, lead(l) - own); return !l.trim() ? '' : i === 0 ? l.trimStart() : '\t'.repeat(Math.floor(n / tab)) + ' '.repeat(n % tab) + l.trimStart() }).join('\n')
}

const MODS = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta']
/** A key in one spelling, whatever order its parts came in. Null when it isn't one. */
export function tidyKey(key: string): string | null {
  const parts = key.split(/-(?!$)/), last = parts.pop()!
  if (!last || last.length > 12 || /\s/.test(last) || parts.some(p => !MODS.includes(p))) return null
  return [...MODS.filter(m => parts.includes(m)), last.length === 1 ? last.toLowerCase() : last].join('-')
}
/** Keys Heapstr or the browser needs, and what for. */
const TAKEN: Record<string, string> = {
  'Mod-Enter': 'runs the tests', 'Mod-Shift-Enter': 'starts the stress test', 'Mod-k': 'opens the commands', 'Mod-Shift-;': 'opens the settings', 'Alt-t': 'starts the timer',
  'Mod-w': 'closes the tab', 'Mod-Shift-w': 'closes the window', 'Mod-t': 'opens a tab', 'Mod-Shift-t': 'opens a closed tab', 'Mod-n': 'opens a window', 'Mod-Shift-n': 'opens a private window',
  'Mod-c': 'copies', 'Mod-v': 'pastes', 'Mod-x': 'cuts', 'Mod-z': 'undoes', 'Mod-y': 'redoes', 'Mod-Shift-z': 'redoes', 'Mod-a': 'selects everything',
}
/** Why a key can't be used, or null when it can. */
export function badKey(key: string): string | null {
  const k = tidyKey(key)
  if (!k) return "That isn't a key."
  if (TAKEN[k]) return `That key ${TAKEN[k]}, so it can't be changed.`
  return /^(Mod|Ctrl|Alt|Meta)-|^(Shift-)?F\d+$/.test(k) ? null : 'Add Ctrl or Alt, so that you can still type.'
}

export const keyOf = (k: EditorKeys, id: CommandId): string => k.keys[id] ?? COMMANDS.find(c => c.id === id)!.key
/** Gives a command another key. A command that had it goes without, and is named. */
export function rebind(k: EditorKeys, id: CommandId, key: string | null): { keys: EditorKeys; from?: string } {
  const now = { ...k.keys }, own = tidyKey(COMMANDS.find(c => c.id === id)!.key)!, want = key === null ? own : key && tidyKey(key)!
  const other = want ? COMMANDS.find(c => c.id !== id && tidyKey(keyOf(k, c.id)) === want) : undefined
  if (want === own) delete now[id]; else now[id] = want
  if (other) now[other.id] = ''
  return { keys: { ...k, keys: now }, ...(other ? { from: other.label } : {}) }
}

/** Reads what was saved, dropping anything that makes no sense. */
export function cleanKeys(x: unknown): EditorKeys {
  const v = (x && typeof x === 'object' ? x : {}) as { keys?: Record<string, unknown>; words?: unknown }, keys: EditorKeys['keys'] = {}
  for (const c of COMMANDS) { const k = v.keys?.[c.id]; if (k === '' || (typeof k === 'string' && !badKey(k))) keys[c.id] = k && tidyKey(k)! }
  if (!Array.isArray(v.words)) return { keys }
  const words = (v.words as Partial<Expand>[]).slice(0, 200).filter((w): w is Expand => !!w && typeof w.word === 'string' && /^\w{1,30}$/.test(w.word) && typeof w.text === 'string' && w.text.length > 0 && w.text.length <= 5000 && ['cpp', 'python', 'csharp', 'java', 'all'].includes(w.lang as string))
  return { keys, words: words.map(({ word, lang, text }) => ({ word, lang, text })) }
}

/** The code a word stands for in a language. One written for that language goes before one for all of them. */
export const expansion = (k: EditorKeys, lang: Lang, word: string): string | undefined => {
  const all = (k.words ?? WORDS).filter(w => w.word === word)
  return (all.find(w => w.lang === lang) ?? all.find(w => w.lang === 'all'))?.text
}
