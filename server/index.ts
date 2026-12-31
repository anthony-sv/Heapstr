import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { isSlot, isSolution } from '../shared/types.ts'
import type { Lang, Slot } from '../shared/types.ts'
import { generateOne, runScratch, runTests, stress } from './judge.ts'
import { openInEditor } from './open.ts'
import { formatCode } from './format.ts'
import { readCompile, readKeys, readLibrary, readTemplates, removeSnippet, saveSnippet, setCompile, setFolder, setKeys, setTemplate } from './library.ts'
import { checkCpp, extractCpp, hoverCpp, namesCpp, renameCpp, stopClangd, warmClangd } from './clangd.ts'
import { traceCpp, traceCsharp, warmUp } from './record.ts'
import * as store from './store.ts'
import { canDebug, cleanup, debugCpp, langOf, listToolchains, tracePython } from './toolchains.ts'

const PORT = Number(process.env.PORT ?? 4700)
// One of the ports Competitive Companion posts to out of the box.
const IMPORT_PORT = Number(process.env.HEAPSTR_IMPORT_PORT ?? 10043)
const DEV = process.argv.includes('--dev')
const MAX_BODY = 64 * 2 ** 20

class Bad extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const listeners = new Set<ServerResponse>()
const broadcast = (data: unknown) => { for (const r of listeners) r.write(`data: ${JSON.stringify(data)}\n\n`) }

async function body(req: IncomingMessage): Promise<any> {
  const parts: Buffer[] = []
  let size = 0
  for await (const b of req) { size += b.length; if (size > MAX_BODY) throw new Bad(413, 'Too large'); parts.push(b) }
  try { return JSON.parse(Buffer.concat(parts).toString() || '{}') } catch { throw new Bad(400, 'Expected JSON') }
}
const json = (res: ServerResponse, data: unknown, status = 200) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

/**
 * This server compiles and runs code, so no other website may talk to it.
 * The Host check stops DNS rebinding; the Origin check stops cross-site requests.
 */
function guard(req: IncomingMessage) {
  const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]
  if (!hosts.includes(req.headers.host ?? '')) throw new Bad(403, 'Forbidden')
  const origin = req.headers.origin
  if (origin && !hosts.some(h => origin === `http://${h}`)) throw new Bad(403, 'Forbidden')
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') throw new Bad(403, 'Forbidden')
  if (req.method !== 'GET' && !(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Bad(415, 'Expected JSON')
}

async function stream(res: ServerResponse, work: (emit: (e: unknown) => void, stopped: () => boolean) => Promise<void>) {
  let closed = false
  res.on('close', () => { closed = true })
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  const emit = (e: unknown) => { if (!closed) res.write(JSON.stringify(e) + '\n') }
  try { await work(emit, () => closed) } catch (e) { emit({ type: 'error', message: (e as Error).message }) }
  res.end()
}

/** Fetches a picture someone pasted the address of, so it is kept here and the board works offline. */
async function download(address: string): Promise<Uint8Array> {
  let url: URL
  try { url = new URL(address) } catch { throw new Bad(400, "That isn't an address") }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Bad(400, 'Only web addresses work')
  const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { accept: 'image/*' } }).catch(() => null)
  if (!r?.ok || !r.body) throw new Bad(400, "Couldn't get the picture from there")
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of r.body as AsyncIterable<Uint8Array>) {
    size += part.length
    if (size > store.MAX_IMAGE) throw new Bad(400, 'That picture is bigger than 25 MB')
    parts.push(part)
  }
  return Buffer.concat(parts)
}

const slotOf = (s: unknown): Slot => { if (!isSlot(s)) throw new Bad(400, 'Unknown slot'); return s }

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  guard(req)
  const [, , a, id, sub, arg] = path.split('/').map(decodeURIComponent)
  const is = (m: string) => req.method === m
  if (a === 'toolchains' && is('GET')) return json(res, await listToolchains())
  if (a === 'debug' && is('GET')) return json(res, { available: await canDebug() })
  if (a === 'events' && is('GET')) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    res.write(': hello\n\n')
    listeners.add(res)
    res.on('close', () => listeners.delete(res))
    return
  }
  if (a === 'lessons') {
    if (!id && is('GET')) return json(res, store.shippedLessons())
    if (id && is('POST')) return json(res, store.copyLesson(id), 201)
  }
  if (a === 'trace' && is('POST')) {
    const b = await body(req)
    if (typeof b.code !== 'string' || typeof b.input !== 'string') throw new Bad(400, 'Bad code')
    return json(res, await (b.lang === 'cpp' ? traceCpp(b.code, b.input, typeof b.toolchain === 'string' ? b.toolchain : undefined) : b.lang === 'csharp' ? traceCsharp(b.code, b.input) : tracePython(b.code, b.input)))
  }
  if (a === 'scratch' && is('POST')) {
    const b = await body(req)
    if (typeof b.toolchain !== 'string' || typeof b.code !== 'string' || typeof b.input !== 'string') throw new Bad(400, 'Bad code')
    return json(res, await runScratch(b.toolchain, b.code, b.input))
  }
  if (a === 'compile') {
    if (!id && is('GET')) return json(res, readCompile())
    if (!id && is('PUT')) {
      const b = await body(req), c: Record<string, unknown> = {}
      if (b.std !== undefined) c.std = String(b.std)
      for (const k of ['local', 'warnings'] as const) if (b[k] !== undefined) { if (typeof b[k] !== 'boolean') throw new Bad(400, 'Bad setting'); c[k] = b[k] }
      if (b.extra !== undefined) { if (typeof b.extra !== 'string' || b.extra.length > 500) throw new Bad(400, 'Bad flags'); c.extra = b.extra.trim() }
      try { return json(res, setCompile(c)) } catch (e) { throw new Bad(400, (e as Error).message) }
    }
  }
  if (a === 'keys') {
    if (is('GET')) return json(res, readKeys())
    if (is('PUT')) return json(res, setKeys(await body(req)))
  }
  if (a === 'format' && is('POST')) {
    const b = await body(req)
    if (!store.LANGS.includes(b.lang) || typeof b.code !== 'string' || b.code.length > 1_000_000 || ![2, 4, 8].includes(b.tab)) throw new Bad(400, 'Bad code')
    return json(res, await formatCode(b.lang, b.code, { tab: b.tab, braces: b.braces === 'next' ? 'next' : 'same' }))
  }
  if (a === 'clangd' && is('POST')) {
    const b = await body(req), place = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0
    if (typeof b.code !== 'string' || b.code.length > 1_000_000) throw new Bad(400, 'Bad code')
    if (id === 'warm') return json(res, await warmClangd(b.code))
    if (id === 'check') return json(res, await checkCpp(b.code))
    if (id === 'hover' && place(b.line) && place(b.column)) return json(res, { hover: await hoverCpp(b.code, b.line, b.column) })
    if (id === 'names' && place(b.at)) return json(res, { names: await namesCpp(b.code, b.at) })
    if (id === 'rename' && place(b.at) && typeof b.name === 'string') return json(res, { found: await renameCpp(b.code, b.at, b.name.slice(0, 200)) })
    if (id === 'extract' && place(b.from) && place(b.to) && [2, 4, 8].includes(b.tab)) return json(res, await extractCpp(b.code, b.from, b.to, { tab: b.tab, braces: b.braces === 'next' ? 'next' : 'same' }))
  }
  if (a === 'templates') {
    if (!id && is('GET')) return json(res, readTemplates())
    if (id && is('PUT')) {
      const b = await body(req)
      if (!store.LANGS.includes(id as never) || (b.code !== null && typeof b.code !== 'string')) throw new Bad(400, 'Bad starting code')
      try { return json(res, setTemplate(id as never, b.code)) } catch (e) { throw new Bad(400, (e as Error).message) }
    }
  }
  if (a === 'library') {
    if (!id && is('GET')) return json(res, readLibrary())
    const b = await body(req)
    const text = (...keys: string[]) => { if (keys.some(k => typeof b[k] !== 'string')) throw new Bad(400, 'Bad snippet') }
    try {
      if (id === 'folder' && is('PUT')) { text('path'); return json(res, setFolder(b.path)) }
      if (id === 'own' && is('PUT')) {
        text('title', 'about', 'code')
        if (!store.LANGS.includes(b.lang) || !Array.isArray(b.needs) || !b.needs.every((n: unknown) => typeof n === 'string' && /^[\w./-]+$/.test(n)) || (b.file !== undefined && typeof b.file !== 'string') || (b.where !== undefined && b.where !== 'cursor' && b.where !== 'top')) throw new Bad(400, 'Bad snippet')
        return json(res, { file: saveSnippet(b) })
      }
      if (id === 'own' && is('DELETE')) { text('file'); removeSnippet(b.file); return json(res, {}) }
    } catch (e) { throw e instanceof Bad ? e : new Bad(400, (e as Error).message) }
  }
  if (a === 'images') {
    if (id && is('GET')) {
      const f = store.imageFile(id)
      if (!f) throw new Bad(404, 'No such picture')
      // Named by what is in it, so it never changes.
      res.writeHead(200, { 'content-type': f.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" })
      return void createReadStream(f.file).pipe(res)
    }
    if (!id && is('POST')) {
      const b = await body(req)
      const bytes = typeof b.data === 'string' ? Buffer.from(b.data, 'base64') : typeof b.url === 'string' ? await download(b.url) : null
      if (!bytes) throw new Bad(400, 'Send a picture or its address')
      try { return json(res, { src: store.saveImage(bytes) }, 201) } catch (e) { throw new Bad(400, (e as Error).message) }
    }
  }
  if (a === 'folders') {
    if (!id && is('GET')) return json(res, store.readFolders())
    if (!id && is('POST')) { const b = await body(req); return json(res, store.makeFolder(b.name, b.parent), 201) }
    if (id && is('PATCH')) return json(res, store.changeFolder(id, await body(req)))
    if (id === 'restore' && is('POST')) return json(res, store.restoreFolders((await body(req)).folders))
    if (id && is('DELETE')) return json(res, store.deleteFolder(id, new URL(req.url!, 'http://x').searchParams.has('everything')))
  }
  if (a === 'trash' && id && is('POST')) return json(res, store.restore(id))
  if (a === 'problems') {
    if (!id) {
      if (is('GET')) return json(res, store.library())
      if (is('POST') && new URL(req.url!, 'http://x').searchParams.has('tidy')) { store.tidyFolders(); return json(res, store.library()) }
      if (is('POST')) return json(res, store.create(await body(req)), 201)
    } else if (!sub) {
      if (is('GET')) return json(res, store.readProblem(id))
      if (is('PATCH')) return json(res, store.patchMeta(id, await body(req)))
      if (is('DELETE')) return json(res, { key: store.trash(id) })
    } else if (sub === 'discard' && is('POST')) {
      return json(res, { discarded: store.discardIfEmpty(id) })
    } else if (sub === 'code' && is('PUT')) {
      const b = await body(req)
      if (!store.LANGS.includes(b.lang as Lang) || typeof b.text !== 'string') throw new Bad(400, 'Bad code update')
      store.writeCode(id, slotOf(b.slot), b.lang, b.text)
      return json(res, {})
    } else if (sub === 'code' && is('DELETE')) {
      try { store.deleteCode(id, slotOf((await body(req)).slot)) } catch (e) { throw e instanceof Bad ? e : new Bad(400, (e as Error).message) }
      return json(res, {})
    } else if (sub === 'board' && is('PUT')) {
      store.writeBoard(id, await body(req))
      return json(res, {})
    } else if (sub === 'lesson' && is('PUT')) {
      store.writeLesson(id, await body(req))
      return json(res, {})
    } else if (sub === 'statement' && is('PUT')) {
      const b = await body(req)
      if (typeof b.text !== 'string') throw new Bad(400, 'Bad statement')
      store.writeStatement(id, b.text)
      return json(res, {})
    } else if (sub === 'tests') {
      if (is('POST') || is('PUT')) {
        const b = await body(req)
        if (typeof b.input !== 'string' || typeof b.output !== 'string') throw new Bad(400, 'Bad test')
        return json(res, store.writeTest(id, { id: is('PUT') ? arg : undefined, input: b.input, output: b.output, note: typeof b.note === 'string' ? b.note : undefined }))
      }
      if (is('DELETE') && arg) { store.deleteTest(id, arg); return json(res, {}) }
    } else if (sub === 'run' && is('POST')) {
      const b = await body(req)
      if (b.slot === 'checker' || b.slot === 'generator') throw new Bad(400, 'This runs together with a solution')
      const meta = store.readMeta(id)
      const tests = store.readTests(id).filter(t => !Array.isArray(b.tests) || b.tests.includes(t.id))
      return stream(res, (emit, stopped) => runTests(meta, slotOf(b.slot), tests, emit, stopped))
    } else if (sub === 'open' && is('POST')) {
      const b = await body(req)
      if (!store.LANGS.includes(b.lang as Lang) || typeof b.starter !== 'string') throw new Bad(400, 'Bad request')
      const { dir, file } = store.openElsewhere(id, slotOf(b.slot), b.lang, b.starter)
      await openInEditor(dir, file)
      return json(res, {})
    } else if (sub === 'generate' && is('POST')) {
      const b = await body(req)
      const seed = Math.floor(Number(b.seed)), size = Math.floor(Number(b.size))
      if (!(seed >= 0 && seed <= 1e9 && size >= 1 && size <= 1e9)) throw new Bad(400, 'The size has to be between 1 and 10^9')
      return json(res, await generateOne(store.readMeta(id), seed, size))
    } else if (sub === 'debug' && is('POST')) {
      const b = await body(req)
      const slot = slotOf(b.slot), t = store.readTests(id).find(x => x.id === b.test)
      const source = store.readCode(id, slot, 'cpp')
      if (!t || !source || await langOf(store.toolOf(store.readMeta(id), slot)) !== 'cpp') throw new Bad(400, 'Debug runs need a C++ solution and a test')
      return json(res, await debugCpp(source, t.input))
    } else if (sub === 'stress' && is('POST')) {
      const b = await body(req)
      const meta = store.readMeta(id)
      const total = Math.min(5000, Math.max(10, Number(b.total) || 300))
      const solution = b.solution === undefined ? 'solution' : slotOf(b.solution)
      if (!isSolution(solution)) throw new Bad(400, 'Pick a solution to stress test')
      return stream(res, (emit, stopped) => stress(meta, total, emit, stopped, solution))
    }
  }
  throw new Bad(404, 'Not found')
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
function serveStatic(res: ServerResponse, path: string) {
  const dist = resolve('dist')
  let file = normalize(join(dist, path))
  if (!file.startsWith(dist + sep) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html')
  if (!existsSync(file)) return json(res, { error: 'Not built yet. Run "pnpm build", or use "pnpm dev".' }, 503)
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}

const server = createServer()
const vite = DEV ? await (await import('vite')).createServer({ configFile: resolve('vite.config.ts'), server: { middlewareMode: true, hmr: { server } }, appType: 'spa' }) : null

const onError = (res: ServerResponse, e: unknown) => {
  const status = e instanceof Bad ? e.status : e instanceof store.NotFound ? 404 : 500
  if (status === 500) console.error(e)
  if (!res.headersSent) json(res, { error: (e as Error).message }, status)
  else res.end()
}

server.on('request', (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  if (path.startsWith('/api/')) api(req, res, path).catch(e => onError(res, e))
  else if (vite) vite.middlewares(req, res)
  else serveStatic(res, path)
})

// Imports arrive on their own port, which can only create problems and never runs anything.
const importer = createServer((req, res) => {
  const origin = req.headers.origin
  const fromPage = origin && !/^(chrome|moz|safari-web)-extension:/.test(origin)
  if (req.method !== 'POST' || fromPage) { res.writeHead(403); return void res.end() }
  body(req).then(b => {
    if (typeof b.name !== 'string' || !Array.isArray(b.tests)) throw new Bad(400, 'Not a problem')
    const url = typeof b.url === 'string' && /^https?:\/\//.test(b.url) ? b.url : ''
    const meta = store.create({ name: b.name, group: String(b.group ?? ''), url, timeLimit: b.timeLimit, memoryLimit: b.memoryLimit, tests: b.tests })
    console.log(`Imported ${meta.name}`)
    broadcast({ type: 'imported', id: meta.id })
    json(res, {})
  }).catch(e => onError(res, e))
})
importer.on('error', e => console.warn(`Problem import is off: ${(e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `port ${IMPORT_PORT} is in use` : e.message}`))

server.on('error', e => { console.error(`Couldn't start on port ${PORT}: ${e.message}`); cleanup(); process.exit(1) })
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Heapstr   http://localhost:${PORT}\nProblems  ${store.ROOT}`)
  listToolchains().then(t => console.log(`Languages ${t.map(x => x.label).join(', ') || 'none found'}`)).then(warmUp, () => { /* the first recording waits a little longer */ })
})
importer.listen(IMPORT_PORT, '127.0.0.1')
// Code saved in another editor shows up here at once.
// Older workspaces kept everything at the top; this sorts them into problems, boards and lessons.
store.scan()
// Unused pictures: at once on start, when no page can still undo, then after a while.
try { store.sweepImages(0) } catch (e) { console.warn(`Couldn't tidy pictures: ${(e as Error).message}`) }
setInterval(() => { try { store.sweepImages() } catch { /* next time */ } }, 10 * 60_000).unref()
try { store.watchCode(e => broadcast({ type: 'code', ...e })) } catch (e) { console.warn(`Changes from other editors show up only when you come back to the window: ${(e as Error).message}`) }

let closing = false
const quit = () => { if (closing) return; closing = true; stopClangd(); cleanup(); process.exit(0) }
process.on('SIGINT', quit)
process.on('SIGTERM', quit)
