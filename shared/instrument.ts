import { parser } from '@lezer/cpp'
import { readHints } from './hints.ts'
import type { Hints } from './hints.ts'
import { expandMacros } from './macros.ts'

// Adds recording calls to a C++ program. They only ever go between its own words on the same line, so line
// numbers stay the same. recorder.h has the other half: what the calls do while the program runs.

type SyntaxNode = ReturnType<typeof parser.parse>['topNode']
export type Instrumented = { code: string; pointers: [list: string, index: string, axis: number][]; reads: number[]; /** lines a comment runs in one step */ quiet: Hints['quiet']; hasMain: boolean }

/** The container an iterator, or a place found with one, comes from: `s` in `s.lower_bound(x)` or `lower_bound(a.begin(), a.end(), x)`. */
const CONTAINER = /(?<![\w.>:])([A-Za-z_]\w*)\s*\.\s*(?:c?begin|c?end|find|lower_bound|upper_bound|equal_range)\s*\(/
const NO_TYPE = /^(template|operator|if|while|for|switch|return|\w+_cast)$/
const NO_NAME = /^(struct|class|union|enum|namespace|do|else|try|return|const|constexpr|override|final|noexcept|mutable|int|long|short|char|bool|auto|float|double|void|unsigned|signed|default|case|new)$/

/**
 * A copy for the parser, the same length, without the two things it tends to misread: `pair<int, int>` can look
 * like two comparisons, and `x{1, 2}` like a function. They become a plain name and `x=0`.
 */
export function simplify(source: string): string {
  // Text in quotes must not be taken for code.
  const src = source.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'/g, t => (/^'/.test(t) && /[\da-fA-F]'/.test(t.slice(-2)) && t.length > 3 ? t : t[0] + ' '.repeat(t.length - 2) + t[0]))
  let s = src
  for (let was = ''; was !== s;) {
    was = s
    s = s.replace(/\b([A-Za-z_]\w*)(<(?:[\w\s,:*()[\].]|&(?!&))*>)/g, (all, name: string, args: string) => (NO_TYPE.test(name) || args.includes('\n') ? all : name + 'X'.repeat(args.length)))
  }
  s = s.replace(/([\w>&*,\]]\s*)\b([A-Za-z_]\w*)(\s*)\{/g, (all, before: string, name: string, gap: string, at: number, whole: string) => {
    const prior = /(\w+)\s*$/.exec(whole.slice(Math.max(0, at - 40), at + before.length))?.[1] ?? ''
    if (NO_NAME.test(name) || /^(struct|class|union|enum|namespace)$/.test(prior)) return all
    return `${before}${name}${gap}\u0001`
  }).replace(/\u0001/g, (_, at: number) => {
    let depth = 1
    for (let i = at + 1; i < src.length; i++) {
      if (src[i] === '{') depth++
      else if (src[i] === '}' && !--depth) return '\u0002'
      else if (src[i] === ';' && depth === 1) return '{' // a body after all
    }
    return '{'
  })
  // Empties the marked initialisers, keeping their length and lines.
  let out = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\u0002') { out += s[i]; continue }
    let depth = 0, j = i
    for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && !--depth) break }
    out += '=0' + src.slice(i + 2, j + 1).replace(/[^\n]/g, ' ')
    i = j
  }
  return out
}

const H = '::heapstr_::'
type Loop = 'range' | 'other' | null
type Place = {
  fn: 'main' | 'function'; /** number of the function or lambda */ id: number
  /** what `break` would leave */ loop: Loop; /** somewhere inside a range-based loop */ ranged: boolean
  /** the line a step was last recorded for */ line: number
}

/**
 * `skip` names lines where nothing may be added, for when the compiler objects to what was.
 * With `fold`, a loop is recorded for that many rounds and the rest of it runs unrecorded.
 */
export function instrument(source: string, skip: Set<number> = new Set(), fold = 0): Instrumented {
  const src = expandMacros(source)
  const hints = readHints(source), unseen = new Set(hints.skip)
  /** Each loop's lines, and the line of its check. */
  const loops: [number, number, number][] = []
  const loop = (n: SyntaxNode, check: number) => loops.push([lineOf(n.from), lineOf(n.to), check])
  const starts = [0]
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1)
  const lineOf = (pos: number) => { let a = 0, b = starts.length; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m]! <= pos) a = m; else b = m } return a + 1 }
  const text = (n: SyntaxNode) => src.slice(n.from, n.to)
  const kids = (n: SyntaxNode) => { const out: SyntaxNode[] = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out }
  const kid = (n: SyntaxNode, ...names: string[]) => kids(n).find(c => names.includes(c.name))
  const STATEMENT = /(Statement|ForRangeLoop|Declaration|Definition)$/
  const isStatement = (n: SyntaxNode) => STATEMENT.test(n.name) || n.name === 'StructSpecifier' || n.name === 'ClassSpecifier'

  // In the order they are made, edits at one place read from left to right.
  const edits: { at: number; to: number; text: string }[] = []
  const put = (at: number, s: string) => { if (s) edits.push({ at, to: at, text: s }) }
  let count = 0
  const fresh = () => `heapstr_${++count}_`

  /** Names a declaration brings in, without functions. */
  const named = (d: SyntaxNode): string[] => kids(d).flatMap((c): string[] => {
    const inner = (n: SyntaxNode): string[] => {
      switch (n.name) {
        case 'Identifier': case 'FieldIdentifier': return [text(n)]
        case 'InitDeclarator': return kids(n).at(-1)?.name === 'LambdaExpression' ? [] : n.firstChild ? inner(n.firstChild) : []
        case 'ArrayDeclarator': return n.firstChild ? inner(n.firstChild) : []
        case 'ReferenceDeclarator': case 'StructuredBindingDeclarator': return kids(n).flatMap(inner)
        case 'FunctionDeclarator': {
          // `vector<int> a(n)` looks like a function until you notice that n isn't a type.
          const params = kid(n, 'ParameterList')
          const args = params ? kids(params).filter(p => p.name.endsWith('Declaration')) : []
          const values = args.length > 0 && args.every(p => kids(p).length === 1 && p.firstChild!.name === 'TypeIdentifier')
          return values && n.firstChild ? inner(n.firstChild) : []
        }
        default: return []
      }
    }
    return inner(c)
  })
  const isConst = (d: SyntaxNode) => /^(static\s+|inline\s+)*(const|constexpr|constinit)\b/.test(text(d)) || /^(extern|typedef|friend|using)\b/.test(text(d))
  const vars = (names: string[]) => names.filter(n => n !== '_').map(n => ` ${H}Var ${fresh()}("${n}", ${n});`).join('')
  /** Iterators and the containers they walk, so they can be drawn as pointers into them. */
  const walks = new Map<string, string>(), found: Instrumented['pointers'] = []
  /** Like vars, but an iterator is kept with its container, to say where in it it points. */
  const declared = (d: SyntaxNode): string => {
    const names = named(d).filter(n => n !== '_')
    const t = text(d), eq = /(?<![=!<>])=(?!=)/.exec(t)
    if (names.length !== 1 || !eq) return vars(names)
    const type = t.slice(0, eq.index), init = t.slice(eq.index + 1), name = names[0]!
    const of = CONTAINER.exec(init)?.[1] ?? walks.get(/\b(?:next|prev)\s*\(\s*([A-Za-z_]\w*)/.exec(init)?.[1] ?? '')
    if (!of || of === name || /&/.test(type)) return vars(names)
    found.push([of, name, 0])
    if (!/\b(auto|\w*iterator)\b/.test(type)) return vars(names)
    walks.set(name, of)
    return ` ${H}Iter ${fresh()}("${name}", ${name}, ${of});`
  }
  const hook = (line: number) => (skip.has(line) ? '' : `${H}at(${line}); `)

  /** Puts the check of a condition on record too: `while (x)` becomes `while ((at(3), (x)))`. */
  const condition = (n: SyntaxNode | undefined, line: number): boolean => {
    if (!n || skip.has(line) || kid(n, 'Declaration') || n.to - n.from < 3) return false
    put(n.from + 1, `(${H}at(${line}), (`)
    expressions(n)
    put(n.to - 1, '))')
    return true
  }

  const block = (n: SyntaxNode, p: Place) => {
    let line = p.line
    for (const c of kids(n)) if (isStatement(c)) { statement(c, { ...p, line }, true); line = lineOf(c.from) }
  }

  /** One statement. `loose` means it sits in a block, so more can be put before and after it. */
  const statement = (n: SyntaxNode, p: Place, loose: boolean) => {
    const line = lineOf(n.from), off = skip.has(line)
    const step = line !== p.line ? hook(line) : ''
    const inside: Place = { ...p, line }
    const wrap = (before: string, visit: () => void, after = '') => {
      const braces = !loose && (before || after)
      put(n.from, (braces ? '{ ' : '') + before)
      visit()
      put(n.to, after + (braces ? ' }' : ''))
    }
    /** The body of a loop, with what has to happen on every round. */
    const body = (b: SyntaxNode | undefined, start: string, loop: Loop, ranged = p.ranged) => {
      if (!b) return
      const q: Place = { ...inside, loop, ranged }
      if (b.name === 'CompoundStatement') { put(b.from + 1, start); block(b, q); return }
      if (start) put(b.from, `{${start} `)
      statement(b, q, false)
      if (start) put(b.to, ' }')
    }
    switch (n.name) {
      case 'CompoundStatement': return block(n, p)
      case 'Declaration': {
        const s = kid(n, 'StructSpecifier', 'ClassSpecifier')
        if (s) struct(s)
        return wrap(loose ? step : '', () => expressions(n, p), loose && !off && !/^(extern|typedef|using)\b/.test(text(n)) ? declared(n) : '')
      }
      case 'StructSpecifier': case 'ClassSpecifier': return struct(n)
      case 'ForStatement': {
        const all = kids(n), open = all.findIndex(c => c.name === '('), close = all.findIndex((c, i) => i > open && c.name === ')')
        const head = all.slice(open + 1, close), b = all.slice(close + 1).find(isStatement)
        const init = head[0]?.name === 'Declaration' ? head[0] : undefined
        if (off) { for (const c of head) expressions(c, p); return body(b, '', 'other') }
        loop(n, line)
        return wrap('', () => {
          put(n.from, `{ ${step}`)
          if (init) {
            // Moved out in front of the loop, so its variables can be seen on every round.
            put(n.from, text(init).replace(/\s+/g, ' ') + declared(init) + ' ')
            edits.push({ at: init.from, to: init.to, text: ';' + text(init).replace(/[^\n]/g, '') })
          }
          // The parser leaves out the semicolons, so look for them between the parts. A declaration has its own.
          const marks: number[] = []
          for (let i = all[open]!.to; i < all[close]!.from; i++) {
            const inside = head.find(c => c.from <= i && i < c.to)
            if (inside) i = inside.to - 1; else if (src[i] === ';') marks.push(i + 1)
          }
          const last = init ? marks[0] : marks[1]
          if (last) put(last, ` ${H}at(${line})${head.some(c => c.from >= last) ? ', ' : ''}`)
          for (const c of head) if (c !== init) expressions(c, p)
          body(b, '', 'other')
          put(n.to, ' }')
        })
      }
      case 'ForRangeLoop': {
        const all = kids(n), b = all.filter(isStatement).at(-1)
        // Only what comes before the colon: after it is what the loop goes through.
        const first = all.find(c => /^(Identifier|ReferenceDeclarator|StructuredBindingDeclarator)$/.test(c.name))
        const inner = (x: SyntaxNode): string[] => (x.name === 'Identifier' ? [text(x)] : kids(x).flatMap(inner))
        const names = first ? inner(first) : []
        if (!off) loop(n, line)
        return wrap(step, () => {
          for (const c of all) if (c !== b) expressions(c, p)
          body(b, off ? '' : `${vars(names)} ${H}Round ${fresh()}(${line});`, off ? 'other' : 'range', p.ranged || !off)
        })
      }
      case 'WhileStatement': {
        const c = kid(n, 'ConditionClause', 'ParenthesizedExpression')
        const simple = !!c && !off && !kid(c, 'Declaration')
        if (simple) loop(n, line)
        return wrap(simple ? '' : step, () => { if (!condition(c, line) && c) expressions(c, p); body(kids(n).filter(isStatement).at(-1), '', 'other') })
      }
      case 'DoStatement': return wrap(step, () => {
        body(kids(n).find(isStatement), '', 'other')
        const c = kid(n, 'ConditionClause', 'ParenthesizedExpression')
        if (c && condition(c, lineOf(c.from))) loop(n, lineOf(c.from))
        else if (c) expressions(c, p)
      })
      case 'IfStatement': return wrap(step, () => branches(n, inside))
      case 'SwitchStatement': return wrap(step, () => {
        const c = kid(n, 'ConditionClause', 'ParenthesizedExpression'), b = kid(n, 'CompoundStatement')
        if (c) expressions(c, p)
        if (b) block(b, { ...inside, loop: 'other' })
      })
      case 'CaseStatement': case 'LabeledStatement': {
        let at = p.line
        for (const c of kids(n)) if (isStatement(c)) { statement(c, { ...p, line: at }, true); at = lineOf(c.from) }
        return
      }
      case 'TryStatement': put(n.from, loose ? step : ''); for (const c of kids(n)) { if (c.name === 'CompoundStatement') block(c, inside); const b = kid(c, 'CompoundStatement'); if (c.name === 'CatchClause' && b) block(b, inside) } return
      case 'BreakStatement': return wrap(step + (p.loop === 'range' ? `${H}leave(); ` : ''), () => {})
      case 'ReturnStatement': return wrap(step + (p.ranged ? `${H}quiet(); ` : ''), () => {
        const value = kids(n).find(c => c.name !== 'return' && c.name !== ';')
        if (p.fn === 'main' && value && !off) { put(value.from, `${H}last((`); expressions(n, p); put(value.to, '))') } else expressions(n, p)
      })
      default: return wrap(step, () => expressions(n, p))
    }
  }

  const branches = (n: SyntaxNode, p: Place) => {
    const c = kid(n, 'ConditionClause')
    if (c) expressions(c, p)
    let other = false
    for (const x of kids(n)) {
      if (x.name === 'else') { other = true; continue }
      if (!isStatement(x)) continue
      // `else if` is one thing, so its step goes into the condition instead of in front.
      if (other && x.name === 'IfStatement') {
        const line = lineOf(x.from), cond = kid(x, 'ConditionClause')
        if (line !== p.line && cond && !kid(cond, 'Declaration') && !skip.has(line)) {
          put(cond.from + 1, `(${H}at(${line}), (`)
          put(cond.to - 1, '))')
        }
        branches(x, { ...p, line })
      } else statement(x, p, false)
    }
  }

  /** Looks for functions written inside expressions. Short ones, and ones handed to sort, stay a single step. */
  const expressions = (n: SyntaxNode, p?: Place) => {
    for (const c of kids(n)) {
      if (c.name !== 'LambdaExpression') { if (!isStatement(c)) expressions(c, p); continue }
      const b = kid(c, 'CompoundStatement')
      let up: SyntaxNode | null = c.parent
      while (up && !STATEMENT.test(up.name) && up.name !== 'InitDeclarator' && up.name !== 'AssignmentExpression') up = up.parent
      const name = up && !STATEMENT.test(up.name) && up.firstChild ? text(up.firstChild).replace(/^[*&\s]+/, '') : ''
      if (b && /^\w+$/.test(name)) functionBody(b, name, kid(c, 'AbstractFunctionDeclarator', 'ParameterList'), p?.id ?? -1, null)
    }
  }

  const functionBody = (b: SyntaxNode, name: string, declarator: SyntaxNode | undefined, parent: number, fields: 'this' | null) => {
    const line = lineOf(b.from), own = text(b)
    const short = name !== 'main' && line === lineOf(b.to) && !new RegExp(`\\b(${name}|self)\\b`).test(own)
    if (skip.has(line)) return
    // A one-line function is one step anyway; skipped, it also keeps quiet what it calls.
    if (short) { if (unseen.has(name)) put(b.from + 1, ` ${H}Hush heapstr_hush_; `); return }
    const id = ++count, main = name === 'main'
    const list = declarator?.name === 'ParameterList' ? declarator : declarator && kid(declarator, 'ParameterList')
    const args = list ? kids(list).filter(d => d.name.endsWith('Declaration')).flatMap(d => (/^auto\b[^,]*\bself$/.test(text(d)) ? [] : named(d).slice(0, 1))) : []
    put(b.from + 1, ` ${H}Frame heapstr_frame_(${id}, ${parent}, "${name}", ${main});${fields ? ' this->heapstr_each_(heapstr_frame_.fields);' : ''}${args.map(a => ` ${H}Arg ${fresh()}("${a}", ${a});`).join('')}${unseen.has(name) && !main ? ` ${H}Hush heapstr_hush_;` : ''} `)
    block(b, { fn: main ? 'main' : 'function', id, loop: null, ranged: false, line: -1 })
    put(b.to - 1, main ? ` ${H}last(0); ` : hook(lineOf(b.to - 1)))
  }

  const functionDefinition = (n: SyntaxNode, of: { name: string; each: boolean } | null) => {
    const b = kid(n, 'CompoundStatement')
    let d = kid(n, 'FunctionDeclarator')
    if (!d) for (const c of kids(n)) d ??= kid(c, 'FunctionDeclarator')
    const called = d?.firstChild
    if (!b || !d || !called || !/^(Identifier|FieldIdentifier|ScopedIdentifier)$/.test(called.name)) return
    const name = text(called).split('::').at(-1)!, before = src.slice(n.from, d.from)
    // A constructor sets things up before there is anything to see.
    if (name === of?.name || /\b(constexpr|consteval)\b/.test(before)) return
    functionBody(b, name, d, -1, of?.each && !/\bstatic\b/.test(before) ? 'this' : null)
  }

  const struct = (n: SyntaxNode) => {
    const list = kid(n, 'FieldDeclarationList'), name = kid(n, 'TypeIdentifier')
    if (!list) return
    const line = lineOf(list.from), fields: string[] = []
    const each = !skip.has(line)
    const member = (c: SyntaxNode) => {
      if (c.name === 'FieldDeclaration') {
        const s = kid(c, 'StructSpecifier', 'ClassSpecifier')
        if (s) struct(s)
        if (!/\b(static|friend|using|typedef|operator)\b/.test(text(c).split(/[=({]/)[0]!) && !kid(c, 'FunctionDeclarator')) fields.push(...named(c))
      } else if (c.name === 'StructSpecifier' || c.name === 'ClassSpecifier') struct(c)
      else if (c.name === 'FunctionDefinition') functionDefinition(c, { name: name ? text(name) : '', each })
      else if (c.name === 'TemplateDeclaration') for (const x of kids(c)) member(x)
    }
    for (const c of kids(list)) member(c)
    if (each) put(list.to - 1, ` public: void heapstr_each_(${H}Fields& heapstr_f_) const { (void)heapstr_f_;${fields.map(f => ` heapstr_f_("${f}", ${f});`).join('')} } `)
  }

  const top = (n: SyntaxNode, generic = false) => {
    for (const c of kids(n)) {
      if (c.name === 'FunctionDefinition') functionDefinition(c, null)
      else if (c.name === 'StructSpecifier' || c.name === 'ClassSpecifier') struct(c)
      else if (c.name === 'TemplateDeclaration') top(c, true)
      else if (/^(NamespaceDefinition|LinkageSpecification|CompoundStatement|DeclarationList)$/.test(c.name)) top(c)
      else if (c.name === 'Declaration') {
        const s = kid(c, 'StructSpecifier', 'ClassSpecifier')
        if (s) struct(s)
        expressions(c)
        if (!generic && !isConst(c) && !skip.has(lineOf(c.from))) put(c.to, named(c).map(v => ` static ${H}Global ${fresh()}("${v}", ${v});`).join(''))
      }
    }
  }

  const tree = parser.parse(simplify(src))
  top(tree.topNode)

  const pointers: Instrumented['pointers'] = [...found.filter((p, i) => found.findIndex(q => q[0] === p[0] && q[1] === p[1]) === i)]
  tree.iterate({ enter(r) {
    if (r.name !== 'SubscriptExpression') return
    const n = r.node, inner = n.lastChild?.name === ']' ? n.lastChild.prevSibling : n.lastChild
    // a[l++] moves l, and l is still a pointer into a.
    const index = inner?.name === 'UpdateExpression' ? kids(inner).find(c => c.name === 'Identifier') : inner
    let base = n.firstChild, axis = 0
    if (base?.name === 'SubscriptExpression') { axis = 1; base = base.firstChild }
    if (!base || index?.name !== 'Identifier' || !/^[\w.]+$/.test(text(base).replace(/^this->/, ''))) return
    const p: [string, string, number] = [text(base).replace(/^this->/, ''), text(index), axis]
    if (!pointers.some(q => q[0] === p[0] && q[1] === p[1] && q[2] === p[2])) pointers.push(p)
  } })

  const reads = src.split('\n').flatMap((l, i) => (/\bcin\b|\bscanf\b|\bgetline\b|\bgetchar\b|\bread\w*\s*\(/.test(l) ? [i + 1] : []))
  let code = '', from = 0
  for (const e of edits.map((e, i) => ({ ...e, i })).sort((a, b) => a.at - b.at || a.i - b.i)) {
    if (e.at < from) continue // inside something that was moved
    code += src.slice(from, e.at) + e.text
    from = e.to
  }
  code += src.slice(from)
  // Outer loops first, which is the order the recorder counts them in.
  if (fold && loops.length) code += `\nstatic int heapstr_loops_ = ${H}set_loops({${loops.sort((a, b) => a[0] - b[0] || b[1] - a[1]).map(l => `{${l.join(', ')}}`).join(', ')}}, ${fold});\n`
  if (hints.quiet.length) code += `\nstatic int heapstr_quiet_ = ${H}set_quiet({${hints.quiet.map(q => `{${q.join(', ')}}`).join(', ')}});\n`
  return { code, pointers, reads, quiet: hints.quiet, hasMain: /\bmain\s*\(/.test(src) }
}
