// Turns a copied problem statement into Markdown plus the facts Heapstr needs.
// The plain-text clipboard is badly mangled on most judges (lost superscripts, doubled
// symbols), so this reads the rich copy, where every formula carries MathML or tags.

export type Statement = {
  body: string
  name: string | null
  timeLimit: number | null // ms
  memoryLimit: number | null // MB
  constraints: string
  tests: { input: string; output: string }[]
}

const FUNCS = new Set(['max', 'min', 'log', 'ln', 'lg', 'gcd', 'sin', 'cos', 'tan', 'lim', 'exp', 'det', 'deg'])
const tidy = (s: string) => s.normalize('NFKC').replace(/[⁡-⁤​﻿]/g, '').replace(/[−–]/g, '-')
const texChar = (s: string) => s.replace(/[{}#%&_$]/g, '\\$&')
const script = (s: string) => (/^[\w]$/.test(s) ? s : `{${s.trim()}}`)
const kids = (n: Element) => [...n.children]
const join = (n: Element) => kids(n).map(mathToTex).join('')

/** Bold and the other alphabets, for letters and digits, and for text. */
const FACES: Record<string, [string, string]> = { bold: ['mathbf', 'textbf'], 'bold-italic': ['boldsymbol', 'textbf'], italic: ['mathit', 'textit'], 'double-struck': ['mathbb', 'mathbb'], script: ['mathcal', 'mathcal'], fraktur: ['mathfrak', 'mathfrak'], monospace: ['mathtt', 'texttt'], 'sans-serif': ['mathsf', 'textsf'] }

export function mathToTex(n: Element): string {
  const k = kids(n)
  const at = (i: number) => (k[i] ? mathToTex(k[i]!) : '')
  const base = () => { const b = at(0); return b.length > 1 && !/^(\\[a-z]+ ?|\d+)$/.test(b) ? `{${b}}` : b }
  const text = tidy(n.textContent ?? '').trim()
  const face = /^(mi|mn|mtext|ms)$/.test(n.localName) && text ? FACES[n.getAttribute('mathvariant') ?? n.closest('mstyle[mathvariant]')?.getAttribute('mathvariant') ?? ''] : undefined
  if (face) { const words = /^m(text|s)$/.test(n.localName); return `\\${face[words ? 1 : 0]}{${texChar(words && face[1].startsWith('text') ? tidy(n.textContent ?? '') : text)}}` }
  switch (n.localName) {
    case 'annotation': case 'annotation-xml': return ''
    case 'mi': return text.length > 1 ? (FUNCS.has(text) ? `\\${text} ` : `\\mathrm{${texChar(text)}}`) : texChar(text)
    case 'mn': return texChar(text)
    case 'mo': return text === '...' ? '\\ldots ' : text.length > 1 && /^[a-z]+$/i.test(text) ? (FUNCS.has(text) ? `\\${text} ` : `\\operatorname{${text}}`) : texChar(text)
    case 'mtext': case 'ms': return text ? `\\text{${texChar(tidy(n.textContent ?? ''))}}` : '\\ '
    case 'mspace': return '\\,'
    case 'msub': case 'munder': return `${base()}_${script(at(1))}`
    case 'msup': return `${base()}^${script(at(1))}`
    case 'msubsup': case 'munderover': return `${base()}_${script(at(1))}^${script(at(2))}`
    case 'mover': return `\\overset{${at(1)}}{${at(0)}}`
    case 'mfrac': return n.getAttribute('linethickness')?.startsWith('0') ? `{${at(0)} \\atop ${at(1)}}` : `\\frac{${at(0)}}{${at(1)}}`
    case 'msqrt': return `\\sqrt{${join(n)}}`
    case 'mroot': return `\\sqrt[${at(1)}]{${at(0)}}`
    case 'mtable': return `\\begin{matrix}${k.map(r => kids(r).map(mathToTex).join(' & ')).join(' \\\\ ')}\\end{matrix}`
    default: return k.length ? join(n) : texChar(text)
  }
}

// When Chrome copies KaTeX output (AtCoder, for one), the hidden MathML comes through
// empty, so the formula has to be read back from the HTML KaTeX drew.
const em = (style: string | null, prop: string) => {
  const all = [...(style ?? '').matchAll(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*(-?[\\d.]+)em`, 'g'))]
  return all.length ? Number(all.at(-1)![1]) : null
}
const KATEX_CHARS: Record<string, string> = { '...': '\\ldots ', '⋯': '\\cdots ', '∣': '|', '∥': '\\| ', '′': "'" }

/** The rows of a KaTeX vlist, each with how far it sits above (+) or below (-) the baseline. */
function rows(n: Element): { el: Element; shift: number }[] {
  const list = n.querySelector('.vlist, .katex-vlist')
  if (!list) return []
  return kids(list).flatMap(row => {
    const strut = kids(row).find(c => c.classList.contains('pstrut') || c.classList.contains('katex-pstrut'))
    const top = em(row.getAttribute('style'), 'top')
    if (!strut || top === null) return []
    return [{ el: row, shift: -top - (em(strut.getAttribute('style'), 'height') ?? 0) }]
  })
}

export function katexToTex(n: Element): string {
  // Newer KaTeX versions put katex- in front of some class names.
  const c = { contains: (x: string) => n.classList.contains(x) || n.classList.contains(`katex-${x}`) }
  if (c.contains('strut') || c.contains('pstrut') || c.contains('vlist-s') || n.classList.contains('katex-mathml')) return ''
  if (c.contains('mspace')) return ' '
  const inner = (e: Element) => kids(e).map(katexToTex).join('').trim()
  const lines = rows(n)
  if (c.contains('msupsub')) {
    const sub = lines.find(l => l.shift < 0), sup = lines.find(l => l.shift >= 0)
    return (sub ? `_${script(inner(sub.el))}` : '') + (sup ? `^${script(inner(sup.el))}` : '')
  }
  if (c.contains('op-limits')) {
    const base = lines.reduce<{ el: Element; shift: number } | null>((b, l) => (!b || Math.abs(l.shift) < Math.abs(b.shift) ? l : b), null)
    if (base) {
      const sub = lines.find(l => l !== base && l.shift < base.shift), sup = lines.find(l => l !== base && l.shift > base.shift)
      return inner(base.el) + (sub ? `_${script(inner(sub.el))}` : '') + (sup ? `^${script(inner(sup.el))}` : '')
    }
  }
  if (c.contains('mfrac')) {
    const parts = lines.filter(l => !l.el.querySelector('.frac-line'))
    const num = parts.find(l => l.shift > 0), den = parts.find(l => l.shift <= 0)
    if (num && den) return `\\frac{${inner(num.el)}}{${inner(den.el)}}`
  }
  if (c.contains('sqrt')) {
    const body = lines.find(l => !l.el.querySelector('svg, .hide-tail'))
    if (body) return `\\sqrt{${inner(body.el)}}`
  }
  if (c.contains('overline') || c.contains('underline')) {
    const body = lines.find(l => !l.el.querySelector('.overline-line, .underline-line'))
    if (body) return `\\${c.contains('overline') ? 'overline' : 'underline'}{${inner(body.el)}}`
  }
  if (c.contains('accent')) {
    const body = lines.find(l => !l.el.querySelector('.accent-body, .katex-accent-body')), mark = n.querySelector('.accent-body, .katex-accent-body')?.textContent?.trim()
    const cmd = mark === '^' || mark === 'ˆ' ? 'hat' : mark === '~' || mark === '˜' ? 'tilde' : mark === '→' || mark === '⃗' ? 'vec' : 'bar'
    if (body) return `\\${cmd}{${inner(body.el)}}`
  }
  // \textbf puts its class on the letters, inside the one for text.
  if (c.contains('text') && kids(n).length && kids(n).every(k => /\b(katex-)?textbf\b/.test(k.className))) return `\\textbf{${texChar(tidy(n.textContent ?? ''))}}`
  if (c.contains('text') && !kids(n).some(k => !/\b(katex-)?(mord|mspace)\b/.test(k.className))) {
    const t = tidy(n.textContent ?? '')
    if (t.trim() && !/^\d+$/.test(t.trim())) return `\\text{${texChar(t)}}`
  }
  if (!n.children.length) {
    const t = tidy(n.textContent ?? '').trim()
    const face = t && ['mathbf', 'boldsymbol', 'mathbb', 'mathcal', 'mathfrak', 'mathtt', 'mathsf'].find(f => c.contains(f))
    if (face) return `\\${face}{${texChar(t)}}`
    if (KATEX_CHARS[t]) return KATEX_CHARS[t]!
    if (c.contains('mop') && /^[a-z]{2,}$/i.test(t)) return FUNCS.has(t) ? `\\${t} ` : `\\operatorname{${t}}`
    return texChar(t)
  }
  return kids(n).map(katexToTex).join('')
}

/** Older Codeforces problems write formulas with <i>, <sup> and <sub>. */
function spanToTex(n: Node): string {
  return [...n.childNodes].map(c => {
    if (c.nodeType === 3) return texChar(tidy(c.textContent ?? ''))
    const tag = (c as Element).localName
    const inner = spanToTex(c)
    return tag === 'sup' ? `^${script(inner)}` : tag === 'sub' ? `_${script(inner)}` : inner
  }).join('')
}

const SKIP = 'script, style, noscript, button, .MathJax_Preview, .katex-html, .input-output-copier, .btn-copy, .div-btn-copy, [title="Copy"]'
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'center', 'table', 'ul', 'ol', 'blockquote', 'dl', 'hr', 'figure', 'main'])
const escapeMd = (s: string) => s.replace(/[\\`*_$<[\]]/g, '\\$&')

/** Finds the formula an element stands for, whichever renderer the site uses. */
function formula(el: Element, parse: (s: string) => Document): string | null {
  if (el.localName === 'math') return mathToTex(el)
  if (el.matches('.tex-span')) return spanToTex(el)
  if (!el.matches('.katex, .MathJax, mjx-container')) return null
  const math = el.querySelector('math') ?? (el.hasAttribute('data-mathml') ? parse(el.getAttribute('data-mathml')!).querySelector('math') : null)
  const tex = math ? mathToTex(math) : ''
  if (tex.trim()) return tex
  const drawn = el.matches('.katex') ? el.querySelector('.katex-html') : null
  return drawn ? katexToTex(drawn).replace(/\s+/g, ' ').trim() : math && tex
}

function preText(el: Element): string {
  let out = ''
  const walk = (n: Node) => {
    if (n.nodeType === 3) out += n.textContent
    if (n.nodeType !== 1) return
    const e = n as Element
    if (e.localName === 'br') out += '\n'
    else {
      e.childNodes.forEach(walk)
      if (e.localName === 'div' && !out.endsWith('\n')) out += '\n'
    }
  }
  el.childNodes.forEach(walk)
  return out.replace(/\r/g, '').replace(/ /g, ' ').replace(/^\n/, '').replace(/\s*$/, '\n')
}

// "Sample Input 1", "Input example 1", and in contests from Latin America "Ejemplo de entrada 1" or "Exemplo de saída".
const LABEL = /^(?:(?:sample|example|ejemplo|exemplo)\s+(?:de\s+)?)?(input|output|entrada|salida|saída|saida)(?:\s+(?:example|sample|de\s+ejemplo|de\s+exemplo))?\s*#?\s*\d*\s*:?$/i
const kindOf = (word: string) => (/^(input|entrada)$/i.test(word) ? 'input' : 'output')
/** Just "Input" or "Output" names a section of the statement; only more than that makes a sample. */
const SECTION = /^(input|output|entrada|salida|saída|saida)\s*:?$/i

function fromHtml(doc: Document, parse: (s: string) => Document): { body: string; tests: Statement['tests'] } {
  const samples: { kind: string; text: string }[] = []
  let lastText = ''
  const note = (s: string) => { const t = s.replace(/copy$/i, '').trim(); if (t) lastText = t }

  const inline = (n: Node): string => [...n.childNodes].map(md).join('')
  const block = (s: string) => `\n\n${s.trim()}\n\n`
  function md(n: Node): string {
    if (n.nodeType === 3) {
      const s = (n.textContent ?? '').replace(/\s+/g, ' ')
      note(s)
      return escapeMd(s)
    }
    if (n.nodeType !== 1) return ''
    const el = n as Element
    const tag = el.localName
    if (el.matches(SKIP)) return ''
    const tex = formula(el, parse)
    if (tex !== null) {
      lastText = 'formula'
      const wide = el.matches('.katex-display *, .MathJax_Display *, [display="block"]')
      return tex.trim() ? (wide ? `\n\n$$${tex.trim()}$$\n\n` : `$${tex.trim()}$`) : ''
    }
    if (tag === 'pre') {
      const label = LABEL.exec(lastText)
      const text = preText(el)
      if (label) samples.push({ kind: kindOf(label[1]!), text })
      lastText = ''
      // Input formats contain formulas, which a code block would flatten.
      if (!label && el.querySelector('var, .katex, .MathJax, .tex-span'))
        return block([...el.childNodes].map(c => (c.nodeType === 3 ? escapeMd(c.textContent ?? '') : md(c))).join('').trim())
      return `\n\n\`\`\`\n${text}\`\`\`\n\n`
    }
    if (tag === 'br') return '\n'
    if (tag === 'img') { const src = el.getAttribute('src') ?? ''; if (/\/flags?[-_/]|flag-lang/i.test(src)) return ''; return /^https?:/.test(src) && !/\s/.test(src) ? `[Open image](${src.replace(/[()]/g, encodeURIComponent)})` : '' }
    if (/^h[1-6]$/.test(tag) || el.matches('.section-title, .header > .title, .sample-test .title, span.h2')) {
      const s = inline(el).replace(/\s+/g, ' ').replace(/copy\s*$/i, '').trim()
      note(s)
      return s ? block(`### ${s}`) : ''
    }
    if (el.matches('.property-title')) return `${inline(el).trim()}: `
    if (tag === 'li') {
      const list = el.parentElement
      const before = list ? kids(list).filter(x => x.localName === 'li').indexOf(el) : 0
      const mark = list?.localName === 'ol' ? `${(Number(list.getAttribute('start')) || 1) + before}. ` : '- '
      // Nested lists have to line up with the text after the marker.
      return `\n${mark}${inline(el).trim().replace(/\n+/g, '\n' + ' '.repeat(mark.length))}`
    }
    if (tag === 'tr') return `\n${kids(el).map(c => inline(c).trim().replace(/\s*\n\s*/g, ' ')).join(' | ')}`
    if (tag === 'b' || tag === 'strong' || el.matches('.tex-font-style-bf')) { const s = inline(el); return s.trim() ? s.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1**$2**$3') : s }
    if (tag === 'em' || tag === 'i') { const s = inline(el); return s.trim() ? s.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1*$2*$3') : s }
    if (tag === 'code' || el.matches('.tex-font-style-tt')) { const s = (el.textContent ?? '').trim(); return s ? `\`${s.replace(/`/g, "'")}\`` : '' }
    if (tag === 'sup') return `^${inline(el)}`
    return BLOCK.has(tag) ? block(inline(el)) : inline(el)
  }
  const body = md(doc.body).split(/(```[\s\S]*?```)/).map((s, i) => (i % 2 ? s : s.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+(?![ \t]|- |\d+\. )/g, '\n').replace(/^[ \t]*[/|·•][ \t]*$/gm, '').replace(/\n{3,}/g, '\n\n'))).join('').trim()
  return { body, tests: pair(samples) }
}

function pair(s: { kind: string; text: string }[]): Statement['tests'] {
  const out: Statement['tests'] = []
  for (let i = 0; i + 1 < s.length; i++) {
    if (s[i]!.kind !== 'input' || s[i + 1]!.kind !== 'output') continue
    const t = { input: s[i]!.text, output: s[i + 1]!.text }
    if (t.input.trim() && !out.some(o => o.input === t.input)) out.push(t)
  }
  return out
}

function fromText(text: string): { body: string; tests: Statement['tests'] } {
  const lines = text.replace(/\r/g, '').split('\n')
  const samples: { kind: string; text: string }[] = []
  const out: string[] = []
  let inSamples = false
  let open: { kind: string; lines: string[] } | null = null
  const close = () => {
    if (!open) return
    const t = open.lines.join('\n').trim() + '\n'
    samples.push({ kind: open.kind, text: t })
    out.push('```', t.trimEnd(), '```')
    open = null
  }
  for (const raw of lines) {
    const line = raw.trim()
    const bare = line.replace(/\s*copy$/i, '')
    const label = LABEL.exec(bare)
    if (label && (inSamples || bare !== line || !SECTION.test(bare))) {
      close()
      out.push('', `### ${bare}`, '')
      open = { kind: kindOf(label[1]!), lines: [] }
    } else if (/^(examples?|samples?|note|notes|explanation|constraints|input|output|interaction|scoring|problem statement)\s*:?$/i.test(line)) {
      close()
      inSamples = /^(example|sample)/i.test(line)
      out.push('', `### ${line.replace(/:$/, '')}`, '')
    } else if (open) (open as { lines: string[] }).lines.push(raw)
    else out.push(escapeMd(line))
  }
  close()
  return { body: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), tests: pair(samples) }
}

const plain = (s: string) => s.replace(/\\(?:mathbf|textbf|boldsymbol|mathit|textit|mathtt|texttt|mathsf|textsf)\{([^{}]*)\}/g, '$1').replace(/\\([\\`*_$<[\]])/g, '$1').replace(/\$/g, '').replace(/\*\*/g, '')

export function readStatement(html: string, text: string, parse: (s: string) => Document): Statement {
  const rich = html.trim() ? fromHtml(parse(html), parse) : null
  const { body, tests } = rich?.body ? rich : fromText(text)

  const sections: { title: string; text: string }[] = [{ title: '', text: '' }]
  for (const l of body.split('\n')) {
    const h = /^### (.+)$/.exec(l)
    if (h) sections.push({ title: h[1]!.replace(/:$/, '').trim().toLowerCase(), text: '' })
    else sections.at(-1)!.text += l + '\n'
  }
  const of = (t: string) => sections.filter(s => s.title === t).map(s => s.text).join('\n')
  const bounds = (s: string) => s.split(/\n+/).filter(l => /[≤<≥]|\\le|sum of/i.test(l))
  const given = of('constraints').replace(/```[\s\S]*?```/g, '').split(/\n+/).filter(l => l.trim())
  const input = bounds(of('input').replace(/```[\s\S]*?```/g, ''))
  const constraints = plain((given.length ? [...given, ...input] : input).join('\n')).replace(/^- /gm, '').trim()

  const flat = plain(body)
  const time = /time limit(?: per test)?\s*:?\s*([\d.]+)\s*(ms|milli|s)/i.exec(flat)
  const mem = /memory limit(?: per test)?\s*:?\s*([\d.]+)\s*(k|m|g)/i.exec(flat)
  // PDFs often put "Problem B" on a line of its own, with the name under it.
  const head = body.split('\n').map(l => plain(l).trim()).filter(Boolean).slice(0, 6)
  const k = head.findIndex(l => /^problema?\s+[A-Z]\d?$/i.test(l))
  const named = k >= 0 && head[k + 1] && head[k + 1]!.length <= 60 && !/^(time|memory|tiempo|memoria|input|output|entrada)\b/i.test(head[k + 1]!) ? `${head[k]!.split(/\s+/)[1]}. ${head[k + 1]}` : null
  const top = sections.slice(0, 2).flatMap(s => [s.title && body.match(/^### (.+)$/m)?.[1], s.text.split('\n').find(l => l.trim())]).find(l => l && /^[A-Z]\d?\s*[.-]\s+\S/.test(l))
  return {
    body, tests, constraints,
    name: named ?? (top ? plain(top).replace(/\s*Editorial$/, '').trim() : null),
    timeLimit: time ? Math.round(Number(time[1]) * (/^m/i.test(time[2]!) ? 1 : 1000)) || null : null,
    memoryLimit: mem ? Math.round(Number(mem[1]) * ({ k: 1 / 1024, m: 1, g: 1024 }[mem[2]!.toLowerCase()] ?? 1)) || null : null,
  }
}
