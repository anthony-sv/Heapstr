/** What clangd says about a place, in parts. */
export type Hover = { kind: string; name: string; type?: string; returns?: string; value?: string; size?: string; align?: string; offset?: string; padding?: string; code?: string; doc?: string }
/** Something that wouldn't compile. Lines and columns count from 0. */
export type Problem = { line: number; from: number; toLine: number; to: number; message: string }

/** Splits `a, b<c, d>` at the commas that aren't inside brackets. */
function parts(s: string): string[] {
  const out: string[] = []
  let depth = 0, from = 0
  for (let i = 0; i < s.length; i++) { const c = s[i]!; if ('<([{'.includes(c)) depth++; else if ('>)]}'.includes(c) && s[i - 1] !== '-') depth--; else if (c === ',' && !depth) { out.push(s.slice(from, i).trim()); from = i + 1 } }
  return [...out, s.slice(from).trim()].filter(Boolean)
}
const end = (s: string, open: number) => { let d = 0; for (let i = open; i < s.length; i++) { if (s[i] === '<') d++; else if (s[i] === '>' && s[i - 1] !== '-' && --d === 0) return i } return -1 }
/** What the library adds by itself, which nobody writes. */
const EXTRA = /^(?:allocator|less|equal_to|hash|char_traits)<.*>$/

/** A type the way you would write it, and not the way the library spells it. */
export function tidyType(t: string): string {
  const aka = /^(.*?)\s*\(aka (.*)\)$/s.exec(t.trim())
  if (aka) {
    const [mine, real] = [tidyType(aka[1]!), tidyType(aka[2]!)]
    // The library's own names for things say nothing; a name you gave does.
    return /_t<|^_|^(?:value_type|size_type|iterator|const_iterator|reference|const_reference|difference_type|key_type|mapped_type)\b/.test(mine) ? real : mine === real || mine.includes('<') ? mine : `${mine} = ${real}`
  }
  let s = t.replace(/\b(?:std|__cxx11|__gnu_cxx|__detail)::/g, '').replace(/\b(\d+)[uU]?[lL]{1,2}\b/g, '$1').replace(/\bbasic_string<char(?:, char_traits<char>)?(?:, allocator<char>)?>/g, 'string').replace(/\bbasic_string_view<char(?:, char_traits<char>)?>/g, 'string_view').replace(/\s+/g, ' ').trim()
  for (let i = 0; (i = s.indexOf('<', i)) >= 0; i++) {
    const to = end(s, i)
    if (to < 0) break
    const args = parts(s.slice(i + 1, to)).map(a => (a.includes('<') ? tidyType(a) : a)), name = /[\w:]+$/.exec(s.slice(0, i))?.[0] ?? ''
    const kept = args.filter((a, k) => k === 0 || !EXTRA.test(a))
    // A priority_queue says its vector and its less, and only means them when they are different.
    if (name === 'priority_queue' && kept.length === 2 && kept[1] === `vector<${kept[0]}>`) kept.pop()
    if ((name === 'queue' || name === 'stack') && kept[1] === `deque<${kept[0]}>`) kept.pop()
    s = `${s.slice(0, i + 1)}${kept.join(', ')}${s.slice(to)}`
  }
  for (let m; (m = /\b(__normal_iterator|_(?:Rb_tree|List|Deque|Node|Bit)(?:_const)?_iterator|_Rb_tree_const_iterator)</.exec(s));) {
    const open = m.index + m[0].length - 1, to = end(s, open)
    if (to < 0) break
    const a = parts(s.slice(open + 1, to)), fixed = /const /.test(a[0] ?? '') && m[1] === '__normal_iterator' || /_const_/.test(m[1]!)
    s = `${s.slice(0, m.index)}${m[1] === '__normal_iterator' ? `${a[1]}::${fixed ? 'const_' : ''}iterator` : `${fixed ? 'const_' : ''}iterator to ${a[0]}`}${s.slice(to + 1)}`
  }
  return s.replace(/ ([*&]+)(?=$|[,>) ])/g, '$1')
}

/** Reads clangd's markdown, which has no other form. */
export function readClangd(md: string): Hover | null {
  const head = /^### ([\w-]+) `(.+?)`/m.exec(md)
  if (!head) return null
  const h: Hover = { kind: head[1]!, name: head[2]! }
  const line = (label: string) => new RegExp(`^${label}:\\s*(.+?)\\s*$`, 'm').exec(md)?.[1]
  const type = line('Type'), size = line('Size'), offset = line('Offset'), value = line('Value') ?? /^Value = (.+)$/m.exec(md)?.[1]
  const tick = (s: string) => s.replace(/^`|`$/g, '')
  if (type) h.type = tidyType(tick(type))
  const returns = /^→ `(.+)`/m.exec(md)?.[1]
  if (returns) h.returns = tidyType(returns)
  if (value) h.value = tick(value)
  if (size) {
    h.size = /^(\d+ (?:bytes?|bits?))/.exec(size)?.[1]
    const align = /alignment (\d+ bytes?)/.exec(size)?.[1], pad = /\+(\d+ (?:bytes?|bits?)) padding/.exec(size)?.[1]
    if (align) h.align = align
    if (pad) h.padding = pad
  }
  if (offset) h.offset = offset
  const code = /```cpp\n([\s\S]*?)```/.exec(md)?.[1]?.trim()
  if (code) h.code = code
  // Your own comment above it: what is left once everything known is taken out.
  const doc = md.replace(/```[\s\S]*?```/g, '').split('\n').filter(l => !/^(#|---|→|provided by|Type:|Size:|Offset:|Value|Parameters:|- `)/.test(l.trim())).join('\n').trim()
  if (doc) h.doc = doc.replace(/\\([^\w\s])/g, '$1').slice(0, 1500)
  return h
}
/** Its signature on one line, without the comment that says where it is, or nothing when it only repeats the type. */
export function signature(h: Hover): string {
  if (!h.code || h.code.length > 1500) return ''
  return tidyCode(h.code.split('\n').filter(l => !/^\s*\/\//.test(l)).join(' ')).replace(/\s*\{\}$/, '')
}
const tidyCode = (s: string) => s.replace(/\b(?:std|__cxx11|__gnu_cxx)::/g, '').replace(/^(?:public|private|protected): /, '').replace(/\s+/g, ' ').replace(/\( /g, '(').trim()
