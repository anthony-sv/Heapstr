import { javaLanguage } from '@codemirror/lang-java'
import { pythonLanguage } from '@codemirror/lang-python'
import { parser as cppParser } from '@lezer/cpp'
import { simplify } from './instrument.ts'
import type { Lang } from './types.ts'

// Where a name is defined, within one file. Scopes, overloads and members are followed; types are only looked at as
// far as they are written down, so `auto x = f()` says nothing about x's members, and then any member of that name will do.

type Node = ReturnType<typeof cppParser.parse>['topNode']
type Def = {
  name: string; from: number; to: number
  /** where the name can be used without a dot */ scope: [number, number]
  /** a variable can't be used before it is there; functions, types and members can */ late: boolean
  /** the struct, class, enum or namespace it belongs to */ owner?: string
  /** how many arguments it takes, and whether this is where its body is */ fn?: { least: number; most: number; body: boolean }
  /** the type in front of it, or what an auto variable starts as */ type?: string
}
export type Definition = { word: string; from: number; to: number; /** nothing when it isn't defined in this file */ target?: { from: number; to: number }; /** the word is the definition itself */ here?: boolean }

const kids = (n: Node) => { const out: Node[] = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out }
const kid = (n: Node, ...names: string[]) => kids(n).find(c => names.includes(c.name))
const up = (n: Node | null, names: RegExp) => { let x = n; while (x && !names.test(x.name)) x = x.parent; return x }
const each = (n: Node, visit: (n: Node) => void) => { visit(n); for (let c = n.firstChild; c; c = c.nextSibling) each(c, visit) }
const last = <T,>(a: T[]) => a[a.length - 1]

const blank = (s: string) => s.replace(/[^\n]/g, ' ')
/** The code with comments and text in quotes blanked out, everything else in its place. */
function bare(code: string, lang: Lang): string {
  // f"{n}" and $"{n}" have code in them: only the text around it goes. The + keeps two of them from reading as one thing.
  const text = (s: string) => {
    if (!(lang === 'python' ? /^[rR]?[fF]/ : /^@?\$/).test(s)) return blank(s)
    return s.replace(/\{\{|\}\}|\{((?:[^{}\n]|\{[^{}\n]*\})*)\}|[^{}\n]/g, (m, e: string | undefined) => {
      if (e === undefined) return ' '.repeat(m.length)
      const code = /^(?:"[^"]*"|'[^']*'|\([^()]*\)|\[[^\]]*\]|!=|[^:!"'([])*/.exec(e)![0]
      return `+${bare(code, lang)}${e.slice(code.length).replace(/\{(\w+)\}|./g, (x, w: string | undefined) => (w ? `+${w}+` : ' '))}+`
    })
  }
  if (lang === 'csharp') return code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?:\$@|@\$|@)"(?:""|[^"])*"|\$?"(?:\\.|[^"\\\n])*"|(?<![0-9a-fA-F])'(?:\\.|[^'\\\n])*'/g, text)
  return lang === 'python'
    ? code.replace(/(?:\b[rR]?[fF][rR]?)(?:'''[\s\S]*?'''|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|'''[\s\S]*?'''|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, text)
    : code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|(?<![0-9a-fA-F])'(?:\\.|[^'\\\n])*'/g, blank)
}

// ---- C++ ----

const DECLARES = /^(Declaration|FieldDeclaration|ParameterDeclaration|OptionalParameterDeclaration|VariadicParameterDeclaration|FunctionDefinition|TypeDefinition|ForRangeLoop|ConditionClause)$/
const WRAPS = /^(InitDeclarator|PointerDeclarator|ReferenceDeclarator|ArrayDeclarator|StructuredBindingDeclarator|FunctionDeclarator|ParenthesizedDeclarator|VariadicDeclarator|BitfieldClause)$/
const BLOCK = /^(CompoundStatement|ForStatement|ForRangeLoop|IfStatement|WhileStatement|SwitchStatement|LambdaExpression|FunctionDefinition|StructSpecifier|ClassSpecifier|UnionSpecifier|NamespaceDefinition|TemplateDeclaration|CatchClause|Program)$/
const OWNER = /^(StructSpecifier|ClassSpecifier|UnionSpecifier|NamespaceDefinition)$/

/** Without plain starting values outside round brackets: the parser loses its way in the fields of `int l = 0, r = 0;`. Everything stays in its place. */
function withoutValues(s: string): string {
  let out = '', depth = 0
  for (let i = 0; i < s.length;) {
    const c = s[i]!
    if (c === '(') depth++; else if (c === ')') depth--
    const m = c === '=' && depth === 0 && /[\w\]\s]/.test(s[i - 1] ?? '') && !/\bauto\b[^;{}]*$/.test(out.slice(-120)) ? /^=\s*(?:-?[\w.]+|\{[^{};]*\})\s*(?=[,;])/.exec(s.slice(i, i + 400)) : null
    out += m ? blank(m[0]) : c
    i += m ? m[0].length : 1
  }
  return out
}

function cppDefs(code: string): Def[] {
  const defs: Def[] = [], text = (n: Node) => code.slice(n.from, n.to), src = bare(code, 'cpp')
  const nameOf = (o: Node | null) => { const id = o && kid(o, 'TypeIdentifier', 'Identifier'); return id ? text(id) : undefined }
  const scope = (n: Node | null): [Node, [number, number]] => {
    let s = up(n, BLOCK)!
    // A template's own names reach over what it declares; what it declares is known outside it.
    while (s.name === 'TemplateDeclaration' || (s.name === 'CompoundStatement' && s.parent?.name === 'NamespaceDefinition')) s = up(s.parent, BLOCK)!
    return [s, s.name === 'Program' ? [0, code.length] : [s.from, s.to]]
  }
  const add = (id: Node, from: Node | null, more: Partial<Def> = {}) => {
    const [s, range] = scope(from), owner = OWNER.test(s.name) ? nameOf(s) : undefined
    defs.push({ name: text(id), from: id.from, to: id.to, scope: range, late: !owner && s.name !== 'Program', ...(owner ? { owner } : {}), ...more })
  }
  each(cppParser.parse(withoutValues(simplify(src))).topNode, n => {
    if (n.name === 'StructSpecifier' || n.name === 'ClassSpecifier' || n.name === 'UnionSpecifier' || n.name === 'EnumSpecifier') {
      const id = kid(n, 'TypeIdentifier')
      if (id && kid(n, 'FieldDeclarationList', 'EnumeratorList')) add(id, n.parent, { late: false })
    } else if (n.name === 'Enumerator') {
      const of = up(n, /^EnumSpecifier$/), id = n.firstChild
      if (id && of) add(id, of.parent, { late: false, ...(nameOf(of) ? { owner: nameOf(of)! } : {}) })
    } else if (n.name === 'NamespaceDefinition' || n.name === 'AliasDeclaration') {
      const id = kid(n, 'TypeIdentifier', 'Identifier')
      if (id) add(id, n.parent, { late: false })
    } else if (/^(Optional|Variadic)?TypeParameterDeclaration$/.test(n.name)) {
      const id = kid(n, 'TypeIdentifier'), of = up(n, /^TemplateDeclaration$/)
      if (id && of) defs.push({ name: text(id), from: id.from, to: id.to, scope: [of.from, of.to], late: false })
    } else if (/^(Identifier|FieldIdentifier|TypeIdentifier|ScopedIdentifier)$/.test(n.name)) {
      // A name being declared sits at the front of its declarators, however many there are around it.
      let at = n, fn: Node | null = null
      while (at.parent && WRAPS.test(at.parent.name)) {
        const p: Node = at.parent
        if (p.name === 'FunctionDeclarator') fn = p
        if (p.name !== 'StructuredBindingDeclarator' && kids(p).find(c => !/^([*&]|&&|\.\.\.|\(|TypeQualifier|const)$/.test(c.name))?.from !== at.from) return
        at = p
      }
      const d = at.parent
      if (!d || !DECLARES.test(d.name)) return
      const lambda = up(n, /^(LambdaExpression|ParameterList)$/)
      if (n.name === 'TypeIdentifier' && d.name !== 'TypeDefinition') return
      if (d.name === 'ForRangeLoop' || d.name === 'ConditionClause') { const colon = kid(d, ':'); if (at.name === n.name && d.name === 'ConditionClause') return; if (colon ? at.from > colon.from : d.name === 'ForRangeLoop' && src.slice(d.from, at.from).replace(/::/g, '').includes(':')) return }
      // The first thing in a declaration is its type, unless something was in front of it.
      const front = kids(d).filter(c => !/^(const|static|\(|for|typedef|TypeQualifier|StorageClassSpecifier|virtual|inline)$/.test(c.name))
      if (n.name !== 'ScopedIdentifier' && at === n && front[0]?.from === n.from) return
      if (n.name === 'ScopedIdentifier' && !fn) return
      const type = src.slice(d.from, at.from).split(',')[0]!.trim()
      const init = /\bauto\b/.test(type) && at.name === 'InitDeclarator' ? src.slice(n.to, at.to) : ''
      let of: Partial<Def> = {}, id = n
      if (fn) {
        const list = kid(fn, 'ParameterList'), ps = list ? kids(list).filter(c => c.name.endsWith('Declaration')) : []
        const body = d.name === 'FunctionDefinition'
        of = { fn: { least: ps.filter(c => c.name === 'ParameterDeclaration').length, most: ps.some(c => c.name.startsWith('Variadic')) || (list && kid(list, '...')) ? Infinity : ps.length, body } }
        if (body || at.parent?.name === 'FieldDeclaration') of.late = false
        // `vector<int> a(n)` reads like a function being announced, so it can be a variable too.
        else of.type = type
      } else of = { type: init ? `auto ${init}` : type }
      if (n.name === 'ScopedIdentifier') {
        id = last(kids(n))!
        const owner = src.slice(n.from, id.from).split('::').at(-2)?.replace(/<.*/, '').trim()
        if (owner) of.owner = owner
      }
      // Parameters belong to the function they are for, not to the block that function is in.
      const inside = /ParameterDeclaration$/.test(d.name) ? up(d, /^(FunctionDefinition|LambdaExpression|TemplateDeclaration|FunctionDeclarator|Declaration|FieldDeclaration)$/) : null
      if (inside) {
        const s = inside.name === 'FunctionDeclarator' ? (inside.parent && up(inside, /^FunctionDefinition$/)) ?? inside : lambda ? up(d, /^(LambdaExpression|FunctionDefinition|TemplateDeclaration)$/) ?? inside : inside
        defs.push({ name: text(id), from: id.from, to: id.to, scope: [s.from, s.to], late: false, ...of })
      } else add(id, d.name === 'FunctionDefinition' ? d.parent : d, of)
    }
  })
  for (const m of code.matchAll(/^([ \t]*#[ \t]*define[ \t]+)([A-Za-z_]\w*)(\([^)\n]*\))?/gm)) {
    const at = m.index + m[1]!.length
    defs.push({ name: m[2]!, from: at, to: at + m[2]!.length, scope: [0, code.length], late: false })
  }
  return defs
}

// ---- Java ----

function javaDefs(code: string): Def[] {
  const defs: Def[] = []
  each(javaLanguage.parser.parse(code).topNode, n => {
    if (n.name !== 'Definition') return
    const p = n.parent!, name = code.slice(n.from, n.to)
    const type = /^(Class|Interface|Enum|Record|AnnotationType)Declaration$/.test(p.name), method = /^(Method|Constructor)Declaration$/.test(p.name)
    const s = up(type || method ? p.parent : p, /^(Block|ConstructorBody|ForStatement|EnhancedForStatement|LambdaExpression|MethodDeclaration|ConstructorDeclaration|TryWithResourcesStatement|TryStatement|CatchClause|ClassBody|InterfaceBody|EnumBody|Program)$/)!
    const of = /Body$/.test(s.name) && s.name !== 'ConstructorBody' ? kid(s.parent!, 'Definition') : undefined
    const list = method ? kid(p, 'FormalParameters') : undefined, ps = list ? kids(list).filter(c => /Parameter$/.test(c.name)) : []
    const declared = up(p, /^(LocalVariableDeclaration|FieldDeclaration|FormalParameter|SpreadParameter|EnhancedForStatement|ForSpec|Resource)$/)
    const start = declared ? code.slice(declared.from, n.from).trim() : ''
    defs.push({
      name, from: n.from, to: n.to, scope: s.name === 'Program' ? [0, code.length] : [s.from, s.to], late: !type && !method && !of,
      ...(of ? { owner: code.slice(of.from, of.to) } : {}),
      ...(method ? { fn: { least: ps.filter(c => c.name !== 'SpreadParameter').length, most: ps.some(c => c.name === 'SpreadParameter') ? Infinity : ps.length, body: !!kid(p, 'Block', 'ConstructorBody') } } : type ? {} : { type: /\bvar\b/.test(start) ? `auto ${code.slice(n.to, p.to)}` : start }),
    })
  })
  return defs
}

// ---- Python ----

function pythonDefs(code: string): Def[] {
  const defs: Def[] = [], text = (n: Node) => code.slice(n.from, n.to)
  const holder = (n: Node | null) => up(n, /^(FunctionDefinition|LambdaExpression|\w*ComprehensionExpression|ClassDefinition|Script)$/)!
  const add = (id: Node, from: Node | null, more: Partial<Def> = {}) => {
    const s = holder(from), of = s.name === 'ClassDefinition' ? kid(s, 'VariableName') : undefined
    // What a class holds is reached through a dot, except inside the class's own lines.
    defs.push({ name: text(id), from: id.from, to: id.to, scope: s.name === 'Script' ? [0, code.length] : [s.from, s.to], late: false, ...(of ? { owner: text(of) } : {}), ...more })
  }
  const targets = (n: Node, visit: (id: Node) => void) => {
    if (n.name === 'VariableName' || n.name === 'MemberExpression') visit(n)
    else if (/^(TupleExpression|ArrayExpression|ParenthesizedExpression)$/.test(n.name)) for (const c of kids(n)) targets(c, visit)
  }
  each(pythonLanguage.parser.parse(code).topNode, n => {
    const all = kids(n)
    if (n.name === 'FunctionDefinition' || n.name === 'ClassDefinition') {
      const id = kid(n, 'VariableName'), list = kid(n, 'ParamList')
      if (!id) return
      if (n.name === 'ClassDefinition') return add(id, n.parent)
      const ps = list ? kids(list) : [], names = ps.filter((c, i) => c.name === 'VariableName' && ps[i - 1]?.name !== 'AssignOp'), self = holder(n.parent).name === 'ClassDefinition' && /^(self|cls)$/.test(names[0] ? text(names[0]) : '') ? 1 : 0
      const free = ps.filter(c => c.name === 'AssignOp').length
      add(id, n.parent, { fn: { least: names.length - self - free, most: ps.some(c => c.name === '*' || c.name === '**') ? Infinity : names.length - self, body: true } })
    } else if (n.name === 'ParamList') {
      all.forEach((c, i) => { if (c.name === 'VariableName' && all[i - 1]?.name !== 'AssignOp') add(c, n.parent, { type: all[i + 1]?.name === 'TypeDef' ? text(all[i + 1]!) : 'auto' }) })
    } else if (n.name === 'AssignStatement') {
      const at = all.findLastIndex(c => c.name === 'AssignOp'), value = at < 0 ? '' : code.slice(all[at]!.to, n.to)
      for (const c of all.slice(0, at < 0 ? 1 : at)) targets(c, id => {
        if (id.name === 'VariableName') return add(id, n, { type: `auto ${value}` })
        const prop = kid(id, 'PropertyName'), of = up(n, /^ClassDefinition$/), name = of && kid(of, 'VariableName')
        if (prop && name && /^self\b/.test(text(id))) defs.push({ name: text(prop), from: prop.from, to: prop.to, scope: [0, 0], late: false, owner: text(name), type: `auto ${value}` })
      })
    } else if (n.name === 'ForStatement' || /ComprehensionExpression$/.test(n.name)) {
      let on = false
      for (const c of all) { if (c.name === 'for') on = true; else if (c.name === 'in') on = false; else if (on) targets(c, id => { if (id.name === 'VariableName') add(id, n) }) }
    } else if (n.name === 'NamedExpression' && all[0]?.name === 'VariableName') add(all[0], n)
    else if (n.name === 'ImportStatement') {
      const at = all.findIndex(c => c.name === 'import')
      all.forEach((c, i) => { if (i > at && c.name === 'VariableName' && all[i + 1]?.name !== 'as') add(c, n) })
    } else if (n.name === 'WithStatement' || n.name === 'TryStatement') all.forEach((c, i) => { if (c.name === 'VariableName' && all[i - 1]?.name === 'as') add(c, n) })
  })
  return defs
}

// ---- C#, which has no parser here: read by its words and brackets ----

const NOT_TYPE = /^(return|new|await|else|throw|in|is|as|case|goto|yield|using|not|and|or|when|do|break|continue|delegate|out|ref|params|this|static|public|private|protected|internal|readonly|const|sealed|override|virtual|abstract|async|partial|if|while|for|foreach|switch|class|struct|record|enum|interface|namespace|select|where|from|let|orderby|by|on|equals|into)$/

function csharpDefs(code: string): Def[] {
  const src = bare(code, 'csharp'), defs: Def[] = []
  const close = new Map<number, number>(), blocks: { from: number; to: number; owner?: string }[] = [], open: number[] = []
  for (let i = 0; i < src.length; i++) {
    if ('([{'.includes(src[i]!)) open.push(i)
    else if (')]}'.includes(src[i]!)) { const o = open.pop(); if (o !== undefined) { close.set(o, i); if (src[i] === '}') blocks.push({ from: o, to: i }) } }
  }
  for (const m of src.matchAll(/\b(?:class|struct|record(?:\s+(?:class|struct))?|interface|enum|namespace)\s+([A-Za-z_]\w*)/g)) {
    const from = m.index + m[0].length - m[1]!.length, b = src.indexOf('{', from), stop = src.indexOf(';', from)
    if (b >= 0 && (stop < 0 || b < stop)) { const x = blocks.find(q => q.from === b); if (x) x.owner = m[1]! }
    const s = around(from)
    defs.push({ name: m[1]!, from, to: from + m[1]!.length, scope: s ? [s.from, s.to] : [0, code.length], late: false, ...(s?.owner ? { owner: s.owner } : {}) })
  }
  function around(at: number) { return blocks.filter(b => b.from < at && at < b.to).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0] }
  const paren = (at: number) => [...close].filter(([o, c]) => src[o] === '(' && o < at && at < c).sort((a, b) => b[0] - a[0])[0]
  const count = (o: number, c: number) => (src.slice(o + 1, c).trim() ? pieces(src, o + 1, c) : 0)
  const variable = (from: number, name: string, type: string) => {
    const p = paren(from), b = around(from)
    let scope: [number, number] = b ? [b.from, b.to] : [0, code.length], owner = p ? undefined : b?.owner
    if (p) {
      // Something named in brackets lasts for what follows them: a body, or up to the end of the statement.
      const next = /^\s*(where[^{;]*)?(\{|=>)?/.exec(src.slice(p[1] + 1))!, at = p[1] + next[0].length
      if (next[2] === '{') scope = [p[0], close.get(at) ?? code.length]
      else if (/(for|foreach|using|while|=>)\s*$/.test(src.slice(Math.max(0, p[0] - 8), p[0])) || next[2] === '=>') { const end = src.indexOf(';', p[1]); scope = [p[0], end < 0 ? code.length : end] }
      owner = undefined
    }
    defs.push({ name, from, to: from + name.length, scope, late: !owner && !!b, ...(owner ? { owner } : {}), type })
  }
  // A type, then a name: what comes after tells a function from a variable.
  for (const m of src.matchAll(/([A-Za-z_][\w.]*(?:<[\w\s,.<>[\]?()]*>)?(?:\[[\s,]*\])*\??)\s+([A-Za-z_]\w*)\s*(<[\w\s,]*>\s*)?(?=(=>|=(?!=)|[;,(){:]|in\b))/g)) {
    const type = m[1]!, name = m[2]!, from = m.index + m[0].lastIndexOf(name, m[0].length - (m[3]?.length ?? 0)), next = m[4]!
    if (NOT_TYPE.test(type) || NOT_TYPE.test(name)) continue
    if (next === '(') {
      const o = src.indexOf('(', from), c = close.get(o)
      if (c === undefined || !/^\s*(\{|=>|where\b|;)/.test(src.slice(c + 1))) continue
      const b = around(from), args = src.slice(o + 1, c), all = count(o, c)
      defs.push({ name, from, to: from + name.length, scope: b ? [b.from, b.to] : [0, code.length], late: false, ...(b?.owner ? { owner: b.owner } : {}), fn: { least: all - (args.match(/=/g)?.length ?? 0) - (/\bparams\b/.test(args) ? 1 : 0), most: /\bparams\b/.test(args) ? Infinity : all, body: !/^\s*;/.test(src.slice(c + 1)) } })
      continue
    }
    variable(from, name, type === 'var' ? `auto ${src.slice(from + name.length, src.indexOf(';', from) + 1)}` : type)
    // int a = 1, b = 2;
    if (next === '=' || next === ',') if (!paren(from) || /\bfor\s*$/.test(src.slice(0, paren(from)![0]))) {
      let i = from + name.length
      for (; i < src.length && src[i] !== ';'; i++) {
        if (close.has(i)) { i = close.get(i)!; continue }
        const more = src[i] === ',' ? /^,\s*([A-Za-z_]\w*)/.exec(src.slice(i)) : null
        if (more) variable(i + more[0].length - more[1]!.length, more[1]!, type)
        if (src[i] === ')' || src[i] === '}') break
      }
    }
  }
  for (const m of src.matchAll(/\bvar\s*(\()([^()]*)\)/g)) for (const x of m[2]!.matchAll(/[A-Za-z_]\w*/g)) {
    const from = m.index + m[0].indexOf('(') + 1 + x.index, b = around(from)
    defs.push({ name: x[0], from, to: from + x[0].length, scope: b ? [b.from, b.to] : [0, code.length], late: !!b })
  }
  // x => ..., and (x, y) => ...
  for (const m of src.matchAll(/(?:\(([\w\s,]*)\)|\b([A-Za-z_]\w*))\s*=>/g)) for (const x of (m[1] ?? m[2]!).matchAll(/[A-Za-z_]\w*/g)) {
    const from = m.index + (m[1] === undefined ? 0 : 1) + x.index, after = m.index + m[0].length, b = /^\s*\{/.exec(src.slice(after))
    let end = b ? close.get(after + b[0].length - 1) ?? code.length : after, depth = 0
    if (!b) for (; end < src.length; end++) { const c = src[end]!; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c) && --depth < 0) break; else if (c === ';' || (c === ',' && !depth)) break }
    if (!defs.some(d => d.from === from)) defs.push({ name: x[0], from, to: from + x[0].length, scope: [from, end], late: false })
  }
  return defs
}

// ---- which one is meant ----

/** How many things there are between two places, going by the commas outside brackets. */
function pieces(src: string, from: number, to: number): number {
  let n = 1, depth = 0
  for (let i = from; i < to; i++) { const c = src[i]!; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && !depth) n++ }
  return n
}
/** The arguments of a call that starts right after the name, or null when it isn't one. */
function argsAt(src: string, at: number): number | null {
  const m = /^\s*(<[\w\s,:*&<>]*>)?\s*\(/.exec(src.slice(at, at + 300))
  if (!m) return null
  const from = at + m[0].length
  let depth = 1, i = from
  for (; i < src.length && depth; i++) { if ('([{'.includes(src[i]!)) depth++; else if (')]}'.includes(src[i]!)) depth-- }
  return src.slice(from, i - 1).trim() ? pieces(src, from, i - 1) : 0
}

let kept: { code: string; lang: Lang; defs: Def[]; src: string } | null = null
function read(code: string, lang: Lang) {
  if (kept?.code !== code || kept.lang !== lang) kept = { code, lang, src: bare(code, lang), defs: (lang === 'cpp' ? cppDefs : lang === 'java' ? javaDefs : lang === 'python' ? pythonDefs : csharpDefs)(code) }
  return kept
}

/** The definition of the name at a place. Null when there is no name there, such as in a comment. */
export function definitionAt(code: string, lang: Lang, pos: number): Definition | null {
  if (code.length > 400_000) return null
  const start = pos - /\w*$/.exec(code.slice(Math.max(0, pos - 200), pos))![0].length, word = /^[A-Za-z_]\w*/.exec(code.slice(start, start + 200))?.[0]
  if (!word) return null
  const { defs, src } = read(code, lang)
  if (!src.slice(start, start + word.length).trim()) return null
  const out: Definition = { word, from: start, to: start + word.length }
  const named = defs.filter(d => d.name === word)
  const args = argsAt(src, start + word.length)
  const fits = (d: Def) => (!d.fn || args === null ? 1 : args >= d.fn.least && args <= d.fn.most ? 2 : 0)
  const body = (d: Def): Def => (d.fn && !d.fn.body ? named.find(x => x.fn?.body && x.owner === d.owner && x.fn.least <= d.fn!.most && x.fn.most >= d.fn!.least) ?? d : d)
  const go = (d: Def | undefined): Definition => {
    if (!d) return out
    const t = body(d)
    return t.from === start ? { ...out, here: true, target: { from: t.from, to: t.to } } : { ...out, target: { from: t.from, to: t.to } }
  }
  const self = named.find(d => d.from === start)
  if (self) return go(self)
  // Best first: takes this many arguments, has its body here, and otherwise as they are written.
  const best = (list: Def[]) => [...list].sort((a, b) => fits(b) - fits(a) || Number(!!b.fn?.body) - Number(!!a.fn?.body) || a.from - b.from)[0]

  const before = src.slice(Math.max(0, start - 300), start), dot = /(\.|->|::|\?\.)\s*$/.exec(before)
  if (dot) {
    const members = named.filter(d => d.owner), front = before.slice(0, dot.index).trimEnd()
    if (!members.length) return out
    // a.b, a[i].b and f(x).b: the name in front, with the brackets after it left out.
    let i = front.length, indexed = false
    while (i > 0 && ')]>'.includes(front[i - 1]!)) {
      const c = front[i - 1]!, o = c === ')' ? '(' : c === ']' ? '[' : '<'
      let depth = 0
      do { i--; if (front[i] === c) depth++; else if (front[i] === o) depth-- } while (i > 0 && depth)
      indexed ||= c !== '>'
    }
    const base = /[A-Za-z_]\w*$/.exec(front.slice(0, i))?.[0]
    if (!base) return go(best(members))
    const inside = (name: string) => members.filter(d => d.owner === name)
    if (base === 'this' || base === 'self' || base === 'cls') {
      const near = defs.filter(d => members.some(m => m.owner === d.name)).map(d => d.name)
      const here = members.filter(m => { const o = defs.find(d => d.name === m.owner && near.includes(d.name)); return !!o && defs.some(d => d.owner === m.owner && d.scope[1] > 0 && d.scope[0] <= start && start <= d.scope[1]) })
      return go(best(here.length ? here : members))
    }
    if (inside(base).length) return go(best(inside(base)))
    if (dot[1] === '::') return out
    const from = start - before.length + i - base.length, of = definitionAt(code, lang, from + 1), d = of?.target && defs.find(x => x.from === of.target!.from)
    if (!d) return /^[\s\S]*[.>]\s*$/.test(front.slice(0, i - base.length)) ? go(best(members)) : out
    const type = d.type ?? ''
    if (!type || (/^auto\b/.test(type) && !type.slice(4).trim())) return go(best(members))
    const owners = [...new Set(members.map(m => m.owner!))], has = owners.filter(o => new RegExp(`\\b${o}\\b`).test(type))
    if (has.length) {
      // vector<Node> v: v.size() is the vector's, v[0].size and v->size are Node's.
      const head = type.replace(/^(?:(?:const|static|mutable|constexpr|readonly|final|private|public)\s+)*/, '')
      if (dot[1] !== '->' && !indexed && !/^auto\b/.test(type) && !has.some(o => new RegExp(`^(?:struct\\s+)?${o}\\b`).test(head))) return out
      return go(best(members.filter(m => has.includes(m.owner!))))
    }
    return /^auto\b/.test(type) ? go(best(members)) : out
  }

  const seen = named.filter(d => d.scope[0] <= start && start <= d.scope[1] && (!d.late || d.from < start) && !(lang === 'python' && d.owner))
  if (!seen.length) return out
  // The nearest scope wins, and in it the latest variable, or the function that takes these arguments.
  const size = Math.min(...seen.map(d => d.scope[1] - d.scope[0])), near = seen.filter(d => d.scope[1] - d.scope[0] === size)
  if (near.some(d => d.fn)) return go(best(near))
  return go(lang === 'python' ? near[0] : last(near.filter(d => d.from < start)) ?? near[0])
}

// ---- every place that means the same thing ----

const PY_FN = /^(?:async\s+)?def\s+/
/** Names in Python are assigned again and again; the first time stands for all of them. */
function same(code: string, lang: Lang, at: number): number {
  if (lang !== 'python') return at
  const { defs, src } = read(code, lang), d = defs.find(x => x.from === at)
  if (!d) return at
  if (d.owner) return Math.min(...defs.filter(x => x.name === d.name && x.owner === d.owner).map(x => x.from))
  let scope = d.scope
  // global n and nonlocal n say it belongs further out.
  if (scope[1] - scope[0] < code.length && new RegExp(`\\b(?:global|nonlocal)\\b[^\\n]*\\b${d.name}\\b`).test(src.slice(...scope))) {
    const out = defs.filter(x => x.name === d.name && !x.owner && x.scope[0] <= scope[0] && x.scope[1] >= scope[1] && x.scope[1] - x.scope[0] > scope[1] - scope[0]).sort((a, b) => (a.scope[1] - a.scope[0]) - (b.scope[1] - b.scope[0]))[0]
    if (out) scope = out.scope
  }
  return Math.min(...defs.filter(x => x.name === d.name && !x.owner && x.scope[0] === scope[0] && x.scope[1] === scope[1]).map(x => x.from))
}
/** The function called around a place, when the name there is `name=` in Python or `name:` in C#. */
function keywordOf(src: string, lang: Lang, from: number, to: number): number | null {
  if (!(lang === 'python' ? /^\s*=(?!=)/ : lang === 'csharp' ? /^\s*:(?!:)/ : /(?!)/).test(src.slice(to, to + 40)) || !/[(,]\s*$/.test(src.slice(Math.max(0, from - 200), from))) return null
  let depth = 0, i = from - 1
  for (; i >= 0; i--) { if (')]}'.includes(src[i]!)) depth++; else if ('([{'.includes(src[i]!) && --depth < 0) break }
  if (i < 0 || src[i] !== '(') return null
  const m = /([A-Za-z_]\w*)\s*$/.exec(src.slice(Math.max(0, i - 200), i))
  return m && !(lang === 'python' && PY_FN.test(src.slice(src.lastIndexOf('\n', i) + 1, i).trim())) ? i - m[0].length : null
}
/** Where the thing at one occurrence of a name is defined, or -1. */
function meaning(code: string, lang: Lang, at: number, word: string): number {
  const { defs, src } = read(code, lang), called = keywordOf(src, lang, at, at + word.length)
  if (called !== null) {
    // f(k=3) means f's own k, whatever else k is here.
    const f = definitionAt(code, lang, called)?.target
    const p = f && defs.find(d => d.name === word && !d.fn && (lang === 'python' ? d.scope[0] + (PY_FN.exec(src.slice(d.scope[0], d.scope[0] + 60))?.[0].length ?? -1) === f.from : d.scope[0] >= f.to && !/[;{}]/.test(src.slice(f.to, d.scope[0]))))
    return p ? p.from : -1
  }
  const t = definitionAt(code, lang, at)?.target
  return t ? same(code, lang, t.from) : -1
}
/** Where the thing named at a place is defined, or -1; and the code without its comments and text. */
export const meaningAt = (code: string, lang: Lang, at: number) => { const w = /^[A-Za-z_]\w*/.exec(code.slice(at, at + 200)); return w ? meaning(code, lang, at, w[0]) : -1 }
export const plainOf = (code: string, lang: Lang) => read(code, lang).src
export type Places = { word: string; from: number; to: number; /** every place, in order; none when it isn't defined in this file */ places: { from: number; to: number }[] }
/** Every place that means the same as the name at `pos`. Another variable with that name isn't one of them. */
export function placesOf(code: string, lang: Lang, pos: number): Places | null {
  const d = definitionAt(code, lang, pos)
  if (!d) return null
  const out: Places = { word: d.word, from: d.from, to: d.to, places: [] }, { src } = read(code, lang), what = meaning(code, lang, d.from, d.word)
  if (what < 0) return out
  for (const m of src.matchAll(new RegExp(`(?<!\\w)${d.word}(?!\\w)`, 'g'))) if (meaning(code, lang, m.index, d.word) === what) out.places.push({ from: m.index, to: m.index + d.word.length })
  return out
}
/** The comments that steer step-through name variables too. They go along when the name means only this one thing. */
export function notesOf(code: string, lang: Lang, p: Places): { from: number; to: number }[] {
  const { src } = read(code, lang), word = new RegExp(`(?<!\\w)${p.word}(?!\\w)`, 'g')
  if ([...src.matchAll(word)].length !== p.places.length) return []
  return [...code.matchAll(/(?:\/\/|#)[ \t]*heapstr:[^\n]*/g)].flatMap(c => [...c[0].matchAll(word)].filter(m => m.index > c[0].indexOf(':')).map(m => ({ from: c.index + m.index, to: c.index + m.index + p.word.length })))
}
export const putName = (code: string, places: { from: number; to: number }[], name: string) => { let out = '', at = 0; for (const p of places) { out += code.slice(at, p.from) + name; at = p.to } return out + code.slice(at) }
/** Words no variable can be called, in each language. */
const WORDS: Record<Lang, RegExp> = {
  cpp: /^(?:alignas|alignof|and|asm|auto|bool|break|case|catch|char|class|co_await|co_return|co_yield|concept|const|consteval|constexpr|constinit|const_cast|continue|decltype|default|delete|do|double|dynamic_cast|else|enum|explicit|export|extern|false|float|for|friend|goto|if|inline|int|long|mutable|namespace|new|noexcept|not|nullptr|operator|or|private|protected|public|register|reinterpret_cast|requires|return|short|signed|sizeof|static|static_assert|static_cast|struct|switch|template|this|thread_local|throw|true|try|typedef|typeid|typename|union|unsigned|using|virtual|void|volatile|while|xor)$/,
  java: /^(?:abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|goto|if|implements|import|instanceof|int|interface|long|native|new|null|package|private|protected|public|return|short|static|strictfp|super|switch|synchronized|this|throw|throws|transient|try|void|volatile|while|true|false|_)$/,
  csharp: /^(?:abstract|as|base|bool|break|byte|case|catch|char|checked|class|const|continue|decimal|default|delegate|do|double|else|enum|event|explicit|extern|false|finally|fixed|float|for|foreach|goto|if|implicit|in|int|interface|internal|is|lock|long|namespace|new|null|object|operator|out|override|params|private|protected|public|readonly|ref|return|sbyte|sealed|short|sizeof|stackalloc|static|string|struct|switch|this|throw|true|try|typeof|uint|ulong|unchecked|unsafe|ushort|using|virtual|void|volatile|while)$/,
  python: /^(?:False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/,
}
/** Why something can't be a name, or null. */
export const badName = (name: string, lang: Lang): string | null => (!name ? 'Type a name.' : !/^[A-Za-z_]\w*$/.test(name) ? 'Letters, digits and _ only, and no digit first.' : WORDS[lang].test(name) ? `${name} is a word of the language.` : null)
/** Whether a name already stands for something at a place, or will further down the same block. */
export const taken = (code: string, lang: Lang, pos: number, name: string): boolean => read(code, lang).defs.some(d => d.name === name && !d.owner && d.scope[0] <= pos && pos <= d.scope[1])
/** Why a new name would change what the code means, or null when every place still finds its own. */
export function clash(code: string, lang: Lang, p: Places, name: string): string | null {
  const after = putName(code, p.places, name), grow = name.length - p.word.length, k = p.places.findIndex(x => x.from === p.from)
  const now = placesOf(after, lang, p.places[Math.max(0, k)]!.from + Math.max(0, k) * grow)?.places.map(x => x.from).join(), want = p.places.map((x, i) => x.from + i * grow).join()
  return now === want ? null : `There is already a ${name} here, and they would get mixed up.`
}
/** Your own names that can be used at a place, the nearest first. The word being typed, up to `to`, is not one of them. */
export function namesAt(code: string, lang: Lang, pos: number, to = pos): { name: string; kind: 'function' | 'variable' | 'class'; type: string }[] {
  if (code.length > 400_000) return []
  const { defs } = read(code, lang), out = new Map<string, { name: string; kind: 'function' | 'variable' | 'class'; type: string }>()
  for (const d of defs.filter(d => !(d.from <= to && d.to >= pos) && d.scope[0] <= pos && pos <= d.scope[1] && (!d.late || d.from < pos)).sort((a, b) => (a.scope[1] - a.scope[0]) - (b.scope[1] - b.scope[0]) || b.from - a.from)) {
    const type = d.type && !/^auto\b/.test(d.type) ? d.type.replace(/\s+/g, ' ').slice(0, 60) : '', lambda = /^auto\s*=\s*\[/.test(d.type ?? '')
    if (!out.has(d.name)) out.set(d.name, { name: d.name, kind: (d.fn && !d.type) || lambda ? 'function' : d.type || d.fn ? 'variable' : 'class', type })
  }
  return [...out.values()]
}
