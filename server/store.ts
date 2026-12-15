import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, watch, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { isSlot, isSolution, STATUSES } from '../shared/types.ts'
import type { Folder, Item, Lang, Meta, Problem, Slot, Solution, Test } from '../shared/types.ts'
import { cleanUrl, judgeOf, problemKey } from '../shared/links.ts'
import { checkLesson } from '../shared/lesson.ts'
import type { Lesson } from '../shared/lesson.ts'
import { cleanObjs, DATA_IMAGE, glimpse, imageKind, IMAGE_TYPES, sketch } from '../shared/preview.ts'
import type { Preview } from '../shared/preview.ts'
import { inferShape } from '../shared/shape.ts'

// Each problem is a plain folder, so it works with any editor and with git:
//   problem.json, statement.md, board.json, solution.cpp, brute.py, tests/01.in, tests/01.out
// Problems, boards and lessons each have a folder of their own: workspace/problems/<id> and so on.

export const ROOT = resolve(process.env.HEAPSTR_WORKSPACE ?? 'workspace')
export const LANGS: Lang[] = ['cpp', 'python', 'csharp', 'java']
export const SLOTS: Slot[] = ['solution', 'brute', 'checker', 'generator']
const EXT: Record<Lang, string> = { cpp: 'cpp', python: 'py', csharp: 'cs', java: 'java' }

export class NotFound extends Error {}

/** Old folder name -> current one, so tabs and runs that started before a rename keep working. */
const moved = new Map<string, string>()
const TRASH = join(ROOT, '.trash')

export const KIND_DIRS: Record<Meta['kind'], string> = { problem: 'problems', board: 'boards', lesson: 'lessons' }
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/
/** Where each one's folder is, by id. */
const where = new Map<string, string>()
const isItem = (dir: string) => existsSync(join(dir, 'problem.json'))
const kindIn = (dir: string): Meta['kind'] => {
  try { const k = JSON.parse(readFileSync(join(dir, 'problem.json'), 'utf8')).kind; return k === 'board' || k === 'lesson' ? k : 'problem' } catch { return 'problem' }
}
/** Into the folder for its kind, unless another program has it open; then it stays, and is found where it is. */
function settle(id: string, from: string): string {
  const to = join(ROOT, KIND_DIRS[kindIn(from)], id)
  if (to === from || existsSync(to) || elsewhere.has(id)) return from
  try { mkdirSync(dirname(to), { recursive: true }); renameSync(from, to); return to } catch { return from }
}
/**
 * Finds every folder. Older workspaces kept them all at the top, and a board that became a
 * problem may still be among the boards: those move to where they belong.
 */
export function scan() {
  where.clear()
  if (!existsSync(ROOT)) return
  const kinds = new Set(Object.values(KIND_DIRS))
  for (const d of readdirSync(ROOT, { withFileTypes: true })) {
    const dir = join(ROOT, d.name)
    if (d.isDirectory() && ID.test(d.name) && isItem(dir) && !kinds.has(d.name)) where.set(d.name, settle(d.name, dir))
  }
  for (const k of kinds) {
    const base = join(ROOT, k)
    if (!existsSync(base)) continue
    for (const d of readdirSync(base, { withFileTypes: true })) {
      const dir = join(base, d.name)
      if (d.isDirectory() && ID.test(d.name) && isItem(dir) && !where.has(d.name)) where.set(d.name, settle(d.name, dir))
    }
  }
}
const dirOf = (id: string) => {
  if (!ID.test(id)) throw new NotFound('No such problem')
  const real = moved.get(id) ?? id
  if (!where.has(real)) scan()
  return where.get(real) ?? join(ROOT, KIND_DIRS.problem, real)
}
const write = (path: string, data: string) => {
  writeFileSync(path + '.tmp', data)
  renameSync(path + '.tmp', path) // never leave a half-written file behind
}

const DEFAULTS: Omit<Meta, 'id' | 'created'> = {
  kind: 'problem', name: 'Untitled', group: '', url: '', timeLimit: 2000, memoryLimit: 256, constraints: '', shape: '', checker: 'tokens', inputs: 'format',
  toolchain: { solution: '', brute: '', checker: '', generator: '' },
}

export function readMeta(id: string): Meta {
  const p = join(dirOf(id), 'problem.json')
  if (!existsSync(p)) throw new NotFound('No such problem')
  const saved = JSON.parse(readFileSync(p, 'utf8'))
  return { ...DEFAULTS, created: '', ...saved, toolchain: { ...DEFAULTS.toolchain, ...saved.toolchain }, id: moved.get(id) ?? id }
}

export function list(): Meta[] {
  scan()
  return [...where.keys()].flatMap(id => {
    try { return [readMeta(id)] } catch { return [] }
  }).sort((a, b) => b.created.localeCompare(a.created))
}

export function patchMeta(id: string, patch: Partial<Omit<Meta, 'toolchain' | 'timer'>> & { toolchain?: Partial<Record<Slot, string>>; timer?: Meta['timer'] | null }): Meta {
  const meta = readMeta(id)
  if (typeof patch.url === 'string') meta.url = cleanUrl(patch.url) ?? ''
  for (const k of ['name', 'group', 'constraints', 'shape'] as const) if (typeof patch[k] === 'string') meta[k] = patch[k]
  for (const k of ['timeLimit', 'memoryLimit'] as const) {
    const v = patch[k]
    if (typeof v === 'number' && v > 0 && v <= 60_000) meta[k] = v
  }
  const was = meta.kind
  if (patch.kind === 'problem' || patch.kind === 'board' || patch.kind === 'lesson') meta.kind = patch.kind
  if (typeof patch.trusted === 'boolean') meta.trusted = patch.trusted
  if (patch.checker === 'tokens' || patch.checker === 'float' || patch.checker === 'custom') meta.checker = patch.checker
  if (patch.inputs === 'format' || patch.inputs === 'custom') meta.inputs = patch.inputs
  if (patch.toolchain) meta.toolchain = { ...meta.toolchain, ...Object.fromEntries(Object.entries(patch.toolchain).filter(([k, v]) => isSlot(k) && typeof v === 'string')) }
  if (Array.isArray(patch.solutions)) {
    const ok = patch.solutions.filter((s): s is Solution => isSlot(s?.slot) && isSolution(s.slot) && typeof s.name === 'string').map(s => ({ slot: s.slot, name: s.name.trim().slice(0, 40) || 'Solution' }))
    if (ok.length && ok.length <= 20 && new Set(ok.map(s => s.slot)).size === ok.length) meta.solutions = ok
  }
  if (typeof patch.place === 'string') {
    if (!patch.place) delete meta.place
    else if (readFolders().some(f => f.id === patch.place)) meta.place = patch.place
    else throw new NotFound('That folder no longer exists')
  }
  if (patch.status === null) { delete meta.status; delete meta.solvedAt }
  else if (patch.status !== undefined && STATUSES.includes(patch.status)) {
    // Solved keeps its first date, so the stats count it in the week it happened.
    if (patch.status === 'solved') meta.solvedAt = meta.status === 'solved' && meta.solvedAt ? meta.solvedAt : new Date().toISOString()
    else delete meta.solvedAt
    meta.status = patch.status
  }
  if (Array.isArray(patch.tags)) {
    const tags = [...new Set(patch.tags.filter((x): x is string => typeof x === 'string').map(x => x.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 30)).filter(Boolean))].slice(0, 12)
    if (tags.length) meta.tags = tags
    else delete meta.tags
  }
  if (patch.rating === null) delete meta.rating
  else if (typeof patch.rating === 'number' && Number.isFinite(patch.rating) && patch.rating > 0 && patch.rating <= 5000) meta.rating = Math.round(patch.rating)
  const t = patch.timer
  if (t === null) delete meta.timer
  else if (t && Number.isFinite(t.ms) && t.ms >= 0 && (t.since === undefined || Number.isFinite(t.since))) meta.timer = { ms: Math.round(t.ms), ...(t.since === undefined ? {} : { since: Math.round(t.since) }) }
  const { id: _, ...rest } = meta // keeps `folder` too
  write(join(dirOf(id), 'problem.json'), JSON.stringify(rest, null, 2))
  // A board turned into a problem moves to the problems.
  if (meta.kind !== was) where.set(meta.id, settle(meta.id, dirOf(meta.id)))
  return meta
}

export function readTests(id: string): Test[] {
  const dir = join(dirOf(id), 'tests')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(f => /^[\w-]+\.in$/.test(f)).sort().map(f => {
    const t = f.slice(0, -3)
    const opt = (ext: string) => (existsSync(join(dir, t + ext)) ? readFileSync(join(dir, t + ext), 'utf8') : '')
    return { id: t, input: readFileSync(join(dir, f), 'utf8'), output: opt('.out'), note: opt('.note') || undefined }
  })
}

export function writeTest(id: string, t: Omit<Test, 'id'> & { id?: string }): Test {
  readMeta(id)
  const dir = join(dirOf(id), 'tests')
  mkdirSync(dir, { recursive: true })
  let tid = t.id
  if (!tid) {
    const last = Math.max(0, ...readTests(id).map(x => parseInt(x.id, 10) || 0))
    tid = String(last + 1).padStart(2, '0')
  }
  if (!/^[\w-]+$/.test(tid)) throw new NotFound('No such test')
  write(join(dir, `${tid}.in`), t.input)
  write(join(dir, `${tid}.out`), t.output)
  if (t.note) write(join(dir, `${tid}.note`), t.note)
  return { ...t, id: tid }
}

export function deleteTest(id: string, tid: string) {
  if (!/^[\w-]+$/.test(tid)) throw new NotFound('No such test')
  for (const ext of ['.in', '.out', '.note']) rmSync(join(dirOf(id), 'tests', tid + ext), { force: true })
}

export const readCode = (id: string, slot: Slot, lang: Lang): string | undefined => {
  const p = join(dirOf(id), `${slot}.${EXT[lang]}`)
  return existsSync(p) ? readFileSync(p, 'utf8') : undefined
}
export function writeCode(id: string, slot: Slot, lang: Lang, text: string) {
  readMeta(id)
  const path = join(dirOf(id), `${slot}.${EXT[lang]}`)
  ours.set(path, text)
  write(path, text)
}

/** The last text Heapstr itself saved to each file, to tell its own saves from another editor's. */
const ours = new Map<string, string>()
/** Problems open in another editor. Renaming their folder would pull it out from under that editor. */
const elsewhere = new Set<string>()
/** The folder and file to open in another editor. An empty solution is started from `starter`. */
/** The compiler a slot uses. A new solution starts with the first one's. */
export const toolOf = (meta: Meta, slot: Slot): string => meta.toolchain[slot] || meta.toolchain.solution

/** Removes another solution's files, in every language. The first solution always stays. */
export function deleteCode(id: string, slot: Slot) {
  if (!isSolution(slot) || slot === 'solution') throw new NotFound('Only an extra solution can be deleted')
  for (const l of LANGS) rmSync(join(dirOf(id), `${slot}.${EXT[l]}`), { force: true })
}

export function openElsewhere(id: string, slot: Slot, lang: Lang, starter: string): { dir: string; file: string } {
  const real = readMeta(id).id
  if (readCode(real, slot, lang) === undefined) writeCode(real, slot, lang, starter)
  elsewhere.add(real)
  return { dir: dirOf(real), file: join(dirOf(real), `${slot}.${EXT[lang]}`) }
}

const CODE_FILE = new RegExp(`^(?:(?:${Object.values(KIND_DIRS).join('|')})[\\\\/])?([a-z0-9][a-z0-9-]*)[\\\\/](solution-\\d+|${SLOTS.join('|')})\\.(${Object.values(EXT).join('|')})$`)
/** Reports code saved by anything other than Heapstr. */
export function watchCode(on: (e: { id: string; slot: Slot; lang: Lang }) => void) {
  mkdirSync(ROOT, { recursive: true })
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const w = watch(ROOT, { recursive: true }, (_, name) => {
    const m = CODE_FILE.exec(String(name ?? ''))
    if (!m) return
    const path = join(ROOT, m[0])
    // Editors save in several steps, so wait until the file has settled.
    clearTimeout(timers.get(path))
    timers.set(path, setTimeout(() => {
      timers.delete(path)
      let text: string
      try { text = readFileSync(path, 'utf8') } catch { return }
      if (ours.get(path) === text) return
      ours.set(path, text)
      on({ id: m[1]!, slot: m[2] as Slot, lang: LANGS.find(l => EXT[l] === m[3])! })
    }, 120))
  })
  w.on('error', () => w.close())
  return w
}
// ---- folders on the home screen ----
const FOLDERS = join(ROOT, '_folders.json')
export function readFolders(): Folder[] {
  const x = readJson(FOLDERS) as { folders?: unknown } | null
  return Array.isArray(x?.folders) ? x.folders.filter((f): f is Folder => typeof f?.id === 'string' && /^[a-z0-9]{6,16}$/.test(f.id) && typeof f.name === 'string') : []
}
const writeFolders = (all: Folder[]) => { mkdirSync(ROOT, { recursive: true }); write(FOLDERS, JSON.stringify({ folders: all }, null, 2)) }
const folderName = (name: unknown) => (typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 60) : '') || 'New folder'
/** The folder, and the ones it is in, up to the top. */
const chain = (all: Folder[], id: string | undefined): string[] => {
  const out: string[] = []
  for (let f = all.find(x => x.id === id); f && !out.includes(f.id); f = all.find(x => x.id === f!.parent)) out.push(f.id)
  return out
}
const parentOk = (all: Folder[], parent: unknown) => {
  if (parent === undefined || parent === '' || parent === null) return undefined
  if (typeof parent !== 'string' || !all.some(f => f.id === parent)) throw new NotFound('That folder no longer exists')
  return parent
}
export function makeFolder(name: unknown, parent?: unknown): Folder {
  const all = readFolders(), p = parentOk(all, parent)
  const f: Folder = { id: Math.random().toString(36).slice(2, 10).padEnd(8, '0'), name: folderName(name), ...(p ? { parent: p } : {}) }
  writeFolders([...all, f])
  return f
}
/** Renames a folder, or moves it into another one (or to the top), but never into itself. */
export function changeFolder(id: string, patch: { name?: unknown; parent?: unknown }): Folder {
  const all = readFolders(), f = all.find(x => x.id === id)
  if (!f) throw new NotFound('No such folder')
  if (patch.name !== undefined) f.name = folderName(patch.name)
  if (patch.parent !== undefined) {
    const p = parentOk(all, patch.parent)
    if (p && chain(all, p).includes(id)) throw new NotFound("A folder can't go inside itself")
    if (p) f.parent = p
    else delete f.parent
  }
  writeFolders(all)
  return f
}
/**
 * Deletes a folder. Unless `everything`, what was in it, folders too, moves up to where it was.
 * With `everything`, its folders go and what was in them goes to the trash; the result is what
 * Undo needs to bring it all back.
 */
export function deleteFolder(id: string, everything = false): { keys: string[]; folders: Folder[] } {
  const all = readFolders(), gone = all.find(f => f.id === id)
  if (!gone) return { keys: [], folders: [] }
  if (everything) {
    const inside = new Set([id])
    for (let grew = true; grew;) { grew = false; for (const f of all) if (!inside.has(f.id) && f.parent && inside.has(f.parent)) { inside.add(f.id); grew = true } }
    const keys = list().filter(m => m.place && inside.has(m.place)).map(m => trash(m.id))
    writeFolders(all.filter(f => !inside.has(f.id)))
    return { keys, folders: all.filter(f => inside.has(f.id)) }
  }
  const up = gone.parent
  writeFolders(all.filter(f => f.id !== id).map(f => (f.parent === id ? (up ? { ...f, parent: up } : (({ parent: _, ...rest }) => rest)(f)) : f)))
  for (const m of list()) if (m.place === id) patchMeta(m.id, { place: up ?? '' })
  return { keys: [], folders: [gone] }
}
/** Undo for deleting a folder with everything in it: the folders come back as they were. */
export function restoreFolders(back: unknown): Folder[] {
  const all = readFolders()
  const ok = (Array.isArray(back) ? back : []).filter((f): f is Folder => typeof f?.id === 'string' && /^[a-z0-9]{6,16}$/.test(f.id) && typeof f.name === 'string' && !all.some(x => x.id === f.id))
  const ids = new Set([...all, ...ok].map(f => f.id))
  writeFolders([...all, ...ok.map(f => ({ id: f.id, name: folderName(f.name), ...(typeof f.parent === 'string' && ids.has(f.parent) ? { parent: f.parent } : {}) }))])
  return ok
}

// ---- pictures ----
// One folder for all of them, named by what is in them, so the same picture is only kept once.
const IMAGES = join(ROOT, '_images')
export const MAX_IMAGE = 25 * 2 ** 20
/** Keeps a picture and gives the address to show it from. Anything that isn't really a picture is refused. */
export function saveImage(bytes: Uint8Array): string {
  if (bytes.length > MAX_IMAGE) throw new NotFound('That picture is bigger than 25 MB')
  const kind = imageKind(bytes)
  if (!kind) throw new NotFound('Only PNG, JPEG, GIF and WebP pictures work')
  const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}.${kind}`
  mkdirSync(IMAGES, { recursive: true })
  const file = join(IMAGES, name)
  if (!existsSync(file)) writeFileSync(file, bytes)
  return `/api/images/${name}`
}
export function imageFile(name: string): { file: string; type: string } | null {
  const m = /^[a-f0-9]{24}\.(png|jpg|gif|webp)$/.exec(name)
  const file = m && join(IMAGES, name)
  return file && existsSync(file) ? { file, type: IMAGE_TYPES[m[1] as keyof typeof IMAGE_TYPES] } : null
}
/**
 * Removes pictures that no board or lesson uses any more, the trash included, so undoing a delete
 * still has them. One has to stay unused for `grace` first: a board's own undo can still bring it back.
 */
const unusedSince = new Map<string, number>()
export function sweepImages(grace = 30 * 60_000, now = Date.now()): string[] {
  if (!existsSync(IMAGES)) return []
  const used = new Set<string>()
  const look = (dir: string) => {
    for (const f of ['board.json', 'lesson.json']) {
      try { for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/\/api\/images\/([a-f0-9]{24}\.(?:png|jpg|gif|webp))/g)) used.add(m[1]!) } catch { /* not there */ }
    }
  }
  scan()
  for (const dir of where.values()) look(dir)
  if (existsSync(TRASH)) for (const d of readdirSync(TRASH)) look(join(TRASH, d))
  const gone: string[] = []
  for (const name of readdirSync(IMAGES)) {
    if (used.has(name)) { unusedSince.delete(name); continue }
    const since = unusedSince.get(name) ?? now
    unusedSince.set(name, since)
    if (now - since < grace) continue
    try { rmSync(join(IMAGES, name), { force: true }); unusedSince.delete(name); gone.push(name) } catch { /* in use: next time */ }
  }
  return gone
}

/** Pictures carried inside a file (a lesson someone sent) are kept like the rest, so the board stays small. */
function keepImages<T>(board: T): T {
  const objs = (board as { objs?: unknown } | null)?.objs
  if (!Array.isArray(objs)) return board
  return { ...board, objs: objs.map(o => {
    const src = (o as { type?: string; src?: unknown })?.type === 'image' ? (o as { src: unknown }).src : null
    if (typeof src !== 'string' || !DATA_IMAGE.test(src)) return o
    try { return { ...o, src: saveImage(Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')) } } catch { return o }
  }) }
}

export function writeBoard(id: string, board: unknown) {
  readMeta(id)
  write(join(dirOf(id), 'board.json'), JSON.stringify(keepImages(board)))
}

export function writeStatement(id: string, text: string) {
  readMeta(id)
  write(join(dirOf(id), 'statement.md'), text)
}

export function writeLesson(id: string, lesson: unknown) {
  readMeta(id)
  const ok = checkLesson(lesson)
  if (!ok) throw new NotFound('That is not a lesson')
  const pages = ok.pages.map(p => (p.type === 'board' ? { ...p, board: keepImages(p.board) } : p))
  write(join(dirOf(id), 'lesson.json'), JSON.stringify({ ...ok, pages }, null, 1))
}
const readJson = (p: string): unknown => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null } }

/** Ready-made lessons that come with Heapstr. */
const SHIPPED = resolve(import.meta.dirname, '..', 'lessons')
const LINES = 14
const ofLesson = (l: Lesson | null): Preview => {
  for (const p of l?.pages ?? []) {
    if (p.type === 'run') return { kind: 'code', lines: p.code.split('\n').slice(0, LINES) }
    const objs = cleanObjs(p.board)
    if (objs.length) return { kind: 'board', objs: sketch(objs) }
  }
  return null
}
function previewOf(m: Meta): Preview {
  const dir = dirOf(m.id)
  if (m.kind === 'lesson') return ofLesson(checkLesson(readJson(join(dir, 'lesson.json'))))
  const objs = cleanObjs(readJson(join(dir, 'board.json')))
  if (objs.length) return { kind: 'board', objs: sketch(objs) }
  const code = LANGS.map(l => readCode(m.id, 'solution', l)).find(c => c?.trim())
  if (code) return { kind: 'code', lines: code.split('\n').slice(0, LINES) }
  const s = join(dir, 'statement.md')
  const text = existsSync(s) ? glimpse(readFileSync(s, 'utf8')) : ''
  return text ? { kind: 'text', text } : null
}
/** Everything on the home screen, most recently changed first. */
export const library = (): Item[] => list().map(m => {
  const dir = dirOf(m.id)
  const times = readdirSync(dir).filter(f => /^(board|lesson)\.json$|^statement\.md$|^(solution|brute|checker|generator)\./.test(f)).map(f => statSync(join(dir, f)).mtimeMs)
  return { ...m, updated: Math.round(Math.max(Date.parse(m.created) || 0, ...times)), preview: previewOf(m) }
}).sort((a, b) => b.updated - a.updated)

export type Shipped = { file: string; name: string; about: string; preview: Preview }
/** In the order they build on each other. One without a place goes last. */
export const shippedLessons = (): Shipped[] => (existsSync(SHIPPED) ? readdirSync(SHIPPED) : []).filter(f => /^[\w-]+\.json$/.test(f)).flatMap(f => {
  const x = readJson(join(SHIPPED, f)) as { name?: string; about?: string; order?: number } | null
  return x?.name ? [{ order: typeof x.order === 'number' ? x.order : 999, file: f, name: x.name, about: x.about ?? '', preview: ofLesson(checkLesson(x)) }] : []
}).sort((a, b) => a.order - b.order).map(({ order: _, ...l }) => l)
export function copyLesson(file: string): Meta {
  const s = shippedLessons().find(x => x.file === file)
  const lesson = s && checkLesson(readJson(join(SHIPPED, file)))
  if (!lesson) throw new NotFound('No such lesson')
  return list().find(m => m.kind === 'lesson' && m.name === s.name) ?? create({ kind: 'lesson', name: s.name, lesson })
}

export function readProblem(id: string): Problem {
  const meta = readMeta(id)
  const slots = [...new Set([...SLOTS, ...(meta.solutions ?? []).map(s => s.slot)])]
  const code = Object.fromEntries(slots.map(s => [s, Object.fromEntries(LANGS.flatMap(l => { const c = readCode(id, s, l); return c === undefined ? [] : [[l, c]] }))])) as Problem['code']
  const b = join(dirOf(id), 'board.json')
  let board: unknown = null
  if (existsSync(b)) try { board = JSON.parse(readFileSync(b, 'utf8')) } catch { /* unreadable board: start fresh */ }
  const s = join(dirOf(id), 'statement.md')
  return { ...meta, code, tests: readTests(id), board, statement: existsSync(s) ? readFileSync(s, 'utf8') : '', lesson: checkLesson(readJson(join(dirOf(id), 'lesson.json'))) }
}

const slugOf = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'problem'
function freeId(slug: string, self?: string) {
  for (let i = 1; ; i++) {
    const id = i === 1 ? slug : `${slug}-${i}`
    // `lab` and `stats` are addresses of pages, so nothing may take them.
    const free = id !== 'lab' && id !== 'stats' && !where.has(id) && !existsSync(join(ROOT, id)) && Object.values(KIND_DIRS).every(k => !existsSync(join(ROOT, k, id)))
    if (id === self || (free && (!moved.has(id) || moved.get(id) === self))) return id
  }
}
const move = (from: string, to: string) => {
  try { renameSync(from, to) } catch (e) {
    throw ['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '') ? new Error('Another program is using this folder. Close it there and try again.') : e
  }
}

/** Makes folders follow their problem's name. Folders you named yourself are left alone. */
export function tidyFolders() {
  for (const m of list()) {
    const { folder } = m as Meta & { folder?: string }
    const auto = folder ? folder === m.id : /^untitled(-\d+)?$/.test(m.id)
    if (!auto || !m.name.trim() || elsewhere.has(m.id)) continue
    const slug = slugOf(m.name)
    if (m.id === slug || (m.id.startsWith(`${slug}-`) && /^\d+$/.test(m.id.slice(slug.length + 1)))) continue
    const id = freeId(slug, m.id), from = dirOf(m.id), to = join(dirname(from), id)
    try { move(from, to) } catch { continue /* open elsewhere: try again next time */ }
    where.delete(m.id)
    where.set(id, to)
    moved.delete(id)
    for (const [k, v] of moved) if (v === m.id) moved.set(k, id)
    moved.set(m.id, id)
    const p = join(to, 'problem.json')
    write(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), folder: id }, null, 2))
  }
}

/** Removes a problem only if nothing was ever put in it. */
export function discardIfEmpty(id: string): boolean {
  const meta = readMeta(id)
  const dir = dirOf(id)
  if (meta.url || meta.constraints.trim() || meta.shape.trim() || meta.timer?.ms || meta.timer?.since) return false
  for (const f of readdirSync(dir)) {
    if (f === 'problem.json') continue
    if (f === 'tests' && !readdirSync(join(dir, f)).length) continue
    if (f === 'board.json') try { if (JSON.parse(readFileSync(join(dir, f), 'utf8')).objs.length === 0) continue } catch { /* keep it */ }
    return false
  }
  rmSync(dir, { recursive: true })
  where.delete(meta.id)
  return true
}

/** Deleting moves the folder to workspace/.trash, so it can be undone. */
export function trash(id: string): string {
  const real = readMeta(id).id
  const key = `${real}~${Date.now()}`
  mkdirSync(TRASH, { recursive: true })
  move(dirOf(real), join(TRASH, key))
  where.delete(real)
  return key
}
export function restore(key: string): Meta {
  if (!/^[a-z0-9-]+~\d+$/.test(key) || !existsSync(join(TRASH, key))) throw new NotFound('That problem is no longer in the trash')
  const id = freeId(key.split('~')[0]!), from = join(TRASH, key), to = join(ROOT, KIND_DIRS[kindIn(from)], id)
  mkdirSync(dirname(to), { recursive: true })
  move(from, to)
  where.set(id, to)
  return readMeta(id)
}

export type NewProblem = Partial<Pick<Meta, 'kind' | 'trusted' | 'name' | 'group' | 'url' | 'timeLimit' | 'memoryLimit' | 'constraints' | 'place'>> & { statement?: string; lesson?: Lesson; tests?: { input: string; output: string }[] }

export function create(p: NewProblem): Meta {
  // Importing the same problem twice reopens it instead of making a copy.
  if (p.url) {
    const key = problemKey(p.url)
    const all = list()
    const same = all.find(m => m.url && problemKey(m.url) === key)
    if (same) return same
    // It may have been started by pasting its statement, which carries no link.
    const named = (p.name ?? '').trim().toLowerCase()
    const pasted = all.find(m => m.kind === 'problem' && !m.url && named && m.name.trim().toLowerCase() === named)
    if (pasted) return patchMeta(pasted.id, { url: p.url, group: pasted.group || p.group || judgeOf(p.url) })
  }
  const name = (p.name ?? '').trim() || 'Untitled'
  const id = freeId(slugOf(name))
  const kind = p.kind === 'board' || p.kind === 'lesson' ? p.kind : 'problem', dir = join(ROOT, KIND_DIRS[kind], id)
  mkdirSync(join(dir, 'tests'), { recursive: true })
  where.set(id, dir)
  write(join(dir, 'problem.json'), JSON.stringify({ ...DEFAULTS, created: new Date().toISOString(), folder: id }, null, 2))
  const tests = (p.tests ?? []).filter(t => typeof t?.input === 'string' && typeof t?.output === 'string')
  for (const t of tests) writeTest(id, { input: t.input, output: t.output })
  if (p.lesson) writeLesson(id, p.lesson)
  if (typeof p.statement === 'string' && p.statement) writeStatement(id, p.statement)
  const constraints = typeof p.constraints === 'string' ? p.constraints : ''
  // Made while looking inside a folder, it goes in that folder, if it is still there.
  const place = p.place && readFolders().some(f => f.id === p.place) ? p.place : undefined
  return patchMeta(id, { ...p, place, name, shape: inferShape(tests.map(t => t.input), constraints) ?? '' })
}
