import type { Lang } from './types.ts'

/**
 * A piece of code to paste into a solution. Files start with a comment: the title,
 * then what it does. "needs: folder/name" names snippets that have to come first.
 */
export type Snippet = {
  /** where it is: "folder/name" within its language, and unique together with `own` */
  key: string
  /** path of the file, from its library's folder */
  file: string
  lang: Lang
  title: string
  about: string
  group: string
  needs: string[]
  code: string
  /** comes with Heapstr, written here, or read from a folder of yours */
  from: 'heapstr' | 'own' | 'folder'
  /** where it goes, when its file says: at the cursor, or with the functions above main. Guessed from the code otherwise */
  where?: Where
}
export type Where = 'cursor' | 'top'

export type Library = { snippets: Snippet[]; /** a folder of yours that is read too */ folder: string; /** that folder isn't there any more */ missing: boolean }

export const EXTENSIONS: Record<string, Lang> = { cpp: 'cpp', cc: 'cpp', h: 'cpp', hpp: 'cpp', py: 'python', cs: 'csharp', java: 'java' }
export const GROUPS: Record<string, string> = { data: 'Data structures', graphs: 'Graphs', strings: 'Strings', math: 'Math', geometry: 'Geometry', dp: 'Dynamic programming', other: 'Everyday' }

const tidy = (s: string) => { const t = s.replace(/[-_]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1) }

/** Reads a file. Without a comment at the top, the file's name is the title. */
export function readSnippet(path: string, lang: Lang, text: string, from: Snippet['from']): Snippet {
  const key = path.replace(/\.\w+$/, ''), parts = key.split('/'), folder = parts.slice(0, -1).join('/')
  const mark = lang === 'python' ? /^#(?!!) ?(.*)$/ : /^\/\/ ?(.*)$/
  const lines = text.replace(/\r\n/g, '\n').split('\n'), top: string[] = []
  for (const l of lines) { const m = mark.exec(l); if (!m) break; top.push(m[1]!.trim()) }
  const needs = top.flatMap(l => (/^needs: /.test(l) ? l.slice(7).split(/[,\s]+/).filter(Boolean) : []))
  const where = top.map(l => /^where: (cursor|top)\s*$/.exec(l)?.[1]).find(Boolean) as Where | undefined
  const said = top.filter(l => !/^(needs|where): /.test(l))
  // A long or code-like first comment is a note, not a title.
  const titled = !!said[0] && said[0].length <= 60 && !/[;{}]/.test(said[0])
  return {
    key, file: path, lang, from, needs, ...(where ? { where } : {}), title: titled ? said[0]! : tidy(parts.at(-1)!), about: (titled ? said.slice(1) : said).join('\n').trim(),
    group: GROUPS[folder] ?? (folder ? folder.split('/').map(tidy).join(' · ') : 'Mine'), code: lines.slice(top.length).join('\n').trim() + '\n',
  }
}

/** What has to be pasted for a snippet to work, in order, each once. */
export function withNeeds(s: Snippet, all: Snippet[]): Snippet[] {
  const out: Snippet[] = []
  const visit = (x: Snippet, path: Snippet[]) => {
    if (out.includes(x) || path.includes(x)) return
    for (const n of x.needs) {
      const found = all.find(y => y.key === n && y.lang === x.lang && y.from === x.from) ?? all.find(y => y.key === n && y.lang === x.lang)
      if (found) visit(found, [...path, x])
    }
    out.push(x)
  }
  visit(s, [])
  return out
}

const squash = (s: string) => s.replace(/\s+/g, '')
const commented = (s: Snippet) => `${s.lang === 'python' ? '#' : '//'} ${s.title}\n${s.code}`

/** A whole program, which replaces what's there instead of joining it. */
export const isWhole = (s: Snippet) => (s.lang === 'cpp' ? /^int main\s*\(/m : s.lang === 'java' ? /static void main\b/ : /^threading\.Thread|^thread\.start/m).test(s.code)

/** Lines that only make sense outside a function: definitions, includes, imports. */
const OUTSIDE: Record<Snippet['lang'], RegExp> = {
  cpp: /^\s*(#|template\b|struct\b|class\b|union\b|enum\b|using\b|typedef\b|namespace\b|static\b|constexpr\b|const\s+\w[\w:<>,\s]*\s\w+\s*=)|^[\w:<>,*&\s]+\s[\w:~]+\s*\([^;]*\)\s*(const\s*)?(noexcept\s*)?(->\s*[\w:<>]+\s*)?(\{.*)?$/,
  python: /^(def|class|import|from|async\s+def)\b|^@/,
  java: /^\s*((public|private|protected|static|final|abstract)\s+)*(class|interface|record|enum|import)\b|^\s*((public|private|protected|static|final)\s+)*[\w<>\[\],\s]+\s\w+\s*\([^;]*\)\s*(throws\s[\w,\s]+)?(\{.*)?$/,
  csharp: /^\s*((public|private|internal|static|readonly)\s+)*(class|struct|record|interface|enum|using)\b|^\s*((public|private|internal|static)\s+)*[\w<>\[\],?\s]+\s\w+\s*\([^;]*\)\s*(=>.*|\{.*)?$/,
}
/** `else if (x) {` looks like a function to the patterns above. */
const CONTROL = /^\s*(}\s*)?(else|if|for|while|switch|do|return|case|try|catch|foreach)\b/
/** Whether a snippet goes where the cursor is: statements, like fast input setup, rather than functions or types. */
export function atCursor(s: Snippet): boolean {
  if (s.where) return s.where === 'cursor'
  if (isWhole(s)) return false
  const lines = s.code.split('\n').filter(l => l.trim() && !/^\s*(\/\/|#(?!\w)|\/\*|\*)/.test(l))
  // Python comments start with # too; a C++ preprocessor line still counts as outside.
  return lines.length > 0 && !lines.some(l => (!CONTROL.test(l) && OUTSIDE[s.lang].test(l)) || (s.lang !== 'python' && /^\s*#\w/.test(l)))
}
/** A snippet's code as it goes in at the cursor: lined up with the line it lands on. */
export function forCursor(code: string, indent: string): string {
  const lines = code.replace(/\s+$/, '').split('\n')
  const least = Math.min(...lines.filter(l => l.trim()).map(l => /^\s*/.exec(l)![0].length))
  return lines.map((l, i) => (i && l.trim() ? indent : '') + l.slice(Number.isFinite(least) ? least : 0)).join('\n')
}

/** Where a snippet goes in a program, and what to put there. Null when all of it is there already. */
export function placeSnippet(s: Snippet, all: Snippet[], program: string): { at: number; text: string } | null {
  const here = squash(program)
  const missing = withNeeds(s, all).filter(x => !here.includes(squash(x.code)))
  if (!missing.length) return null
  const text = missing.map(commented).join('\n')
  if (!program.trim()) return { at: 0, text }
  const last = { at: program.length, text: `${program.endsWith('\n') ? '' : '\n'}\n${text}` }
  // C# wants its types after the statements, and functions can be anywhere.
  if (s.lang === 'csharp') return last
  if (s.lang === 'python') {
    // After the imports at the top, so the rest of the program can use it.
    let at = 0, line = 0
    for (const l of program.split('\n')) { line += l.length + 1; if (/^(import|from)\s|^input\s*=/.test(l)) at = line; else if (l.trim() && !l.startsWith('#')) break }
    at = Math.min(at, program.length)
    return { at, text: `${at && program[at - 1] !== '\n' ? '\n' : ''}${at ? '\n' : ''}${text}\n` }
  }
  if (s.lang === 'java') {
    // A class of its own goes after the program; methods go inside the class, before main.
    const main = /^[ \t]*public\s+static\s+void\s+main\b/m.exec(program)
    if (/^\s*(static\s+)?(final\s+)?class\b/m.test(s.code) && !/^\s*static\s+class/m.test(s.code)) return last
    if (main) return { at: main.index, text: text.split('\n').map(l => (l ? `    ${l}` : l)).join('\n') + '\n' }
    return last
  }
  // C++: above main and any solve function that comes before it, or after everything.
  const main = /^(?:signed|int|int32_t|auto)\s+main\s*\(/m.exec(program), solve = /^(?:\w+\s+)solve\w*\s*\(/m.exec(program)
  const at = Math.min(main?.index ?? Infinity, solve?.index ?? Infinity)
  return at === Infinity ? last : { at, text: `${text}\n` }
}
