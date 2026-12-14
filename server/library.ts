import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, resolve } from 'node:path'
import { EXTENSIONS, readSnippet } from '../shared/snippet.ts'
import type { Library, Snippet } from '../shared/snippet.ts'
import type { Lang } from '../shared/types.ts'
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

const settings = (): { library?: string } => { try { return JSON.parse(readFileSync(SETTINGS, 'utf8')) ?? {} } catch { return {} } }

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
  mkdirSync(ROOT, { recursive: true })
  writeFileSync(SETTINGS, JSON.stringify({ ...settings(), library: path || undefined }, null, 2))
  return readLibrary()
}

const ownPath = (file: string) => {
  if (!/^[a-z0-9][a-z0-9-]*\.(cpp|py|cs|java)$/.test(file)) throw new Error('No such snippet')
  return join(OWN, file)
}

/** Saves a snippet written in the app as a plain file: a comment with the title and notes, then the code. */
export function saveSnippet(s: { file?: string; lang: Lang; title: string; about: string; needs: string[]; code: string }): string {
  const title = s.title.replace(/[;{}\s]+/g, ' ').trim().slice(0, 60)
  if (!title || !s.code.trim()) throw new Error('A snippet needs a name and some code.')
  mkdirSync(OWN, { recursive: true })
  let file = s.file
  if (!file) {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'snippet'
    for (let i = 1; !file || existsSync(join(OWN, file)); i++) file = `${slug}${i > 1 ? `-${i}` : ''}.${EXT[s.lang]}`
  }
  const path = ownPath(file), mark = s.lang === 'python' ? '#' : '//'
  const top = [title, ...s.about.trim().split(/\r?\n/).filter(l => l.trim()), ...(s.needs.length ? [`needs: ${s.needs.join(', ')}`] : [])]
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
