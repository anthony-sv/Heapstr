import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Formatted, FormatStyle, Lang } from '../shared/types.ts'
import { exec } from './exec.ts'
import { which } from './toolchains.ts'

// clang-format does C++, C# and Java, wherever it is found; pyformat.py does Python. Neither may change anything but
// spaces and line breaks.

type Clang = (args: string[], input: string) => ReturnType<typeof exec>
const MS = 15_000
const list = (dir: string) => { try { return readdirSync(dir) } catch { return [] } }

/** clang-format on its own, with LLVM, with Visual Studio, with VS Code's C++ extension, or in WSL. */
async function findClang(): Promise<Clang | null> {
  const own = (await which('clang-format')) ?? [
    ...(process.platform === 'win32' ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']] : []).flatMap(p => (p ? [
      join(p, 'LLVM', 'bin', 'clang-format.exe'),
      ...list(join(p, 'Microsoft Visual Studio')).sort().reverse().flatMap(y => list(join(p, 'Microsoft Visual Studio', y)).flatMap(e => ['x64/bin', 'bin'].map(b => join(p, 'Microsoft Visual Studio', y, e, 'VC', 'Tools', 'Llvm', b, 'clang-format.exe')))),
    ] : [])),
    ...['.vscode', '.vscode-insiders', '.vscode-server'].flatMap(v => list(join(homedir(), v, 'extensions')).filter(e => e.startsWith('ms-vscode.cpptools-') && !e.includes('extension-pack') && !e.includes('themes')).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map(e => join(homedir(), v, 'extensions', e, 'LLVM', 'bin', process.platform === 'win32' ? 'clang-format.exe' : 'clang-format'))),
  ].find(existsSync)
  if (own) return (args, input) => exec(own, args, { input, timeout: MS })
  if (process.platform !== 'win32') return null
  const r = await exec('wsl.exe', ['-e', 'bash', '-c', 'ls /usr/bin/clang-format /usr/bin/clang-format-[0-9]* 2>/dev/null | sort -V | tail -1'], { timeout: 30_000 })
  const there = r.exit === 0 ? r.stdout.trim() : ''
  return /^\/usr\/bin\/clang-format[-\w]*$/.test(there) ? (args, input) => exec('wsl.exe', ['-e', there, ...args], { input, timeout: MS }) : null
}
let clang: Promise<Clang | null> | null = null

/** Close to how people write in contests: short things may stay on one line, long lines stay long, includes stay put. */
const style = ({ tab, braces }: FormatStyle) => `{${Object.entries({
  BasedOnStyle: 'LLVM', IndentWidth: tab, TabWidth: tab, UseTab: 'Never', AccessModifierOffset: -tab, ColumnLimit: 0, BreakBeforeBraces: braces === 'next' ? 'Allman' : 'Attach',
  PointerAlignment: 'Left', DerivePointerAlignment: false, SortIncludes: false, SortUsingDeclarations: false, ReflowComments: false, FixNamespaceComments: false, AlignTrailingComments: false,
  AllowShortFunctionsOnASingleLine: 'All', AllowShortLambdasOnASingleLine: 'All', AllowShortLoopsOnASingleLine: true, AllowShortIfStatementsOnASingleLine: 'AllIfsAndElse', AllowShortBlocksOnASingleLine: 'Always',
  AllowShortCaseLabelsOnASingleLine: true, AllowShortEnumsOnASingleLine: true, AlwaysBreakTemplateDeclarations: 'No', IndentCaseLabels: true, MaxEmptyLinesToKeep: 2,
}).map(([k, v]) => `${k}: ${v}`).join(', ')}}`

const solid = (s: string) => s.replace(/\s+/g, '')
const FILE = { cpp: 'main.cpp', csharp: 'main.cs', java: 'Main.java' }

export async function formatCode(lang: Lang, code: string, how: FormatStyle): Promise<Formatted> {
  const src = code.replace(/\r\n/g, '\n')
  if (!src.trim()) return { code: src }
  if (lang === 'python') {
    const exe = (await which('python')) ?? (await which('python3'))
    if (!exe) return { missing: 'Python' }
    const r = await exec(exe, ['-I', '-X', 'utf8', join(import.meta.dirname, 'pyformat.py')], { input: JSON.stringify({ src, tab: how.tab }), timeout: MS })
    let made: { code: string } | { error: string; line: number | null }
    try { made = JSON.parse(r.stdout) } catch { console.error('Formatting Python:', r.stderr.trim().split('\n').at(-1)); return { error: 'The formatter failed, so nothing was changed.' } }
    return 'code' in made ? made : { error: `${made.line ? `Line ${made.line}: ` : ''}${made.error}`, ...(made.line ? { line: made.line } : {}) }
  }
  const run = await (clang ??= findClang().catch(() => null))
  if (!run) return { missing: 'clang-format' }
  const r = await run([`--style=${style(how)}`, `--assume-filename=${FILE[lang]}`, '--fail-on-incomplete-format'], src)
  if (r.exit !== 0) {
    const line = Number(/:(\d+):\d+: error/.exec(r.stderr)?.[1]) || undefined
    if (!/incomplete|syntax/i.test(r.stderr) && r.stderr.trim()) console.error('clang-format:', r.stderr.trim().split('\n')[0])
    return r.stdout.trim() || line || /incomplete|syntax/i.test(r.stderr) ? { error: `A bracket or a semicolon is missing${line ? ` near line ${line}` : ''}, so nothing was changed.`, ...(line ? { line } : {}) } : { error: 'The formatter failed, so nothing was changed.' }
  }
  const made = r.stdout.replace(/\r\n/g, '\n').trimEnd() + '\n'
  return solid(made) === solid(src) ? { code: made } : { error: 'This could not be formatted without changing it, so it was left as it is.' }
}
