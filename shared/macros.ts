// A small C++ preprocessor for the macros a program defines itself. Contest code hides loops and even
// types behind them, and neither can be recorded until they are written out. Every line keeps its number.

type Macro = { params: string[] | null; rest: boolean; body: string }
const TOKEN = /R"([^\s()\\]{0,16})\([\s\S]*?\)\1"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'|[A-Za-z_]\w*|\.?\d(?:'?[\w.]|(?<=[eEpP])[+-])*|\n|[^\S\n]+|##|./g
const tokens = (s: string) => [...s.matchAll(TOKEN)].map(m => m[0])
const NAME = /^[A-Za-z_]\w*$/
const isSpace = (t: string) => /^\s/.test(t)
const lines = (s: string) => s.split('\n').length - 1
const tidy = (t: string) => (t.startsWith('//') ? '' : t.startsWith('/*') ? ' ' + '\n'.repeat(lines(t)) : t)

function define(text: string): [string, Macro] | null {
  const m = /^([A-Za-z_]\w*)(\(([^)]*)\))?([\s\S]*)$/.exec(text)
  if (!m) return null
  const params = m[2] === undefined ? null : m[3]!.split(',').map(p => p.trim()).filter(Boolean)
  const rest = params?.at(-1)?.endsWith('...') ?? false
  if (rest) { const last = params!.pop()!.slice(0, -3); params!.push(last || '__VA_ARGS__') }
  return [m[1]!, { params, rest, body: tokens(m[4]!).map(tidy).join('').trim() }]
}

/** Reads the arguments that start at `i`, just after the name. Null when there's no call. */
function argsAt(t: string[], i: number): { args: string[]; next: number } | null {
  while (i < t.length && (isSpace(t[i]!) || t[i]!.startsWith('/'))) { if (t[i] === '/') return null; i++ }
  if (t[i] !== '(') return null
  const args = ['']
  for (let depth = 0; i < t.length; i++) {
    const x = t[i]!
    if ('([{'.includes(x)) { if (depth++) args[args.length - 1] += x }
    else if (')]}'.includes(x)) { if (!--depth) return { args: args.map(a => a.trim()), next: i + 1 }; args[args.length - 1] += x }
    else if (x === ',' && depth === 1) args.push('')
    else args[args.length - 1] += tidy(x)
  }
  return null
}

function expand(text: string, macros: Map<string, Macro>, busy: string[]): string {
  const t = tokens(text)
  let out = ''
  for (let i = 0; i < t.length; i++) {
    const x = t[i]!, m = NAME.test(x) && !busy.includes(x) ? macros.get(x) : undefined
    if (!m) { out += tidy(x); continue }
    if (!m.params) { out += expand(m.body, macros, [...busy, x]); continue }
    const call = argsAt(t, i + 1)
    if (!call) { out += x; continue }
    const spent = lines(t.slice(i, call.next).join(''))
    const args = m.rest ? [...call.args.slice(0, m.params.length - 1), call.args.slice(m.params.length - 1).join(', ')] : call.args
    const given = new Map(m.params.map((p, k) => [p, args[k] ?? '']))
    const b = tokens(m.body)
    let body = ''
    for (let k = 0; k < b.length; k++) {
      const y = b[k]!
      const beside = (d: number) => { let j = k + d; while (b[j] && isSpace(b[j]!)) j += d; return b[j] }
      if (y === '##') {
        body = body.trimEnd()
        while (b[k + 1] && isSpace(b[k + 1]!)) k++
      } else if (y === '#' && given.has(beside(1) ?? '')) {
        while (b[k + 1] && isSpace(b[k + 1]!)) k++
        body += JSON.stringify(given.get(b[++k]!)!.replace(/\s+/g, ' '))
      } else if (given.has(y)) body += beside(1) === '##' || beside(-1) === '##' ? given.get(y)! : expand(given.get(y)!, macros, busy)
      else body += y
    }
    // The call becomes one line, and the lines it took up follow it.
    out += expand(body, macros, [...busy, x]).replace(/\n/g, ' ') + '\n'.repeat(spent)
    i = call.next - 1
  }
  return out
}

/** Writes out a program's own macros, and drops what `#ifdef` leaves out. Other directives stay. */
export function expandMacros(source: string): string {
  const rows = source.replace(/\r\n?/g, '\n').split('\n')
  const macros = new Map<string, Macro>()
  /** One entry per open #if: whether this part counts, and whether an earlier part already did. `open` conditions are left to the compiler. */
  const ifs: { on: boolean; done: boolean; open: boolean }[] = []
  let out = '', text = ''
  const flush = () => { out += expand(text, macros, []); text = '' }
  for (let i = 0; i < rows.length; i++) {
    const end = i < rows.length - 1 ? '\n' : ''
    const on = ifs.every(f => f.on)
    if (!/^\s*#/.test(rows[i]!)) { text += (on ? rows[i]! : '') + end; continue }
    flush()
    let d = rows[i]!, used = 1
    while (d.endsWith('\\') && i + 1 < rows.length) { d = d.slice(0, -1) + ' ' + rows[++i]!; used++ }
    const blank = '\n'.repeat(i < rows.length - 1 ? used : used - 1), keep = d + blank
    const [, word = '', rest = ''] = /^\s*#\s*(\w*)\s*([\s\S]*)$/.exec(d)!
    const name = rest.trim().split(/\W/)[0]!
    if (word === 'ifdef' || word === 'ifndef') { const yes = macros.has(name) === (word === 'ifdef'); ifs.push({ on: yes, done: yes, open: false }); out += blank }
    else if (word === 'if') {
      const zero = /^(0|1)\s*(\/|$)/.exec(rest.trim()), def = /^(!?)\s*defined\s*\(?\s*(\w+)\s*\)?\s*$/.exec(rest.trim())
      const own = def && !/^(_|WIN)/.test(def[2]!)
      if (zero || own) { const yes = zero ? zero[1] === '1' : macros.has(def![2]!) !== !!def![1]; ifs.push({ on: yes, done: yes, open: false }); out += blank }
      else { ifs.push({ on: true, done: true, open: true }); out += on ? keep : blank }
    } else if (word === 'else' || word === 'elif') {
      const f = ifs.at(-1)
      if (f?.open) out += ifs.slice(0, -1).every(x => x.on) ? keep : blank
      else { if (f) { f.on = !f.done; f.done = true } out += blank }
    } else if (word === 'endif') { const f = ifs.pop(); out += f?.open && ifs.every(x => x.on) ? keep : blank }
    else if (!on) out += blank
    else if (word === 'define') { const m = define(rest); if (m) macros.set(...m); out += blank }
    else if (word === 'undef') { macros.delete(name); out += blank }
    // Speed settings only get in the way of a recording.
    else if (word === 'pragma') out += blank
    else out += keep
  }
  flush()
  return out
}
