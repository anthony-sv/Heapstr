import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { cutRounds, FOLD, FOLD_MS } from '../shared/lesson.ts'
import type { Trace } from '../shared/lesson.ts'
import { readHints } from '../shared/hints.ts'
import type { DebugResult, Lang, Toolchain } from '../shared/types.ts'
import { exec, WslShell } from './exec.ts'
import { explainDebug } from './debug.ts'
import type { ExecResult } from './exec.ts'
import { readCompile } from './library.ts'

/** `files` are written next to the program, and their names are passed to it as arguments. `args` are plain numbers passed instead. */
type RunOptions = { input: string; timeout: number; memoryMb: number; files?: [name: string, text: string][]; args?: number[] }
export type Program = { run(o: RunOptions): Promise<ExecResult> }
export type Built = { ok: true; program: Program; /** what the compiler warned about */ warnings?: string } | { ok: false; log: string }
type Impl = Toolchain & { /** the compiler's name inside WSL */ gpp?: string; /** gets ready to record, in the background */ prepare?(header: string): void; /** `header` goes in front of a program that writes down its own steps. It's built for checks instead of speed. `plain` builds a tool of Heapstr's own, without your settings. */ build(source: string, dir: string, header?: string, plain?: boolean): Promise<Built> }

const work = mkdtempSync(join(tmpdir(), 'heapstr-'))
export const wsl = new WslShell()
/** What has been built in WSL's temporary folder, besides programs. */
let prepared: Promise<ExecResult> | null = null, meterIn: Promise<boolean> | null = null, shells = 0
/**
 * Call before trusting anything built in WSL. An open shell also keeps WSL from closing, which it does after some idle
 * seconds. If it had to be opened again, WSL may have emptied its temporary folder, so everything is built again.
 */
function wakeWsl() {
  wsl.start()
  if (wsl.starts === shells) return
  shells = wsl.starts
  prepared = meterIn = null
  checkedInWsl.clear()
  cache.clear()
}
const win = process.platform === 'win32'
const COMPILE_MS = 60_000

const first = (s: string) => s.trim().split(/\r?\n/)[0] ?? ''
const quick = (cmd: string, args: string[], timeout = 15_000) => exec(cmd, args, { timeout })
export const which = async (cmd: string) => {
  const r = await quick(win ? 'where.exe' : 'which', [cmd])
  return r.exit === 0 ? r.stdout.trim().split(/\r?\n/).filter(p => !p.includes('WindowsApps'))[0] ?? null : null
}
const native = (cmd: string, args: (o: RunOptions) => string[], cwd: string): Program => ({
  run: async o => {
    for (const [name, text] of o.files ?? []) writeFileSync(join(cwd, name), text)
    const all = [...args(o), ...(o.files ?? []).map(f => f[0]), ...(o.args ?? []).map(String)]
    const meter = await meterHere()
    if (!meter) return exec(cmd, all, { cwd, input: o.input, timeout: o.timeout })
    const file = join(cwd, '.mem')
    rmSync(file, { force: true })
    const r = await exec(meter, [file, cmd, ...all], { cwd, input: o.input, timeout: o.timeout })
    // The meter writes the memory, and on Windows also the time from start to end of your program alone.
    const [kb, ms] = (existsSync(file) ? readFileSync(file, 'utf8') : '').trim().split(' ').map(Number)
    if (!(kb! > 0)) return r
    return { ...r, kb: kb!, ...(ms! >= 0 && !r.timedOut ? { ms: ms! } : {}) }
  },
})

/** C++ flags from the settings. `header` builds are for recording and checks, which bring their own. */
const gccFlags = () => {
  const c = readCompile()
  return [`-std=gnu++${c.std}`, '-O2', ...(c.local ? ['-DLOCAL'] : []), ...(c.warnings ? WARNINGS : []), ...c.extra.split(' ').filter(Boolean)]
}
export const WARNINGS = ['-Wall', '-Wextra', '-Wshadow']
const localFlag = () => (readCompile().local ? ['-DLOCAL'] : [])

// Memory is measured by a small program that starts yours and asks the system how much it used. See memrun.cpp.
let meter: Promise<string | null> | null = null
/** The memory meter for programs run directly on this computer, built once with a C++ compiler that is here. */
const meterHere = () => (meter ??= (async () => {
  const tc = (await impls()).find(t => t.id === 'gcc') ?? (await impls()).find(t => t.id === 'msvc')
  if (!tc) return null
  const dir = join(work, 'memrun')
  mkdirSync(dir, { recursive: true })
  const b = await tc.build(readFileSync(join(import.meta.dirname, win ? 'memrun-win.cpp' : 'memrun.cpp'), 'utf8'), dir, undefined, true)
  return b.ok ? join(dir, win ? 'main.exe' : 'main') : null
})().catch(() => null))
/** What a failed command said, for the server's own output. */
const describe = (r: ExecResult) => `exit ${r.exit}${r.timedOut ? ', out of time' : ''} after ${Math.round(r.ms)} ms\n${(r.stderr + r.stdout).trim().slice(-2000) || '(no output)'}`
const fail = (r: ExecResult): Built => ({ ok: false, log: (r.timedOut ? 'The compiler took too long.\n' : '') + (r.stderr + r.stdout).trim() })
/** Warnings only come with your own settings, so tools and recordings stay quiet. */
const warned = (text: string, mine: boolean) => (mine && readCompile().warnings && text.trim() ? { warnings: text.trim().slice(0, 20_000) } : {})

async function nativeGcc(): Promise<Impl | null> {
  const gpp = await which('g++')
  if (!gpp) return null
  const v = first((await quick(gpp, ['-dumpfullversion'])).stdout)
  return {
    id: 'gcc', lang: 'cpp', label: `GCC ${v}`,
    async build(source, dir, header, plain) {
      writeFileSync(join(dir, 'main.cpp'), inFront(header, source))
      const exe = join(dir, win ? 'main.exe' : 'main')
      const flags = plain ? ['-O2'] : header ? [...(win ? RECORD.slice(0, -2) : RECORD), ...localFlag()] : gccFlags()
      const r = await exec(gpp, [...flags, ...(win ? ['-Wl,--stack,268435456'] : []), '-o', exe, 'main.cpp'], { cwd: dir, timeout: COMPILE_MS })
      return r.exit === 0 ? { ok: true, program: plain ? { run: () => Promise.reject(new Error('A tool, not a program')) } : native(exe, () => [], dir), ...warned(r.stderr, !plain && !header) } : fail(r)
    },
  }
}

async function wslGcc(): Promise<Impl | null> {
  if (!win || !(await which('wsl'))) return null
  // Highest versioned g++ wins, so an installed g++-14 beats a default g++ 13.
  const probe = await quick('wsl.exe', ['-e', 'bash', '-c', 'for g in $(ls /usr/bin/g++-[0-9]* 2>/dev/null | sort -t- -k2 -nr) g++; do command -v $g >/dev/null && echo "$g $($g -dumpfullversion)" && break; done'], 40_000)
  const [gpp, v] = first(probe.stdout).split(' ')
  if (probe.exit !== 0 || !gpp || !v) return null
  // On its own, so that it never keeps another program waiting.
  const prepare = (header: string) => {
    wakeWsl()
    prepared ??= exec('wsl.exe', ['-e', 'bash', '-c', `mkdir -p ${wsl.home}/recorder && cd ${wsl.home}/recorder && cat > recorder.h && ${gpp} ${RECORD.join(' ')} -x c++-header -o recorder.h.gch recorder.h`], { input: `#include <bits/stdc++.h>\n${header}`, timeout: COMPILE_MS })
  }
  // The same memory meter, built inside WSL.
  const meter = () => (meterIn ??= wsl.run('memrun', `${gpp} -O2 -o memrun memrun.cpp`, { timeout: COMPILE_MS, files: [['memrun.cpp', readFileSync(join(import.meta.dirname, 'memrun.cpp'), 'utf8')]] }).then(r => r.exit === 0, () => false))
  return {
    id: 'wsl-gcc', lang: 'cpp', label: `GCC ${v} (WSL)`, gpp, prepare,
    async build(source, _dir, header) {
      const flags = header ? `${RECORD.join(' ')} ${localFlag().join(' ')} -include ../recorder/recorder.h` : gccFlags().join(' ')
      const id = createHash('sha1').update(`${flags}\0${header ?? ''}${source}`).digest('hex').slice(0, 16)
      if (header) {
        // The standard library takes longer to compile than the program, so that part is done once.
        prepare(header)
        if ((await prepared!).exit !== 0) {
          // A wsl.exe of its own has been seen to fail where the long-lived shell works, so the shell tries once more.
          console.error(`Getting the C++ recorder ready failed in its own WSL process, trying the shell instead:\n${describe(await prepared!)}`)
          prepared = wsl.run('recorder', `${gpp} ${RECORD.join(' ')} -x c++-header -o recorder.h.gch recorder.h`, { timeout: COMPILE_MS, files: [['recorder.h', `#include <bits/stdc++.h>\n${header}`]] })
          const r = await prepared
          if (r.exit !== 0) { prepared = null; console.error(`Getting the C++ recorder ready failed:\n${describe(r)}`); return fail(r) }
        }
      }
      const r = await wsl.run(id, `${gpp} ${flags} -fdiagnostics-color=never -o main main.cpp`, { timeout: COMPILE_MS, files: [['main.cpp', source]] })
      if (r.exit !== 0) return fail(r)
      const measured = await meter()
      return { ok: true, ...warned(r.stderr, !header), program: { run: o => wsl.run(id, [...(measured ? ['../memrun/memrun', '.mem'] : []), './main', ...(o.files ?? []).map(f => f[0]), ...(o.args ?? []).map(Number)].join(' '), o) } }
    },
  }
}

/** The last two need libraries that GCC for Windows doesn't have. LOCAL comes from the settings, after these. */
const RECORD = ['-std=gnu++23', '-O0', '-w', '-D_GLIBCXX_ASSERTIONS', '-ftrivial-auto-var-init=zero', '-fsanitize=undefined', '-fno-sanitize-recover=all']
const inFront = (header: string | undefined, source: string) => (header ? `${header}\n#line 1 "main.cpp"\n${source}` : source)
/** The standard you set goes in front. */
const CHECKED = ['-O1', '-g', '-fno-omit-frame-pointer', '-D_GLIBCXX_DEBUG', '-fsanitize=address,undefined', '-fno-sanitize-recover=undefined', '-fdiagnostics-color=never']
export const checkedFlags = () => [`-std=gnu++${readCompile().std}`, ...CHECKED, ...localFlag()]
const CHECKED_ENV = { ASAN_OPTIONS: 'handle_abort=1:detect_leaks=0:color=never', UBSAN_OPTIONS: 'print_stacktrace=1' }
const DEBUG_MS = 20_000
const onWsl = () => impls().then(l => l.find(t => t.id === 'wsl-gcc'))
/** The sanitizers need GCC on Linux or a Mac, which on Windows means WSL. */
export const canDebug = async () => (win ? !!(await onWsl()) : (await impls()).some(t => t.id === 'gcc'))

/** A build with bounds, overflow and memory checks on, to run on as many inputs as you like. Far slower than a normal build. */
export type Checked = { ok: true; run(input: string, ms: number): Promise<ExecResult>; close(): void } | { ok: false; log: string }
/** Checked builds in WSL that compiled, so running every test again doesn't compile again. */
const checkedInWsl = new Set<string>()

export async function checkedCpp(source: string): Promise<Checked> {
  const flags = checkedFlags()
  const failed = (r: ExecResult): Checked => ({ ok: false, log: (r.stderr + r.stdout).trim() || 'The compiler took too long.' })
  if (win) {
    const gpp = (await onWsl())?.gpp
    if (!gpp) throw new Error('Checks need GCC in WSL, and none was found.')
    wakeWsl()
    const id = 'debug-' + createHash('sha1').update(flags.join(' ') + '\0' + source).digest('hex').slice(0, 16)
    if (!checkedInWsl.has(id)) {
      const c = await wsl.run(id, `${gpp} ${flags.join(' ')} -o main main.cpp`, { timeout: COMPILE_MS, files: [['main.cpp', source]] })
      if (c.exit !== 0) return failed(c)
      checkedInWsl.add(id)
    }
    // The sanitizer can't start under the unlimited stack the shell has, nor under a memory limit.
    const vars = Object.entries(CHECKED_ENV).map(([k, v]) => `${k}=${v}`).join(' ')
    return { ok: true, close() { /* kept for the next run */ }, run: (input, ms) => wsl.run(id, `bash -c 'ulimit -Ss 262144; ${vars} exec ./main'`, { input, timeout: ms }) }
  }
  const gpp = await which('g++')
  if (!gpp) throw new Error('Checks need GCC, and none was found.')
  const dir = mkdtempSync(join(work, 'debug-'))
  writeFileSync(join(dir, 'main.cpp'), source)
  const c = await exec(gpp, [...flags, '-o', 'main', 'main.cpp'], { cwd: dir, timeout: COMPILE_MS })
  const close = () => rmSync(dir, { recursive: true, force: true })
  if (c.exit !== 0) { close(); return failed(c) }
  return { ok: true, close, run: (input, ms) => exec(join(dir, 'main'), [], { cwd: dir, input, timeout: ms, env: { ...process.env, ...CHECKED_ENV } }) }
}

/** Runs C++ with bounds, overflow and memory checks on, on one input. Nothing is judged. */
export async function debugCpp(source: string, input: string): Promise<DebugResult> {
  const c = await checkedCpp(source)
  if (!c.ok) return { found: true, line: null, title: 'This version with extra checks did not compile', log: c.log }
  try { return explainDebug(await c.run(input, DEBUG_MS), DEBUG_MS) } finally { c.close() }
}

const vswhere = join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
/** Where each Visual Studio on this computer is, the newest first. */
export const visualStudio = async () => (win && existsSync(vswhere) ? (await quick(vswhere, ['-sort', '-prerelease', '-products', '*', '-property', 'installationPath'])).stdout.split(/\r?\n/).filter(Boolean) : [])

/** Contest code includes <bits/stdc++.h>, which only GCC has, so Visual Studio gets an equivalent. */
const STD = 'algorithm any array atomic bit bitset cassert cctype cerrno cfloat charconv chrono cinttypes climits cmath compare complex concepts cstddef cstdint cstdio cstdlib cstring ctime deque exception expected filesystem format forward_list fstream functional initializer_list iomanip ios iostream istream iterator limits list locale map memory mutex new numbers numeric optional ostream print queue random ranges ratio regex set span sstream stack stdexcept streambuf string string_view system_error thread tuple type_traits typeinfo unordered_map unordered_set utility valarray variant vector'.split(' ')

async function msvc(): Promise<Impl | null> {
  if (!win || !existsSync(vswhere)) return null
  const r = await quick(vswhere, ['-latest', '-prerelease', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'])
  const vcvars = join(first(r.stdout), 'VC', 'Auxiliary', 'Build', 'vcvars64.bat')
  if (!r.stdout.trim() || !existsSync(vcvars)) return null
  const include = join(work, 'include')
  mkdirSync(join(include, 'bits'), { recursive: true })
  writeFileSync(join(include, 'bits', 'stdc++.h'), `#pragma once\n${STD.map(h => `#include <${h}>`).join('\n')}\n`)
  // vcvars64 is slow, so capture the environment it produces once.
  let env: Promise<NodeJS.ProcessEnv> | null = null
  const load = async () => {
    const bat = join(work, 'vcenv.bat')
    writeFileSync(bat, `@call "${vcvars}" >nul\r\n@set\r\n`)
    const out = (await exec('cmd.exe', ['/d', '/c', bat], { timeout: 60_000 })).stdout
    return Object.fromEntries(out.split(/\r?\n/).flatMap(l => { const i = l.indexOf('='); return i > 0 ? [[l.slice(0, i), l.slice(i + 1)]] : [] }))
  }
  return {
    id: 'msvc', lang: 'cpp', label: 'Visual Studio',
    async build(source, dir, header, plain) {
      const e = await (env ??= load())
      writeFileSync(join(dir, 'main.cpp'), inFront(header, source))
      const path = (e.Path ?? e.PATH ?? '').split(';')
      const cl = path.map(p => join(p, 'cl.exe')).find(p => existsSync(p))
      if (!cl) { env = null; return { ok: false, log: 'cl.exe was not found in the Visual Studio environment.' } }
      const s = readCompile()
      const flags = plain ? ['/O2'] : [`/std:c++${s.std === '23' ? 'latest' : s.std}`, '/O2', ...(s.local ? ['/DLOCAL'] : []), s.warnings ? '/W3' : '/W0']
      const c = await exec(cl, ['/nologo', ...flags, '/EHsc', '/utf-8', '/I', include, '/Fe:main.exe', 'main.cpp', '/link', '/STACK:268435456'], { cwd: dir, env: e, timeout: COMPILE_MS })
      if (c.exit === 0) return { ok: true, program: plain ? { run: () => Promise.reject(new Error('A tool, not a program')) } : native(join(dir, 'main.exe'), () => [], dir), ...warned(c.stdout.split(/\r?\n/).filter(l => /warning C\d+/.test(l)).join('\n'), !plain) }
      return fail(c)
    },
  }
}

async function python(): Promise<Impl | null> {
  const exe = (await which('python')) ?? (await which('python3'))
  if (!exe) return null
  const v = first((await quick(exe, ['--version'])).stdout).replace('Python ', '')
  return {
    id: 'python', lang: 'python', label: `Python ${v}`,
    async build(source, dir) {
      writeFileSync(join(dir, 'main.py'), source)
      const c = await exec(exe, ['-m', 'py_compile', 'main.py'], { cwd: dir, timeout: COMPILE_MS })
      return c.exit === 0 ? { ok: true, program: native(exe, () => ['main.py'], dir) } : fail(c)
    },
  }
}

/** Records a run of a Python program. See tracer.py. */
export async function tracePython(src: string, input: string, fold = 0, whole: Trace | null = null): Promise<Trace> {
  const exe = (await which('python')) ?? (await which('python3'))
  if (!exe) throw new Error('Stepping through code needs Python, and none was found on this computer.')
  const once = async (lasts: (number | null)[]) => {
    const { skip, quiet } = readHints(src)
    const job = { src, input, fold, skip, quiet, lasts }
    const r = await exec(exe, ['-I', '-X', 'utf8', join(import.meta.dirname, 'tracer.py')], { cwd: work, input: JSON.stringify(job), timeout: fold ? FOLD_MS : 15_000 })
    if (whole && r.timedOut) return null
    if (r.timedOut) throw new Error('This ran for over 15 seconds. Try a smaller input.')
    try { return JSON.parse(r.stdout) as Trace } catch { throw new Error(r.stderr.trim().split('\n').at(-1) || 'The recording failed.') }
  }
  const t = await once([])
  if (!t) return whole!
  if (t.cut && !fold) return tracePython(src, input, FOLD, t)
  if (!fold) return t
  t.folded = fold
  // Now that each cut's rounds are known, once more, with the last round of each recorded in full.
  const ran = cutRounds(t)
  if (!ran.some(n => n !== null && n > 0)) return t
  const again = await once(ran).catch(() => null)
  if (!again) return t
  again.folded = fold
  return again
}

type Dotnet = { dotnet: string; sdk: string; rt: string; major: string; refs: string[] }
let dotnetFound: Promise<Dotnet | null> | null = null
/** The newest .NET SDK that has the C# compiler, the runtime that goes with it, and the libraries to compile against. */
const dotnetHere = () => (dotnetFound ??= (async (): Promise<Dotnet | null> => {
  const dotnet = await which('dotnet')
  if (!dotnet) return null
  const sdks = (await quick(dotnet, ['--list-sdks'])).stdout.trim().split(/\r?\n/).flatMap(l => { const m = /^(\S+) \[(.+)\]$/.exec(l); return m ? [{ v: m[1]!, dir: join(m[2]!, m[1]!) }] : [] })
  const runtimes = (await quick(dotnet, ['--list-runtimes'])).stdout.split(/\r?\n/).flatMap(l => { const m = /^Microsoft\.NETCore\.App (\S+) \[(.+)\]$/.exec(l); return m ? [{ v: m[1]!, dir: join(m[2]!, m[1]!) }] : [] })
  const sdk = sdks.filter(s => existsSync(join(s.dir, 'Roslyn', 'bincore', 'csc.dll'))).at(-1)
  const rt = sdk && (runtimes.filter(r => r.v.split('.')[0] === sdk.v.split('.')[0]).at(-1) ?? runtimes.at(-1))
  if (!sdk || !rt) return null
  const major = rt.v.split('.')[0]!
  const refsIn = join(dirname(dirname(sdk.dir)), 'packs', 'Microsoft.NETCore.App.Ref')
  const pack = existsSync(refsIn) ? readdirSync(refsIn).filter(d => d.split('.')[0] === major).at(-1) : undefined
  const refDir = pack ? join(refsIn, pack, 'ref', `net${major}.0`) : rt.dir
  const refs = readdirSync(refDir).filter(f => /^(System|Microsoft|mscorlib|netstandard).*\.dll$/.test(f) && !/Native/.test(f)).map(f => join(refDir, f))
  return { dotnet, sdk: sdk.dir, rt: rt.v, major, refs }
})())
const USINGS = ['System', 'System.Collections.Generic', 'System.IO', 'System.Linq', 'System.Text'].map(n => `global using global::${n};`).join('\n')
const runtimeConfig = (d: Dotnet) => JSON.stringify({ runtimeOptions: { tfm: `net${d.major}.0`, framework: { name: 'Microsoft.NETCore.App', version: d.rt }, configProperties: { 'System.Globalization.Invariant': true } } })

async function csharp(): Promise<Impl | null> {
  const d = await dotnetHere()
  if (!d) return null
  const refs = d.refs.map(f => `/r:"${f}"`)
  return {
    id: 'dotnet', lang: 'csharp', label: `C# · .NET ${d.major}`,
    async build(source, dir) {
      writeFileSync(join(dir, 'main.cs'), source)
      writeFileSync(join(dir, 'usings.cs'), USINGS)
      writeFileSync(join(dir, 'refs.rsp'), refs.join('\n'))
      writeFileSync(join(dir, 'main.runtimeconfig.json'), runtimeConfig(d))
      // Calling csc directly avoids MSBuild and restore, which add seconds to every run.
      const c = await exec(d.dotnet, [join(d.sdk, 'Roslyn', 'bincore', 'csc.dll'), '/nologo', '/noconfig', '/o+', '/unsafe+', '/nullable-', '/langversion:latest', '/out:main.dll', '@refs.rsp', 'main.cs', 'usings.cs'], { cwd: dir, timeout: COMPILE_MS })
      return c.exit === 0 ? { ok: true, program: native(d.dotnet, () => ['main.dll'], dir) } : fail(c)
    },
  }
}

export type CsRecorder = { dotnet: string; tool: string; refs: string[]; usings: string; config: string; scratch(): string }
let csTool: Promise<CsRecorder | null> | null = null
/**
 * The C# recorder's first half, server/cstrace/Instrument.cs, built once with the compiler in the SDK. It uses that
 * compiler's own parser and analysis to add the recording calls, then compiles the copy itself.
 */
export const csharpRecorder = () => (csTool ??= (async (): Promise<CsRecorder | null> => {
  const d = await dotnetHere()
  if (!d) return null
  const dir = join(work, 'cstrace')
  mkdirSync(dir, { recursive: true })
  const roslyn = join(d.sdk, 'Roslyn', 'bincore')
  const own = ['Microsoft.CodeAnalysis.dll', 'Microsoft.CodeAnalysis.CSharp.dll']
  for (const f of own) copyFileSync(join(roslyn, f), join(dir, f))
  writeFileSync(join(dir, 'usings.cs'), USINGS)
  writeFileSync(join(dir, 'refs.rsp'), [...d.refs, ...own.map(f => join(dir, f))].map(f => `/r:"${f}"`).join('\n'))
  writeFileSync(join(dir, 'cstrace.runtimeconfig.json'), runtimeConfig(d))
  const c = await exec(d.dotnet, [join(roslyn, 'csc.dll'), '/nologo', '/noconfig', '/o+', '/nullable-', '/langversion:latest', '/out:cstrace.dll', '@refs.rsp', join(import.meta.dirname, 'cstrace', 'Instrument.cs'), 'usings.cs'], { cwd: dir, timeout: COMPILE_MS })
  if (c.exit !== 0) throw new Error(`The C# recorder didn't build.\n${(c.stdout + c.stderr).trim().slice(0, 1500)}`)
  return { dotnet: d.dotnet, tool: join(dir, 'cstrace.dll'), refs: d.refs, usings: USINGS, config: runtimeConfig(d), scratch: () => mkdtempSync(join(work, 'cs-')) }
})().catch(e => { csTool = null; throw e }))

async function java(): Promise<Impl | null> {
  const shim = await which('java')
  if (!shim) return null
  // The javapath launcher starts a second process; use the real binary for honest timings.
  const info = (await quick(shim, ['-XshowSettings:properties', '-version'])).stderr
  const home = /java\.home = (.+)/.exec(info)?.[1]?.trim()
  const bin = (n: string) => join(home ?? '', 'bin', win ? `${n}.exe` : n)
  if (!home || !existsSync(bin('javac'))) return null
  const v = /java\.version = (\S+)/.exec(info)?.[1]
  return {
    id: 'java', lang: 'java', label: `Java ${v}`,
    async build(source, dir) {
      const name = /public\s+(?:final\s+)?class\s+(\w+)/.exec(source)?.[1] ?? /class\s+(\w+)[^{]*\{(?=[\s\S]*static\s+void\s+main)/.exec(source)?.[1] ?? 'Main'
      writeFileSync(join(dir, `${name}.java`), source)
      const c = await exec(bin('javac'), ['-encoding', 'UTF-8', '-d', '.', `${name}.java`], { cwd: dir, timeout: COMPILE_MS })
      return c.exit === 0 ? { ok: true, program: native(bin('java'), o => [`-Xmx${o.memoryMb}m`, '-Xms16m', '-Xss64m', '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=4', '-cp', '.', name], dir) } : fail(c)
    },
  }
}

let found: Promise<Impl[]> | null = null
const impls = () => (found ??= Promise.all([nativeGcc(), wslGcc(), msvc(), python(), csharp(), java()].map(p => p.catch(() => null))).then(l => l.filter(x => x !== null)))

/** C++ shows the standard it is compiled with, which is a setting. */
export const listToolchains = async (): Promise<Toolchain[]> => (await impls()).map(({ id, lang, label }) => ({ id, lang, label: lang === 'cpp' ? `C++${readCompile().std} · ${label}` : label }))

export const prepareRecorder = async (header: string) => { for (const t of await impls()) t.prepare?.(header) }

const cache = new Map<string, { built: Built; dir: string }>()

/** Compiles, reusing the last builds so rerunning unchanged code is instant. */
export async function build(id: string, source: string, header?: string): Promise<Built> {
  const tc = (await impls()).find(t => t.id === id)
  if (!tc) return { ok: false, log: `The "${id}" toolchain isn't installed on this machine.` }
  if (id === 'wsl-gcc') wakeWsl()
  const key = createHash('sha1').update(`${id}\0${JSON.stringify(readCompile())}\0${header ?? ''}\0${source}`).digest('hex')
  const hit = cache.get(key)
  if (hit) return hit.built
  const dir = join(work, key.slice(0, 16))
  mkdirSync(dir, { recursive: true })
  const built = await tc.build(source, dir, header)
  if (built.ok) {
    cache.set(key, { built, dir })
    if (cache.size > 12) {
      const [old, v] = cache.entries().next().value!
      cache.delete(old)
      try { rmSync(v.dir, { recursive: true, force: true }) } catch { /* still in use */ }
    }
  }
  return built
}

export const langOf = async (id: string): Promise<Lang | null> => (await impls()).find(t => t.id === id)?.lang ?? null

export function cleanup() {
  wsl.stop()
  try { rmSync(work, { recursive: true, force: true }) } catch { /* temp files */ }
}

/** The GCC that C++ is built with, for whoever needs its headers. */
export const cppHome = async (): Promise<{ gpp: string; wsl: boolean } | null> => {
  const t = await impls(), inWsl = t.find(x => x.id === 'wsl-gcc')
  if (inWsl?.gpp) return { gpp: inWsl.gpp, wsl: true }
  const here = t.some(x => x.id === 'gcc') && await which('g++')
  return here ? { gpp: here, wsl: false } : null
}
