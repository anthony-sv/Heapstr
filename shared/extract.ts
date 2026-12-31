import { javaLanguage } from '@codemirror/lang-java'
import { pythonLanguage } from '@codemirror/lang-python'
import { parser as cppParser } from '@lezer/cpp'
import { definitionAt, meaningAt, plainOf } from './define.ts'
import { simplify } from './instrument.ts'
import type { Lang } from './types.ts'

// Giving a name to an expression, or to a few statements. The function is clangd's
// work, in C++ only. The variable is done here, in every language. Until you choose one, the new name is NAME.

export type Edit = { from: number; to: number; text: string }
export type Extracted = { edits: Edit[]; /** the same for every copy that has the same value */ all?: { edits: Edit[]; places: { from: number; to: number }[] }; /** the places, when it only works for all of them together */ only?: { from: number; to: number }[]; /** copies that stay, because what they use may have changed */ left?: number } | { error: string }
export const NAME = 'heapstrNewName'
/** The edits with the name you chose. */
export const named = (edits: Edit[], name: string): Edit[] => edits.map(e => ({ ...e, text: e.text.replaceAll(NAME, name) }))
/** The selection without the spaces around it, and without a ; at its end. */
export function trimmed(code: string, from: number, to: number): { from: number; to: number } {
  while (from < to && /\s/.test(code[from]!)) from++
  while (to > from && /\s/.test(code[to - 1]!)) to--
  return { from, to }
}
/** A first guess at a name: a.size() is a size. You type over it. */
export function guessName(expr: string, free: (name: string) => boolean): string {
  const word = /(?:^|[.>:\s])([A-Za-z_]\w*)\s*\([^()]*\)$/.exec(expr)?.[1]?.replace(/^(?:get|to)_?(?=[A-Z_a-z]{3})/, '') ?? ''
  const base = word && word !== expr ? word[0]!.toLowerCase() + word.slice(1) : 'value'
  for (let i = 1; ; i++) { const n = i === 1 ? base : `${base}${i}`; if (free(n)) return n }
}

const WHOLE = 'Select a whole expression, like a[i] + 1.'
const LANGS = { cpp: cppParser, python: pythonLanguage.parser, java: javaLanguage.parser, csharp: javaLanguage.parser }
/** The Java parser reads C# well enough for this, once what only C# has is out of the way. Everything stays in its place. */
const asJava = (code: string) => code.replace(/[$@]+(?=")/g, m => ' '.repeat(m.length)).replace(/\bforeach(\s*\([^()\n]*?\s)in\b/g, 'for    $1: ')

/** The Java, Python or C++ tree of the code. */
const treeOf = (code: string, lang: Lang) => LANGS[lang].parse(lang === 'csharp' ? asJava(code) : lang === 'cpp' ? simplify(code) : code)
type Node = ReturnType<typeof treeOf>['topNode']

export function extractVariable(code: string, lang: Lang, a: number, b: number): Extracted {
  const { from, to } = trimmed(code, a, b), text = code.slice(from, to)
  if (!text) return { error: 'Select an expression first.' }
  let n = treeOf(code, lang).resolveInner(from, 1)
  while (n.parent && (n.to < to || (n.parent.from === n.from && n.parent.to === n.to && n.to === to && !/Statement$/.test(n.parent.name)))) n = n.parent
  if (n.from !== from || n.to !== to || !/(?:Expression|Literal|Access|Invocation|Identifier|Number|String|VariableName|Boolean|None)$/.test(n.name) || /^(?:Assignment|Update)Expression$/.test(n.name)) return { error: WHOLE }
  const target = n.parent?.name === 'AssignStatement' && n.nextSibling && /^(?:AssignOp|UpdateOp|,)$/.test(n.nextSibling.name) && [...code.slice(n.to, n.parent.to)].length && !n.prevSibling?.name.endsWith('Op')
  if (target || (/^Assignment/.test(n.parent?.name ?? '') && !n.prevSibling)) return { error: 'This is what the line assigns to, so it has no value to name yet.' }
  if (/^(?:Identifier|VariableName)$/.test(n.name)) return { error: 'That is a name already.' }
  const p = n.parent
  if (p && !n.prevSibling && /^(?:Call|Update)Expression$/.test(p.name)) return { error: p.name[0] === 'C' ? 'Select the call with its brackets.' : 'This changes, so it has to stay where it is.' }
  if (p && lang === 'cpp' && (/^(?:Update|Pointer)Expression$/.test(p.name) || /^(?:std::)?c?in\b[^;]*>>\s*$/.test(code.slice(code.lastIndexOf('\n', from - 1) + 1, from).trimStart()))) return { error: 'This changes, so it has to stay where it is.' }
  const alone = one(code, lang, n, from, to), all = every(code, lang, n, 'edits' in alone ? alone.edits[0]!.from : -1)
  const more = all.places.length > 1 ? { edits: [above(code, lang, all.at, text), ...all.places.map(p => ({ ...p, text: NAME }))], places: all.places } : undefined
  if ('error' in alone) return more ? { edits: more.edits, only: more.places, left: all.left } : alone
  return { ...alone, ...(more ? { all: more } : {}), left: all.left }
}
function above(code: string, lang: Lang, at: number, text: string): Edit {
  const front = code.slice(code.lastIndexOf('\n', at - 1) + 1, at), made = lang === 'python' ? `${NAME} = ${text}` : `${lang === 'cpp' ? 'auto' : 'var'} ${NAME} = ${text};`
  // With code before it on the line, the new statement goes on that line too.
  return { from: at, to: at, text: front.trim() ? `${made}${lang === 'python' ? '; ' : ' '}` : `${made}\n${front}` }
}
/** Only the one that is selected. */
function one(code: string, lang: Lang, n: Node, from: number, to: number): { edits: Edit[] } | { error: string } {
  let s = n
  for (; s.parent && !/^(?:Block|CompoundStatement|ConstructorBody|SwitchBlock|Body|Script)$/.test(s.parent.name); s = s.parent) {
    const p = s.parent
    if (/Lambda|Comprehension/.test(p.name)) return { error: 'This is worked out again each time, so it needs a variable inside.' }
    if (/^ForSpec$|^(?:While|Do)Statement$/.test(p.name) || (lang === 'cpp' && p.name === 'ForStatement')) return { error: /Statement$/.test(s.name) ? 'Put { } around the line first.' : 'A loop works this out again each time, so it can’t move above it.' }
    if (p.name === 'IfStatement' && lang === 'python') for (let x = s.prevSibling; x; x = x.prevSibling) if (x.name === 'elif') return { error: 'An elif is only worked out when the ones above it are false, so this can’t move above them.' }
    if (/^(?:If|For|EnhancedFor|Labeled|Case)Statement$|^ForRangeLoop$/.test(p.name) && /Statement$/.test(s.name)) return { error: 'Put { } around the line first.' }
  }
  if (!s.parent || (lang !== 'python' && s.parent.name === 'Script') || (s.name === 'FunctionDefinition' || s.name === 'ClassDefinition')) return { error: 'This only works inside a function.' }
  let broken = false
  s.cursor().iterate(x => { if (x.type.isError) broken = true })
  if (broken || (lang === 'csharp' && code.slice(s.from, from).includes('=>'))) return { error: 'This line is too unusual for it to be done safely.' }
  // Something the same line makes isn't there yet on the line above: int a = 1, b = a + 1.
  for (const m of code.slice(s.from === from ? to : from, to).matchAll(/[A-Za-z_]\w*/g)) { const t = definitionAt(code, lang, from + m.index)?.target; if (t && t.from >= s.from && t.from < from) return { error: `This uses ${m[0]}, which the same line makes.` } }
  return { edits: [above(code, lang, s.from, code.slice(from, to)), { from, to, text: NAME }] }
}

// ---- the other copies ----

const BLOCK = /^(?:Block|CompoundStatement|ConstructorBody|SwitchBlock|Body|Script)$/, APART = /Lambda|FunctionDefinition|MethodDeclaration|ConstructorDeclaration|Class|Struct|Comprehension/, LOOP = /^(?:For|While|Do|EnhancedFor)Statement$|^ForRangeLoop$/
const STATEMENT = /Statement$|^(?:LocalVariable)?Declaration$|^ForRangeLoop$/
/** Asking twice gives two answers. */
const FRESH = /\b(?:input|rand\w*|rng|next\w*|[rR]ead\w*|getchar|getline|pop\w*|poll|now|Dequeue|Pop|Next\w*|random\w*|choice|shuffle|time)\s*\(/
/** What only looks. Any other method may change what it is called on. */
export const LOOKS = /^(?:size|length|empty|begin|end|rbegin|rend|cbegin|cend|front|back|top|find\w*|count\w*|at|substr\w*|contains\w*|lower_bound|upper_bound|equal_range|starts_with|ends_with|rfind|compare|c_str|test|any|none|all|to_\w+|first|last|get\w*|charAt|isEmpty|indexOf|lastIndexOf|peek\w*|index|startswith|endswith|items|keys|values|join|split|strip|lower|upper|Contains\w*|IndexOf|Substring|ToString|toString|Peek|Max|Min|Sum|Any|All|order_of_key|find_by_order)$/
/** Library functions that change what they are given. */
export const CHANGES = /^(?:(?:stable_|partial_)?sort|reverse|rotate|swap|swap_ranges|iter_swap|iota|fill\w*|generate\w*|copy\w*|move\w*|nth_element|next_permutation|prev_permutation|shuffle|unique|remove\w*|replace\w*|transform|partial_sum|inclusive_scan|exclusive_scan|adjacent_difference|exchange|getline|scanf|memset|memcpy|\w+_heap|merge|inplace_merge|partition|erase\w*|heappush|heappop|heapify|Sort|Reverse|Fill)$/

const bracketEnd = (s: string, open: number) => { let d = 0; for (let i = open; i < s.length; i++) { if ('([{'.includes(s[i]!)) d++; else if (')]}'.includes(s[i]!) && --d === 0) return i } return s.length }
/** Of these only the size matters, which stays when an element changes or they are sorted. */
const sized = (expr: string, names: Iterable<string>) => new Set([...names].filter(w => !new RegExp(`(?<![\\w.])${w}(?!\\w)`).test(expr.replace(new RegExp(`(?<![\\w.])${w}\\s*\\.\\s*(?:size|length|empty|isEmpty|Length|Count)(?!\\w)|\\b(?:ssize|size|len)\\s*\\(\\s*${w}\\s*\\)`, 'g'), ' '))))
/** Library functions that give the whole thing another value, and so maybe another size. */
const RESIZES = /^(?:swap|exchange|getline|move|erase\w*|heappush|heappop)$/
/** At the commas that aren't inside brackets. */
const split = (s: string) => { const out = ['']; let d = 0; for (const c of s) { if ('<([{'.includes(c)) d++; else if ('>)]}'.includes(c)) d--; if (c === ',' && !d) out.push(''); else out[out.length - 1] += c } return out }
/** Whether a C++ function takes one of these by a reference that it can change. */
function takes(params: string, args: string, given: string[]): boolean {
  const all = params.replace(/const\s+[^,()]*&/g, '')
  if (!all.includes('&')) return false
  const open = params.indexOf('('), list = open < 0 ? [] : split(params.slice(open + 1, bracketEnd(params, open))), put = split(args)
  // Without the same number on both sides it can't tell which is which.
  if (/[<>]\s*[\w(]/.test(args) || list.length < put.length || /\.\.\./.test(params)) return true
  return put.some((a, i) => given.some(w => new RegExp(`(?<![\\w.])${w}(?!\\w)`).test(a)) && /&/.test(list[i]!) && !/\bconst\b/.test(list[i]!))
}
/** Whether a stretch of code may change one of the names. When it can't tell, it says yes. */
export function changes(code: string, lang: Lang, from: number, to: number, names: Iterable<string>, size: Set<string>, assigning = true, seen = new Set<number>()): boolean {
  const all = plainOf(code, lang), src = all.slice(from, to), list = [...names]
  for (const w of list) {
    const only = size.has(w), name = `(?<![\\w.]|->)${w}(?!\\w)`, chain = `(?:\\s*(?:\\[(?:[^\\[\\]]|\\[[^\\[\\]]*\\])*\\]|(?:\\.|->)\\s*\\w+(?!\\s*\\(|\\w)))*`
    // For the size only the thing itself counts, not what is in it.
    const it = only ? name : name + chain, bare = only ? `${w}(?!\\w)(?!\\s*\\[)` : `${w}(?!\\w)`
    if (assigning && new RegExp(`${it}\\s*(?:=(?!=)|(?:[-+*/%&|^@]|<<|>>|//|\\*\\*)=)`).test(src)) return true
    if (new RegExp(`${it}\\s*(?:\\+\\+|--)|(?:\\+\\+|--)\\s*(?:[(*]\\s*)*${bare}|\\bc?in\\b[^;]*>>\\s*${bare}|(?:[(,=]|\\breturn)\\s*&\\s*${bare}`).test(src)) return true
    if (lang === 'python' && new RegExp(`(?:\\bfor\\b[^:\\n]*|\\bdel\\b[^\\n]*)(?<!\\w)${bare}[^:\\n]*|^[^\\n=()]*(?<![\\w.])${bare}[^\\n=()]*,[^\\n=]*=(?!=)|^[^\\n=()]*,[^\\n=()]*(?<![\\w.])${bare}[^\\n=()]*=(?!=)|:=`, 'm').test(src.replace(/\bin\b[^\n]*/g, ''))) return true
    for (const m of src.matchAll(new RegExp(`${it}\\s*(?:\\.|->)\\s*(\\w+)\\s*\\(`, 'g'))) if (!LOOKS.test(m[1]!) && !(only && /^(?:sort|reverse)$/.test(m[1]!))) return true
    // Another name for it, or for a part of it: auto& r = a[i]; and for (auto& x : a). It counts when that one is changed.
    if (lang === 'cpp') for (const m of src.matchAll(new RegExp(`(const\\s[^;(){}]*)?&\\s*(\\w+|\\[[\\w\\s,]+\\])\\s*(?:=\\s*${it}\\s*(?=[;,)])${only ? '' : `|:\\s*${it}\\s*\\)`})`, 'g'))) {
      if (m[1] || seen.has(-from - m.index - 1)) continue
      seen.add(-from - m.index - 1)
      const other = m[2]!.match(/\w+/g)!
      if (changes(code, lang, from + m.index + m[0].length, to, other, only ? new Set(other) : new Set(), true, seen)) return true
    }
  }
  for (const m of src.matchAll(/(?<![\w.]|->)(?:std::|ranges::)*([A-Za-z_]\w*)\s*\(/g)) {
    const at = from + m.index + m[0].lastIndexOf(m[1]!), open = from + m.index + m[0].length - 1, args = all.slice(open + 1, bracketEnd(all, open))
    const given = list.filter(w => new RegExp(`(?<![\\w.])${w}(?!\\w)${lang === 'cpp' && !size.has(w) ? '' : '\\s*(?=[,]|$)'}`).test(args)), own = meaningAt(code, lang, at)
    if (own < 0) { if (given.some(w => (size.has(w) ? RESIZES : CHANGES).test(m[1]!))) return true; continue }
    if (own === at) continue
    // One of yours: what it takes by reference, and what it does to variables that aren't its own.
    const brace = lang === 'python' ? -1 : all.indexOf('{', own), params = all.slice(own, brace < 0 ? all.indexOf('\n', own) : brace).replace(/\[&\]|\[=\]/, '')
    if (given.length && (lang === 'cpp' ? takes(params, args, given) : true)) return true
    if (seen.has(own)) continue
    seen.add(own)
    const stop = lang === 'python' ? own + (/\n(?=\S)/.exec(all.slice(own))?.index ?? all.length) : brace < 0 ? own : bracketEnd(all, brace)
    if (changes(code, lang, brace < 0 ? all.indexOf('\n', own) : brace, stop, list, size, true, seen)) return true
  }
  return false
}
const within = (n: Node, stop: Node, test: (c: Node, p: Node) => boolean) => { for (let c = n; c.parent && !(c.from === stop.from && c.to === stop.to && c.name === stop.name); c = c.parent) if (test(c, c.parent)) return true; return false }

/** Every copy that surely has the value of the selected one, and where the variable goes for all of them. */
function every(code: string, lang: Lang, n: Node, usual: number): { at: number; places: { from: number; to: number }[]; left: number } {
  const src = plainOf(code, lang), text = (x: { from: number; to: number }) => code.slice(x.from, x.to).replace(/\s+(?!\w)|(?<!\w)\s+/g, ''), own = text(n), none = { at: -1, places: [], left: 0 }
  const words = (x: { from: number }) => [...src.slice(x.from, x.from + n.to - n.from + 200).matchAll(/(?<![\w.]|->)[A-Za-z_]\w*/g)].map(m => x.from + m.index)
  const names = new Map<string, number>()
  for (const at of words(n)) if (at < n.to) { const w = /^\w+/.exec(code.slice(at))![0]; names.set(w, meaningAt(code, lang, at)) }
  const size = sized(src.slice(n.from, n.to), names.keys())
  let f: Node = n
  while (f.parent && !APART.test(f.parent.name)) f = f.parent
  if (f.parent) f = f.parent
  const copies: Node[] = []
  f.cursor().iterate(c => {
    if (c.name !== n.name || c.from < f.from || c.to > f.to || text(c) !== own) return
    const x = c.node, p = x.parent
    if (copies.some(o => o.from === x.from)) return
    if (words(x).some(at => at < x.to && names.get(/^\w+/.exec(code.slice(at))![0]) !== meaningAt(code, lang, at))) return
    // One that is being changed isn't a value.
    if (/^\s*(?:=(?!=)|(?:[-+*/%&|^]|<<|>>|\/\/)=|\+\+|--)/.test(src.slice(x.to, x.to + 40)) && p && !x.prevSibling || /^(?:Update|Pointer)Expression$/.test(p?.name ?? '') || /\bc?in\b[^;\n]*>>\s*$/.test(src.slice(Math.max(0, x.from - 300), x.from))) return
    copies.push(x)
  })
  const others = copies.length - 1
  if (others < 1) return none
  // What is asked again may answer something else.
  if (FRESH.test(src.slice(n.from, n.to)) || [...src.slice(n.from, n.to).matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g)].some(m => names.get(m[1]!) !== -1)) return { ...none, left: others }
  let best = none as ReturnType<typeof every>
  for (let b: Node | null = n; b && b.from >= f.from && b.to <= f.to; b = b.parent) {
    if (!BLOCK.test(b.name)) { if (APART.test(b.name)) break; continue }
    const block: Node = b, here = copies.filter(c => c.from >= block.from && c.to <= block.to && !within(c, block, (x, p) => APART.test(p.name) || (lang === 'csharp' && STATEMENT.test(x.name) && src.slice(x.from, x.to).includes('=>'))))
    const lineOf = (c: Node) => { let x = c; while (x.parent && !(x.parent.from === block.from && x.parent.to === block.to && BLOCK.test(x.parent.name))) x = x.parent; return x }
    /** Nothing between `at` and a copy changes it. A loop around the copy comes past all of itself again. */
    const same = (at: number, c: Node) => {
      let loop: Node | null = null, near: Node | null = null
      for (let x: Node = c; x.parent && !(x.from === block.from && x.to === block.to); x = x.parent) { if (!near && STATEMENT.test(x.name)) near = x; if (LOOP.test(x.name)) loop = x }
      const start = near?.from ?? c.from
      return loop && loop.from >= at ? !changes(code, lang, at, loop.to, names.keys(), size) : !changes(code, lang, at, Math.max(at, start), names.keys(), size) && !changes(code, lang, Math.max(at, start), c.from, names.keys(), size, false)
    }
    /** Only worked out sometimes, so it can't be worked out before. */
    const maybe = (c: Node) => within(c, lineOf(c), (x, p) => BLOCK.test(x.name) || LOOP.test(p.name) || /^(?:Conditional|Ternary)Expression$/.test(p.name) || (p.name === 'IfStatement' && (STATEMENT.test(x.name) || (lang === 'python' && src.slice(p.from, x.from).includes('elif')))) || p.name === 'CaseStatement' || (!!x.prevSibling && /^(?:&&|\|\||and|or|\?\?)$/.test(code.slice(x.prevSibling.from, x.prevSibling.to))))
    for (const first of here) {
      const at = lineOf(first).from
      if (first.from > n.from) break
      if ([...names.values()].some(d => d >= at && d < n.from) || (at !== usual && maybe(first)) || !(at === usual && first.from === n.from) && !same(at, n)) continue
      const kept = here.filter(c => c.from >= at && (c.from === n.from || same(at, c)))
      if (kept.length > best.places.length) best = { at, places: kept.map(c => ({ from: c.from, to: c.to })), left: 0 }
      break
    }
  }
  return { ...best, left: copies.length - Math.max(1, best.places.length) }
}

/** Why the selected C++ can't become a function, as far as its shape tells, or null. clangd has the last word. */
export function notLines(code: string, a: number, b: number): string | null {
  const { from, to } = trimmed(code, a, b), whole = 'Select one or more whole statements first'
  if (from >= to) return whole
  let n: Node | null = treeOf(code, 'cpp').resolveInner(from, 1)
  while (n.parent && !BLOCK.test(n.parent.name)) n = n.parent
  if (!n.parent || n.from !== from) return whole
  for (let p: Node | null = n; p; p = p.parent) if (/Lambda|TemplateDeclaration/.test(p.name)) return 'This doesn’t work inside a lambda or a template'
  // Up to the end of a statement, with or without its ;
  for (; n && n.from < to; n = n.nextSibling) if (n.to === to || (n.to === to + 1 && code[to] === ';')) return null
  return whole
}
