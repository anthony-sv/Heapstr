import { parser } from '@lezer/cpp'
import { meaningAt, plainOf } from './define.ts'
import { CHANGES, changes, LOOKS } from './extract.ts'
import type { Edit } from './extract.ts'
import { simplify } from './instrument.ts'

// Copies in C++ that were probably meant to be references. Two kinds, and only when it is sure of the types:
//   lost    the copy is changed and nobody looks at it after that, so the change was meant for the original
//   slow    a whole container is copied, and neither the copy nor the original changes while both are there
// A copy that you change and then read is one you wanted, so it says nothing. `// heapstr: copy` on the line settles the rest.

export type Copy = { from: number; to: number; kind: 'lost' | 'slow'; message: string; /** makes it a reference */ fix?: { label: string; edits: Edit[] } }

type Node = ReturnType<typeof parser.parse>['topNode']
type Var = { type: string; ref: boolean; init?: Node; /** the list a range-based loop goes through */ list?: Node; /** its place in [a, b] */ part?: number }

const KEEP = /\/\/.*\bheapstr:[^\n]*\bcopy\b/
const BIG = /^(?:vector|string|basic_string|deque|list|forward_list|set|multiset|map|multimap|unordered_(?:multi)?(?:set|map)|gp_hash_table|cc_hash_table|tree|stack|queue|priority_queue|valarray)$/
const NUMBER = /^(?:(?:unsigned|signed|long|short|int|char|float|double|size_t|u?int\d+_t|__int128)\s*)+$/
const BLOCK = /^(?:CompoundStatement|Program|TranslationUnit)$/, LOOP = /^(?:For|While|Do)Statement$|^ForRangeLoop$/
const VALUE = /^(?:Identifier|SubscriptExpression|FieldExpression|CallExpression|ConditionalExpression|ParenthesizedExpression)$/

const kids = (n: Node) => { const out: Node[] = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out }
const closing = (s: string, open: number) => { let d = 0; for (let i = open; i < s.length; i++) { if ('([{'.includes(s[i]!)) d++; else if (')]}'.includes(s[i]!) && --d === 0) return i } return s.length }
/** a, b<c, d> → a and b<c, d> */
function commas(s: string): string[] {
  const out = ['']
  let d = 0
  for (const c of s) { if ('<([{'.includes(c)) d++; else if ('>)]}'.includes(c)) d--; if (c === ',' && !d) out.push(''); else out[out.length - 1] += c }
  return out.map(x => x.trim())
}
const parts = (t: string): [name: string, args: string[]] => { const m = /^(\w+)\s*<([\s\S]*)>$/.exec(t); return m ? [m[1]!, commas(m[2]!)] : [t, []] }

/** The copies in a program that don't look wanted. */
export function copiesIn(code: string): Copy[] {
  if (!/\b(?:auto|vector|string|map|set|queue|stack|deque|pair|array|struct|class)\b/.test(code)) return []
  const src = plainOf(code, 'cpp'), tree = parser.parse(simplify(code))
  const vars = new Map<number, Var>(), alias = new Map<string, string>(), structs = new Map<string, Map<string, string>>(), copies: Copy[] = []
  const text = (n: { from: number; to: number }) => code.slice(n.from, n.to)
  const seen = new Map<number, number>()
  const means = (at: number) => { let m = seen.get(at); if (m === undefined) seen.set(at, m = meaningAt(code, 'cpp', at)); return m }
  for (const m of src.matchAll(/^[ \t]*#\s*define\s+(\w+)[ \t]+([A-Za-z_][\w:<>, ]*)$/gm)) alias.set(m[1]!, m[2]!)

  /** A type without what doesn't matter here, and with your short names written out. */
  function clean(t: string, depth = 0): string {
    const s = t.replace(/\b(?:const|constexpr|static|inline|mutable|typename|struct|class|std|register|thread_local|extern|volatile)\b(?:\s*::)?/g, ' ').replace(/\s+/g, ' ').replace(/ ?([<>,*&[\]]) ?/g, '$1').trim()
    return depth > 8 ? s : s.replace(/(?<![\w:])[A-Za-z_]\w*/g, w => (alias.has(w) && !structs.has(w) ? clean(alias.get(w)!, depth + 1) : w))
  }
  const length = (n: string): number => (/^\d+$/.test(n) ? Number(n) : Number(new RegExp(`\\b(?:const|constexpr)\\b[^;=()]*\\b${n.replace(/\W/g, '')}\\s*=\\s*(\\d+)\\s*;`).exec(src)?.[1] ?? NaN))
  /** Copying one takes time that grows with what is in it. */
  function big(t: string, depth = 0): boolean {
    if (depth > 6 || /[*&]$/.test(t)) return false
    if (t.endsWith('[]')) return false
    const [name, args] = parts(t)
    if (BIG.test(name)) return true
    if (/^(?:pair|tuple|optional)$/.test(name)) return args.some(a => big(a, depth + 1))
    if (name === 'array') return big(args[0] ?? '', depth + 1) || length(args[1] ?? '') > 64
    if (name === 'bitset') return length(args[0] ?? '') > 4096
    return [...structs.get(name)?.values() ?? []].some(f => (f.endsWith('[]') ? big(f.replace(/(?:\[\])+$/, ''), depth + 1) : big(f, depth + 1)))
  }
  const known = (t: string) => !!t && (big(t) || structs.has(t) || /^(?:pair|tuple|array|bitset)</.test(t))
  /** What is in it: of the elements, or the thing that [] gives. */
  function element(t: string, key = false): string {
    if (t.endsWith('[]')) return t.slice(0, -2)
    const [name, a] = parts(t)
    if (name === 'string') return 'char'
    if (/map$|^(?:gp|cc)_hash_table$/.test(name)) return key ? a[1] ?? '' : a.length > 1 ? `pair<${a[0]},${a[1]}>` : ''
    if (name === 'vector' && a[0] === 'bool') return '' // a stand-in for the bit, so auto isn't a copy of it
    return BIG.test(name) || name === 'array' ? (key && /set$|stack|queue$|list$/.test(name) && name !== 'deque' ? '' : a[0] ?? '') : ''
  }
  function field(t: string, name: string): string {
    const [n, a] = parts(t)
    if (n === 'pair') return name === 'first' ? a[0] ?? '' : name === 'second' ? a[1] ?? '' : ''
    return structs.get(n)?.get(name) ?? ''
  }
  function varType(at: number, depth: number): string {
    const v = vars.get(at)
    if (!v || depth > 12) return ''
    if (v.type !== 'auto') return v.type
    const whole = v.init ? typeOf(v.init, depth + 1) : v.list ? element(typeOf(v.list, depth + 1)) : ''
    if (v.part === undefined) return whole
    const [n, a] = parts(whole)
    return /^(?:pair|tuple)$/.test(n) ? a[v.part] ?? '' : n === 'array' ? a[0] ?? '' : [...structs.get(n)?.values() ?? []][v.part] ?? ''
  }
  /** The type of something that exists already. Empty for a value that is made on the spot, and when it can't tell. */
  function typeOf(n: Node, depth = 0): string {
    if (depth > 12) return ''
    const [a, b, c] = kids(n).filter(k => /^[A-Z]/.test(k.name))
    if (/^(?:Type)?Identifier$/.test(n.name)) return varType(means(n.from), depth)
    if (n.name === 'ParenthesizedExpression') return a ? typeOf(a, depth + 1) : ''
    if (n.name === 'SubscriptExpression') return a ? element(typeOf(a, depth + 1), true) : ''
    if (n.name === 'FieldExpression') return a && b && !text(n).slice(a.to - n.from).trimStart().startsWith('->') ? field(typeOf(a, depth + 1), text(b)) : ''
    if (n.name === 'ConditionalExpression') { const x = b && c ? typeOf(b, depth + 1) : ''; return x && x === typeOf(c!, depth + 1) ? x : '' }
    if (n.name === 'CallExpression' && a?.name === 'FieldExpression') {
      const [of, name] = kids(a).filter(k => /^[A-Z]/.test(k.name))
      if (!of || !name || !/^(?:front|back|top|at)$/.test(text(name))) return ''
      const t = typeOf(of, depth + 1), [kind, args] = parts(t)
      return text(name) === 'at' ? element(t, true) : BIG.test(kind) ? kind === 'string' ? 'char' : args[0] ?? '' : ''
    }
    return ''
  }
  /** The variables that something is a part of. */
  function roots(n: Node, depth = 0): string[] {
    if (n.name === 'ConditionalExpression') { const k = kids(n).filter(x => /^[A-Z]/.test(x.name)); return [...roots(k[1]!, depth), ...roots(k[2]!, depth)] }
    if (/^(?:Type)?Identifier$/.test(n.name)) { const v = vars.get(means(n.from)), from = v?.ref && depth < 6 ? v.init ?? v.list : undefined; return [text(n), ...(from ? roots(from, depth + 1) : [])] }
    const first = kids(n).find(k => /^[A-Z]/.test(k.name))
    return first ? roots(first, depth) : []
  }
  /** Changing what these give isn't allowed, so nobody meant to. */
  const fixed = (n: Node) => /\.\s*top\s*\(\s*\)$/.test(text(n)) && /^priority_queue</.test((() => { let f = n; while (f.firstChild) { f = f.firstChild } return varType(means(f.from), 0) })())

  // ---- what there is ----
  type Made = { name: Node; type: string; typeAt: number; init?: Node; list?: Node; at: Node; alone: boolean; names?: Node[] }
  const made: Made[] = [], params: Made[] = []
  tree.iterate({
    enter: r => {
      const n = r.node
      if (r.name === 'AliasDeclaration' || r.name === 'TypeDefinition') {
        if (n.parent?.name === 'TemplateDeclaration') return false
        const m = /^using\s+(\w+)\s*=\s*([\s\S]+?);?$/.exec(text(n)) ?? (x => (x ? [x[0], x[2]!, x[1]!] : null))(/^typedef\s+([\s\S]+?)\s*\b(\w+)\s*;?$/.exec(text(n)))
        if (m && !/[[{]/.test(m[2]!)) alias.set(m[1]!, m[2]!)
        return false
      }
      if (/^(?:Struct|Class)Specifier$/.test(r.name)) { const name = n.getChild('TypeIdentifier'); if (name && n.getChild('FieldDeclarationList')) structs.set(text(name), new Map()) }
    },
  })
  tree.iterate({
    enter: r => {
      if (!/^(?:Field|Optional ?Parameter|OptionalParameter|Parameter)?Declaration$|^ForRangeLoop$/.test(r.name)) return
      const n = r.node, all = kids(n), decl = all.filter(k => /^(?:Init|Reference|Pointer|Array|StructuredBinding|Function)Declarator$|^(?:Field)?Identifier$/.test(k.name))
      const range = r.name === 'ForRangeLoop', first = range ? decl[0] : r.name === 'ForRangeLoop' ? undefined : decl[0]
      if (!first) return
      const start = range ? code.indexOf('(', n.from) + 1 : n.from, raw = code.slice(start, first.from), said = clean(raw).replace(/\[\[.*?\]\]/g, '').trim()
      if (!said) return
      const spot = start + /^\s*/.exec(raw)![0].length
      for (const d of range ? [first] : decl) {
        let x: Node | null = d, ref = false, type = said, init: Node | undefined
        if (r.name === 'OptionalParameterDeclaration' && d !== first) break
        for (; x && !/^(?:Field)?Identifier$|^StructuredBinding/.test(x.name);) {
          if (x.name === 'ReferenceDeclarator') ref = true
          else if (x.name === 'PointerDeclarator') type += '*'
          else if (x.name === 'ArrayDeclarator') type += '[]'
          else if (x.name === 'InitDeclarator') { const k = kids(x).filter(c => /^[A-Z]/.test(c.name)); init = k[1]; if (init?.name === 'ArgumentList') { const g = kids(init).filter(c => /^[A-Z]/.test(c.name)); init = g.length === 1 ? g[0] : undefined } }
          else if (x.name === 'FunctionDeclarator') {
            // vector<int> b(a); reads like a function that takes an a.
            const p = kids(x).find(c => c.name === 'ParameterList'), inner: Node[] = p ? kids(p).filter(c => /^[A-Z]/.test(c.name)) : [], only = inner.length === 1 && inner[0]!.name === 'ParameterDeclaration' ? kids(inner[0]!) : []
            if (r.name !== 'Declaration' || only.length !== 1 || means(only[0]!.from) < 0) { x = null; break }
            init = only[0]
          }
          x = kids(x).find(c => /Declarator$|^(?:Field)?Identifier$/.test(c.name)) ?? null
        }
        if (!x) continue
        const list = range ? kids(n).filter(k => /^[A-Z]/.test(k.name)).find(k => k.from >= first.to) : undefined
        if (r.name === 'FieldDeclaration') { let s = n.parent; while (s && !/^(?:Struct|Class)Specifier$/.test(s.name)) s = s.parent; const name = s?.getChild('TypeIdentifier'); if (name) structs.get(text(name))?.set(text(x), type); vars.set(x.from, { type, ref }); continue }
        const names = x.name === 'StructuredBindingDeclarator' ? kids(x).filter(c => c.name === 'Identifier') : [x]
        names.forEach((k, i) => vars.set(k.from, { type, ref, ...(init ? { init } : {}), ...(list ? { list } : {}), ...(names.length > 1 || x!.name !== 'Identifier' ? { part: i } : {}) }))
        if (ref || !names.length || /[*\]]$/.test(type) || /\bstatic\b|&/.test(raw)) continue
        const one: Made = { name: x, type, typeAt: spot, at: n, alone: range || decl.length === 1, names, ...(init ? { init } : {}), ...(list ? { list } : {}) }
        if (r.name === 'Declaration' || range) made.push(one)
        else if (/Parameter/.test(r.name)) params.push(one)
      }
    },
  })
  // `auto c{v}` is emptied for the parser, so what is inside is read here.
  for (const m of made) if (m.init?.name === 'Number' && !/^\d/.test(text(m.init))) delete m.init

  const end = (at: Node): { from: number; to: number; node: Node } | null => {
    let s: Node | null = at.parent
    if (at.name === 'ForRangeLoop') { const body = at.lastChild; return body ? { from: body.from, to: body.to, node: body } : null }
    while (s && !BLOCK.test(s.name) && !/Statement$|^ForRangeLoop$/.test(s.name)) s = s.parent
    return s && !/^(?:Program|TranslationUnit)$/.test(s.name) ? { from: at.to, to: s.to, node: s } : null
  }
  const mentions = (name: Node, from: number, to: number): number[] => {
    const w = text(name), own = means(name.from)
    return own < 0 ? [] : [...src.slice(from, to).matchAll(new RegExp(`(?<![\\w])${w}(?!\\w)`, 'g'))].map(m => from + m.index).filter(at => !/(?:\.|->)\s*$/.test(src.slice(Math.max(0, at - 6), at)) && means(at) === own)
  }
  const statement = (at: number): Node | null => { let n: Node | null = tree.resolveInner(at, 1); while (n && !/Statement$|Declaration$/.test(n.name)) n = n.parent; return n }

  /** Whether the statement does nothing but change the variable, whose first mention is at `at`. */
  function onlyChanges(s: Node, w: string, type: string, own: (at: number) => boolean): boolean {
    if (s.name !== 'ExpressionStatement') return false
    const t = src.slice(s.from, s.to).replace(/\s*;\s*$/, ''), chain = `${w}((?:\\s*\\.\\s*\\w+(?![\\w\\s]*\\()|\\s*\\[(?:[^\\[\\]]|\\[[^\\[\\]]*\\])*\\])*)`
    const inside = (rest: string) => !new RegExp(`(?<![\\w.])${w}\\s*(?:\\+\\+|--|=(?!=))`).test(rest)
    if (/,(?![^(]*\))/.test(t.replace(/\([^()]*\)|\[[^[\]]*\]/g, ''))) return false
    let m = new RegExp(`^${chain}\\s*(?:=(?!=)|(?:[-+*/%&|^]|<<|>>)=|\\+\\+$|--$)([\\s\\S]*)$`).exec(t) ?? new RegExp(`^(?:\\+\\+|--)\\s*${chain}()$`).exec(t)
    if (m) return own(s.from + t.indexOf(w)) && inside(m[2]!) && (m[1] ? known(type) : !!type)
    if ((m = new RegExp(`^(?:std\\s*::\\s*)?cin\\s*>>\\s*${chain}$`).exec(t))) return !m[1] || known(type)
    if (!known(type)) return false
    if ((m = new RegExp(`^${chain}\\s*\\.\\s*(\\w+)\\s*\\(`).exec(t))) return big(type) && !LOOKS.test(m[2]!) && !/^(?:swap|merge|splice)$/.test(m[2]!) && closing(t, m[0].length - 1) === t.length - 1
    m = new RegExp(`^(?:(?:std|ranges)\\s*::\\s*)*(\\w+)\\s*\\(\\s*(?:${chain}|(?:begin|all)\\s*\\(\\s*${w}\\s*\\))`).exec(t)
    return !!m && CHANGES.test(m[1]!) && /^(?:(?:stable_|partial_)?sort|reverse|rotate|iota|fill|shuffle|nth_element|Sort)$/.test(m[1]!) && means(s.from + t.indexOf(m[1]!)) < 0
  }
  /** Its last mention changes it, and nothing can look at it after that. */
  function lost(m: Made, type: string, scope: { from: number; to: number; node: Node }): boolean {
    const w = text(m.name), at = mentions(m.name, scope.from, scope.to), own = new Set(at)
    if (!at.length) return false
    const area = src.slice(scope.from, scope.to)
    // Someone else may look at it: a reference, an iterator, a lambda.
    if (new RegExp(`&\\s*\\w+\\s*=\\s*${w}(?!\\w)|&\\s*\\w+\\s*:\\s*${w}\\s*\\)|(?:[=(,]|return)\\s*&\\s*${w}(?!\\w)|=\\s*(?:std::)?(?:${w}\\s*\\.\\s*(?:r?begin|r?end|find|lower_bound|upper_bound|data|c_str|insert|emplace)\\b|(?:begin|end|lower_bound|upper_bound|ref)\\s*\\(\\s*${w}(?!\\w))|->`).test(area.replace(/->\s*(?:decltype\([^)]*\)|[\w:<>]+)\s*\{/g, '{'))) return false
    for (const p of at) for (let n: Node | null = tree.resolveInner(p, 1); n && n.from >= scope.from && n.to < scope.to; n = n.parent) if (/Lambda/.test(n.name)) return false
    const last = statement(at[at.length - 1]!)
    if (!last || last.from < scope.from || !onlyChanges(last, w, type, p => own.has(p))) return false
    for (let n: Node | null = last.parent; n && n.from >= scope.from && (n.from > scope.node.from || n.to < scope.node.to); n = n.parent) {
      if (LOOP.test(n.name)) for (const p of at) if (p >= n.from && p < n.to) { const s = statement(p); if (!s || !onlyChanges(s, w, type, x => own.has(x))) return false }
    }
    return true
  }
  /** Nobody changes it, and it isn't handed over. */
  const still = (names: string[], from: number, to: number) => !changes(code, 'cpp', from, to, names, new Set())
  const given = (w: string, from: number, to: number) => new RegExp(`\\b(?:move|swap|forward|exchange|ref|async|thread)\\s*(?:<[^>]*>)?\\s*\\([^;]*(?<!\\w)${w}(?!\\w)|\\breturn\\s+${w}\\s*;|\\bco_`).test(src.slice(from, to))
  /** Reading a map with [] can add to it, so a const one doesn't have it. */
  const keyed = (m: Made, type: string, from: number, to: number) => /map</.test(type) && new RegExp(`(?<![\\w.])(?:${m.names!.map(text).join('|')})(?:\\s*\\.\\s*\\w+)*\\s*\\[`).test(src.slice(from, to))
  const kept = (n: Node) => KEEP.test(code.slice(code.lastIndexOf('\n', n.from - 1) + 1, (code.indexOf('\n', n.from) + 1 || code.length + 1) - 1)) 

  function fix(m: Made, constant: boolean): Copy['fix'] {
    if (!m.alone) return
    const raw = code.slice(m.typeAt, m.name.from), type = raw.trimEnd(), had = /^(?:.*\s)?const\b/.test(type), pre = constant && !had ? 'const ' : ''
    return { label: `Make it ${pre || had ? 'const ' : ''}${type.replace(/\bconst\s+/, '').length < 24 ? type.replace(/\bconst\s+/, '') : 'a reference'}${type.replace(/\bconst\s+/, '').length < 24 ? '&' : ''}`, edits: [...(pre ? [{ from: m.typeAt, to: m.typeAt, text: pre }] : []), { from: m.typeAt + type.length, to: m.typeAt + type.length, text: '&' }] }
  }
  const mark = (m: Made) => ({ from: m.typeAt, to: m.name.to })
  const short = (n: Node) => { const t = text(n).replace(/\s+/g, ' '); return t.length < 40 ? `\`${t}\`` : 'the original' }

  const picked = (n: Node) => { const [, a, b] = kids(n).filter(k => /^[A-Z]/.test(k.name)); return n.name === 'ConditionalExpression' && a && b ? `${short(a)} or ${short(b)}` : short(n) }
  for (const m of made) {
    const scope = end(m.at), from = m.init ?? m.list
    if (!scope || !from || kept(m.at) || !VALUE.test(from.name) && from.name !== 'TypeIdentifier') continue
    const source = typeOf(from), whole = m.list ? element(source) : source
    // string s = c, with c a const char*, makes a string. That isn't a copy of one.
    if (!whole || (m.type !== 'auto' && m.type !== whole)) continue
    const w = m.names!.map(text), bind = m.name.name === 'StructuredBindingDeclarator'
    if (!m.list && !known(whole) && !(NUMBER.test(whole) && /^(?:Subscript|Field)Expression$/.test(from.name))) continue
    const constant = fixed(from) || (!!m.list && /set</.test(source.slice(0, 20)) && /^(?:multi|unordered_|unordered_multi)?set</.test(source)) || new RegExp(`\\bconst\\b[^;(){}]*&\\s*(?:${roots(from).join('|')})(?!\\w)`).test(src.slice(0, from.from))
    const gone = !constant && m.names!.filter((name, i) => lost({ ...m, name }, bind ? varType(m.names![i]!.from, 0) : whole, scope))
    if (gone && gone.length) {
      const x = gone.map(g => `\`${text(g)}\``).join(' and ')
      copies.push({ ...mark(m), kind: 'lost', message: m.list ? `The change is lost: ${x} ${gone.length > 1 ? 'are copies' : 'is a copy'}, and ${short(from)} stays as it was.` : `The change is lost: ${x} is a copy, and ${picked(from)} stays as it was.`, ...((f => (f ? { fix: f } : {}))(fix(m, false))) })
      continue
    }
    if (!big(whole)) continue
    const base = roots(from)
    // Picking one of two and then changing it: rarely about a copy.
    if (from.name === 'ConditionalExpression' && !constant && !still(w, scope.from, scope.to)) {
      copies.push({ ...mark(m), kind: 'lost', message: `\`${w[0]}\` is a copy, so changing it leaves ${picked(from)} as it was.`, ...((f => (f ? { fix: f } : {}))(fix(m, false))) })
      continue
    }
    const used = keyed(m, whole, scope.from, scope.to)
    if (!base.length || !still([...w, ...base], scope.from, scope.to) || w.some(x => given(x, scope.from, scope.to))) continue
    if (used && constant) continue
    copies.push({ ...mark(m), kind: 'slow', message: m.list ? `Every round copies ${bind ? 'an element' : `a whole \`${parts(whole)[0]}\``} into ${bind ? `\`[${w.join(', ')}]\`` : `\`${w[0]}\``}, and nothing changes it.` : `This copies the whole \`${parts(whole)[0]}\`, and neither one changes after that.`, ...((f => (f ? { fix: f } : {}))(fix(m, !used))) })
  }
  for (const m of params) {
    const list = m.at.parent, holder = list?.parent, fn = holder?.parent, body = fn && kids(fn).find(k => k.name === 'CompoundStatement')
    if (!body || !/^(?:FunctionDefinition|LambdaExpression)$/.test(fn!.name) || kept(m.at) || !known(m.type) || /\boverride\b/.test(src.slice(holder!.from, body.from))) continue
    const scope = { from: body.from, to: body.to, node: body }, w = text(m.name)
    if (lost(m, m.type, scope)) { copies.push({ ...mark(m), kind: 'lost', message: `The change is lost: \`${w}\` is a copy, and what the caller gave stays as it was.`, ...((f => (f ? { fix: f } : {}))(fix(m, false))) }); continue }
    // What a constructor keeps is copied either way.
    if (!big(m.type) || !still([w], holder!.to, scope.to) || given(w, holder!.to, scope.to) || !mentions(m.name, holder!.to, scope.to).length) continue
    const used = keyed(m, m.type, scope.from, scope.to)
    copies.push({ ...mark(m), kind: 'slow', message: `Every call copies the whole \`${parts(m.type)[0]}\`, and nothing changes it.`, ...((f => (f ? { fix: f } : {}))(fix(m, !used))) })
  }
  return copies.sort((a, b) => a.from - b.from)
}
