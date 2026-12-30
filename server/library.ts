import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, resolve } from 'node:path'
import { EXTENSIONS, readSnippet } from '../shared/snippet.ts'
import type { Library, Snippet, Where } from '../shared/snippet.ts'
import { COMPILE_DEFAULTS } from '../shared/types.ts'
import type { CompileSettings, Lang } from '../shared/types.ts'
import { cleanKeys } from '../shared/keys.ts'
import type { EditorKeys } from '../shared/keys.ts'
import { ROOT } from './store.ts'

// Three places: snippets that come with Heapstr, ones written in the app, and a folder you already have.

const SHIPPED = resolve(import.meta.dirname, '..', 'library')
/** Problem folders never start with an underscore, so these can't collide with one. */
const OWN = join(ROOT, '_library')
const SETTINGS = join(ROOT, '_settings.json')
const EXT: Record<Lang, string> = { cpp: 'cpp', python: 'py', csharp: 'cs', java: 'java' }
const MOST = 2000, BIGGEST = 100_000, DEEPEST = 8

const langOf = (file: string) => EXTENSIONS[extname(file).slice(1).toLowerCase()]

function scan(root: string, from: Snippet['from']): Snippet[] {
  const out: Snippet[] = []
  const walk = (dir: string, depth: number) => {
    let entries
    try { entries = readdirSync(join(root, dir), { withFileTypes: true }) } catch { return }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MOST) return
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const path = dir ? `${dir}/${e.name}` : e.name
      if (e.isDirectory()) { if (depth < DEEPEST) walk(path, depth + 1); continue }
      const lang = langOf(e.name)
      if (!e.isFile() || !lang) continue
      try {
        if (statSync(join(root, path)).size > BIGGEST) continue
        const text = readFileSync(join(root, path), 'utf8')
        if (text.trim()) out.push(readSnippet(path, lang, text, from))
      } catch { /* unreadable: leave it out */ }
    }
  }
  walk('', 0)
  return out
}

type Settings = { library?: string; /** the code a new solution starts with, per language */ templates?: Partial<Record<Lang, string>>; compile?: Partial<CompileSettings>; /** hotkeys and words of your own */ editor?: EditorKeys }
const settings = (): Settings => { try { return JSON.parse(readFileSync(SETTINGS, 'utf8')) ?? {} } catch { return {} } }
const keep = (s: Settings) => { mkdirSync(ROOT, { recursive: true }); writeFileSync(SETTINGS + '.tmp', JSON.stringify(s, null, 2)); renameSync(SETTINGS + '.tmp', SETTINGS) }

/** GCC flags that can't name a file to write or a program to run, and can't break out of a shell command. */
export const FLAG = /^-(?!o|-output|wrapper|fplugin|B|specs)[A-Za-z0-9_=+.,:\/-]+$/
/** How C++ is compiled: what you set, and the usual otherwise. */
export function readCompile(): CompileSettings {
  const c = settings().compile ?? {}
  return {
    std: c.std === '17' || c.std === '20' || c.std === '23' ? c.std : COMPILE_DEFAULTS.std,
    local: typeof c.local === 'boolean' ? c.local : COMPILE_DEFAULTS.local,
    warnings: typeof c.warnings === 'boolean' ? c.warnings : COMPILE_DEFAULTS.warnings,
    checks: typeof c.checks === 'boolean' ? c.checks : COMPILE_DEFAULTS.checks,
    extra: typeof c.extra === 'string' ? c.extra.split(/\s+/).filter(f => FLAG.test(f)).join(' ') : '',
  }
}
export function setCompile(c: Partial<CompileSettings>): CompileSettings {
  const bad = typeof c.extra === 'string' ? c.extra.split(/\s+/).filter(f => f && !FLAG.test(f)) : []
  if (bad.length) throw new Error(`Heapstr can't use ${bad.join(' ')}. Flags start with a dash, and can't choose the output file.`)
  if (c.std !== undefined && !['17', '20', '23'].includes(c.std)) throw new Error('Pick C++17, C++20 or C++23.')
  keep({ ...settings(), compile: { ...readCompile(), ...c } })
  return readCompile()
}

/** The code editor's hotkeys and Tab words, as you set them. */
export const readKeys = () => cleanKeys(settings().editor)
export function setKeys(x: unknown): EditorKeys { keep({ ...settings(), editor: cleanKeys(x) }); return readKeys() }

/** Your own starting code, for the languages you set one for. */
export const readTemplates = (): Partial<Record<Lang, string>> => {
  const t = settings().templates ?? {}
  return Object.fromEntries(Object.entries(t).filter(([l, code]) => l in EXT && typeof code === 'string' && code.trim()))
}
/** Sets the code new solutions start with in a language. Nothing, or only spaces, goes back to Heapstr's. */
export function setTemplate(lang: Lang, code: string | null): Partial<Record<Lang, string>> {
  if (!(lang in EXT)) throw new Error('No such language')
  if (code !== null && code.length > BIGGEST) throw new Error('That is too long for starting code.')
  const s = settings(), templates = { ...s.templates }
  if (code?.trim()) templates[lang] = code.replace(/\r\n/g, '\n').replace(/\s*$/, '\n')
  else delete templates[lang]
  keep({ ...s, templates: Object.keys(templates).length ? templates : undefined })
  return readTemplates()
}

let shipped: Snippet[] | null = null
export function readLibrary(): Library {
  shipped ??= ['cpp', 'python'].flatMap(l => scan(join(SHIPPED, l), 'heapstr'))
  const folder = settings().library ?? ''
  return { snippets: [...scan(OWN, 'own'), ...(folder ? scan(folder, 'folder') : []), ...shipped], folder, missing: !!folder && !existsSync(folder) }
}

/** Points Heapstr at code you already keep somewhere. It's only ever read. An empty path stops using it. */
export function setFolder(raw: string): Library {
  const path = raw.trim().replace(/^"(.*)"$/, '$1')
  if (path) {
    if (!isAbsolute(path)) throw new Error('Give the full path, for example C:\\code\\library')
    if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error("There's no folder at that path.")
  }
  keep({ ...settings(), library: path || undefined })
  return readLibrary()
}

const ownPath = (file: string) => {
  if (!/^[a-z0-9][a-z0-9-]*\.(cpp|py|cs|java)$/.test(file)) throw new Error('No such snippet')
  return join(OWN, file)
}

/** Saves a snippet written in the app as a plain file: a comment with the title and notes, then the code. */
export function saveSnippet(s: { file?: string; lang: Lang; title: string; about: string; needs: string[]; where?: Where; code: string }): string {
  const title = s.title.replace(/[;{}\s]+/g, ' ').trim().slice(0, 60)
  if (!title || !s.code.trim()) throw new Error('A snippet needs a name and some code.')
  mkdirSync(OWN, { recursive: true })
  let file = s.file
  if (!file) {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'snippet'
    for (let i = 1; !file || existsSync(join(OWN, file)); i++) file = `${slug}${i > 1 ? `-${i}` : ''}.${EXT[s.lang]}`
  }
  const path = ownPath(file), mark = s.lang === 'python' ? '#' : '//'
  const top = [title, ...s.about.trim().split(/\r?\n/).filter(l => l.trim()), ...(s.needs.length ? [`needs: ${s.needs.join(', ')}`] : []), ...(s.where === 'cursor' || s.where === 'top' ? [`where: ${s.where}`] : [])]
  // A blank line keeps a comment at the start of the code from being read as a note.
  writeFileSync(path + '.tmp', `${top.map(l => `${mark} ${l.trim()}`).join('\n')}\n\n${s.code.trim()}\n`)
  renameSync(path + '.tmp', path)
  return file
}
/** Moves it to the trash folder rather than erasing it. */
export function removeSnippet(file: string) {
  const path = ownPath(file), bin = join(ROOT, '.trash', 'snippets')
  if (!existsSync(path)) throw new Error('No such snippet')
  mkdirSync(bin, { recursive: true })
  renameSync(path, join(bin, `${Date.now()}-${basename(file)}`))
}
