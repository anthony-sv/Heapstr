import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readClangd } from '../shared/hover.ts'
import type { Hover, Problem } from '../shared/hover.ts'
import { exec } from './exec.ts'
import { readCompile } from './library.ts'
import { cppHome, visualStudio, which } from './toolchains.ts'

// What VS Code knows about C++ comes from clangd. It is asked about the code that is open, with the headers of the same
// GCC that compiles it. Without clangd the editor still has the sheet in shared/stl.ts.

const win = process.platform === 'win32'
/** It holds a few hundred MB, so it stops when nobody has asked for a while. */
const IDLE = 10 * 60_000
const ANSWER = 40_000

async function findClangd(): Promise<string | null> {
  const here = await which('clangd')
  if (here) return here
  const at = win ? [...(await visualStudio()).map(d => join(d, 'VC', 'Tools', 'Llvm', 'x64', 'bin', 'clangd.exe')), 'C:\\Program Files\\LLVM\\bin\\clangd.exe'] : ['/opt/homebrew/opt/llvm/bin/clangd', '/usr/local/opt/llvm/bin/clangd']
  return at.find(p => existsSync(p)) ?? null
}

/** Everything contest code includes. What GCC reads for these is all that is copied out of WSL. */
const USED = ['bits/stdc++.h', 'ext/pb_ds/assoc_container.hpp', 'ext/pb_ds/tree_policy.hpp', 'ext/pb_ds/trie_policy.hpp', 'ext/pb_ds/priority_queue.hpp', 'ext/pb_ds/hash_policy.hpp', 'ext/rope', 'ext/numeric', 'ext/algorithm', 'sys/resource.h', 'sys/time.h', 'sys/stat.h', 'sys/mman.h', 'unistd.h', 'fcntl.h', 'pthread.h']

/**
 * The headers GCC uses in WSL, copied once to a folder here: reading them through \\wsl.localhost takes 15 seconds.
 * They stay for the next start, in a folder named after the version.
 */
async function wslHeaders(gpp: string): Promise<string[]> {
  const v = (await exec('wsl.exe', ['-e', gpp, '-dumpfullversion'], { timeout: 30_000 })).stdout.trim()
  if (!/^[\d.]+$/.test(v)) throw new Error("GCC in WSL didn't answer")
  const dir = join(tmpdir(), `heapstr-headers-1-${v}`), done = join(dir, 'include')
  const major = v.split('.')[0]!
  if (!existsSync(done)) {
    const fresh = `${dir}-${process.pid}`
    rmSync(fresh, { recursive: true, force: true })
    mkdirSync(fresh, { recursive: true })
    // The list comes from GCC itself. Its own few (stddef.h and such) are left out: clangd brings those.
    const script = `set -e; cd / && for h in ${USED.join(' ')}; do echo "#if __has_include(<$h>)"; echo "#include <$h>"; echo "#endif"; done | ${gpp} -std=gnu++23 -M -x c++ - | tr -s ' \\\\' '\\n' | grep '^/usr/include/' | xargs -r realpath -s | sort -u | tar czhf - -T - 2>/dev/null | base64 -w0`
    const r = await exec('wsl.exe', ['-e', 'bash', '-c', script], { timeout: 60_000 })
    if (r.exit !== 0 || !r.stdout) throw new Error(`Copying the headers failed: ${r.stderr.slice(0, 500)}`)
    writeFileSync(join(fresh, 'h.tgz'), Buffer.from(r.stdout, 'base64'))
    // The tar that comes with Windows, whatever else is on the PATH.
    const t = await exec(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xzf', 'h.tgz'], { cwd: fresh, timeout: 60_000 })
    if (t.exit !== 0) throw new Error(`Unpacking the headers failed: ${t.stderr.slice(0, 500)}`)
    mkdirSync(dir, { recursive: true })
    try { renameSync(join(fresh, 'usr', 'include'), done) } catch (e) { if (!existsSync(done)) throw e }
    rmSync(fresh, { recursive: true, force: true })
  }
  const target = readdirSync(done).find(d => /-linux-gnu$/.test(d)) ?? 'x86_64-linux-gnu'
  return [`--target=${target}`, '-nostdinc++', ...[`c++/${major}`, `${target}/c++/${major}`, `c++/${major}/backward`, target, ''].flatMap(p => ['-isystem', join(done, p)])]
}
async function flags(): Promise<string[]> {
  const home = await cppHome(), c = readCompile()
  const own = [`-std=gnu++${c.std}`, ...(c.local ? ['-DLOCAL'] : []), ...c.extra.split(' ').filter(f => /^-[DU]/.test(f)), '-Wno-everything']
  if (home?.wsl) return [...own, ...await wslHeaders(home.gpp)]
  if (!home) return own
  // The folders GCC itself looks in, so it finds the same <bits/stdc++.h>.
  const r = await exec(home.gpp, ['-E', '-v', '-x', 'c++', '-'], { timeout: 15_000 })
  if (/clang version/.test(r.stderr)) return own
  const list = /search starts here:\s*\n([\s\S]*?)End of search list/.exec(r.stderr.slice(r.stderr.indexOf('#include <...>')))?.[1] ?? ''
  const dirs = list.split('\n').map(l => l.trim()).filter(d => d && !/[\\/]lib[\\/]gcc[\\/].*[\\/]include(-fixed)?$/.test(d))
  return [...own, ...(win ? ['--target=x86_64-w64-mingw32'] : []), ...(dirs.length ? ['-nostdinc++', ...dirs.flatMap(d => ['-isystem', d])] : [])]
}

type Running = { ask(method: string, params: unknown): Promise<any>; tell(method: string, params: unknown): void; stop(): void; /** what is wrong with a version, or null when newer code came in between */ checked(version: number): Promise<any[] | null>; dead: boolean; key: string }

function start(exe: string, key: string): Running {
  const child: ChildProcessWithoutNullStreams = spawn(exe, ['--log=error', '--background-index=false', '--clang-tidy=false', '--header-insertion=never', '--pch-storage=memory', '--enable-config=false', '-j=2'], { windowsHide: true, cwd: tmpdir() })
  const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(), checks = new Map<number, (d: any[] | null) => void>()
  let rest: Buffer = Buffer.alloc(0), id = 0, last: { version: number; found: any[] } | null = null
  const send = (m: object) => { const b = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...m })); child.stdin.write(`Content-Length: ${b.length}\r\n\r\n`); child.stdin.write(b) }
  const got = (m: any) => {
    if (m.id !== undefined && m.method) return send({ id: m.id, result: null })
    if (m.id !== undefined) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result) }
    if (m.method === 'textDocument/publishDiagnostics') { last = { version: m.params.version, found: m.params.diagnostics }; for (const [v, f] of checks) if (v <= last.version) { checks.delete(v); f(v === last.version ? last.found : null) } }
  }
  child.stdout.on('data', (b: Buffer) => {
    rest = Buffer.concat([rest, b])
    for (;;) {
      const i = rest.indexOf('\r\n\r\n'), n = i < 0 ? 0 : Number(/Content-Length: (\d+)/i.exec(rest.toString('latin1', 0, i))?.[1])
      if (i < 0 || rest.length < i + 4 + n) return
      const text = rest.toString('utf8', i + 4, i + 4 + n)
      rest = rest.subarray(i + 4 + n)
      got(JSON.parse(text))
    }
  })
  child.stderr.resume()
  child.stdin.on('error', () => { /* reported by close */ })
  const over = () => { run.dead = true; for (const w of waiting.values()) w.no(new Error('clangd stopped')); waiting.clear(); for (const f of checks.values()) f([]); checks.clear() }
  child.on('close', over)
  child.on('error', over)
  const run: Running = {
    key, dead: false,
    ask: (method, params) => new Promise((ok, no) => {
      if (run.dead) return no(new Error('clangd stopped'))
      const n = ++id, t = setTimeout(() => { waiting.delete(n); no(new Error('clangd took too long')) }, ANSWER), end = <T,>(f: (x: T) => void) => (x: T) => { clearTimeout(t); f(x) }
      waiting.set(n, { ok: end(ok), no: end(no) })
      send({ id: n, method, params })
    }),
    tell: (method, params) => { if (!run.dead) send({ method, params }) },
    checked: version => new Promise(ok => {
      if (run.dead) return ok([])
      if (last && last.version >= version) return ok(last.version === version ? last.found : null)
      const t = setTimeout(() => { checks.delete(version); ok([]) }, ANSWER)
      checks.set(version, d => { clearTimeout(t); ok(d) })
    }),
    stop: () => child.kill(),
  }
  return run
}

const FILE = pathToFileURL(join(tmpdir(), 'heapstr-open.cpp')).href
let server: Promise<Running | null> | null = null, now: Running | null = null, idle: ReturnType<typeof setTimeout> | undefined
let shown = { version: 0, code: null as string | null }, exe: Promise<string | null> | null = null, failures = 0

const boot = async (key: string): Promise<Running | null> => {
  const path = await (exe ??= findClangd())
  if (!path) return null
  const args = await flags(), s = start(path, key)
  shown = { version: 0, code: null }
  await s.ask('initialize', { processId: process.pid, rootUri: null, capabilities: { textDocument: { hover: { contentFormat: ['markdown'] }, publishDiagnostics: { versionSupport: true } } }, initializationOptions: { fallbackFlags: args } })
  s.tell('initialized', {})
  return (now = s)
}
/** The running clangd with the settings of now, started if it has to be. Null when there is none, or it keeps failing. */
async function clangd(): Promise<Running | null> {
  clearTimeout(idle)
  idle = setTimeout(stopClangd, IDLE)
  idle.unref()
  const key = JSON.stringify(readCompile())
  const old = await server?.catch(() => null)
  if (old && !old.dead && old.key === key) return old
  if (failures > 3) return null
  if (old && !old.dead) old.stop()
  else if (old?.dead) failures++
  // Someone else may have started it while this waited.
  if (now && !now.dead && now.key === key) return now
  server = boot(key)
  return server.catch(e => { failures++; server = null; console.error(`clangd: ${(e as Error).message}`); return null })
}
export function stopClangd() { clearTimeout(idle); now?.stop(); now = null; server = null }

const open = (s: Running, code: string) => {
  if (shown.code === code) return shown.version
  const version = shown.version + 1
  if (shown.code === null) s.tell('textDocument/didOpen', { textDocument: { uri: FILE, languageId: 'cpp', version, text: code } })
  else s.tell('textDocument/didChange', { textDocument: { uri: FILE, version }, contentChanges: [{ text: code }], wantDiagnostics: true })
  shown = { version, code }
  return version
}
let turn: Promise<unknown> = Promise.resolve()
/** One start at a time, so two questions don't start two of them. */
const ready = () => { const next = turn.then(clangd, clangd); turn = next.catch(() => null); return next }

/** Gets it going with the code that is open, so that the first question is answered at once. */
export async function warmClangd(code: string): Promise<{ found: boolean }> {
  const s = await ready()
  if (s) open(s, code)
  return { found: !!s }
}
/** What is at a place. Lines and columns count from 0. */
export async function hoverCpp(code: string, line: number, character: number): Promise<Hover | null> {
  const s = await ready()
  if (!s) return null
  open(s, code)
  const h = await s.ask('textDocument/hover', { textDocument: { uri: FILE }, position: { line, character } }).catch(() => null)
  return typeof h?.contents?.value === 'string' ? readClangd(h.contents.value) : null
}
/** What wouldn't compile. Clang isn't GCC, so where the two are known to differ it stays quiet. */
export async function checkCpp(code: string): Promise<{ problems: Problem[] | null }> {
  const s = await ready()
  if (!s) return { problems: [] }
  const found = await s.checked(open(s, code))
  if (!found) return { problems: null }
  const all = found.filter(d => d.severity === 1)
  // A header that wasn't found makes everything after it look wrong.
  if (all.some(d => d.code === 'pp_file_not_found' || /file not found/.test(d.message))) return { problems: [] }
  return { problems: all.slice(0, 50).map(d => ({ line: d.range.start.line, from: d.range.start.character, toLine: d.range.end.line, to: d.range.end.character, message: String(d.message).split('\n')[0]!.replace(/ \(fix(es)? available\)$/, '') })) }
}
