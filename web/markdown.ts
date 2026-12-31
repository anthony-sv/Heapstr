import MarkdownIt from 'markdown-it'
import katex from 'katex'

// Notes can contain pasted text, and this page can run code on the machine, so raw
// HTML stays off, KaTeX runs untrusted, and images (remote requests) are disabled.
const md = new MarkdownIt({ html: false, breaks: true, linkify: false }).disable('image')

export const math = (tex: string, displayMode: boolean) =>
  katex.renderToString(tex.trim(), { displayMode, throwOnError: false, errorColor: 'var(--bad)', trust: false, strict: false, maxExpand: 200, maxSize: 20 })

md.inline.ruler.before('escape', 'math', (state, silent) => {
  const { src, pos } = state
  if (src[pos] !== '$') return false
  const fence = src[pos + 1] === '$' ? '$$' : '$'
  const from = pos + fence.length
  let to = src.indexOf(fence, from)
  while (to > 0 && src[to - 1] === '\\') to = src.indexOf(fence, to + 1)
  if (to <= from) return false
  const tex = src.slice(from, to)
  // "$5 and $10" is money, not a formula.
  if (fence === '$' && (/^\s|\s$/.test(tex) || /\d/.test(src[to + 1] ?? ''))) return false
  if (!silent) Object.assign(state.push('math', '', 0), { content: tex, meta: fence === '$$' })
  state.pos = to + fence.length
  return true
})
// A $$ block is read whole, so a line starting with "+" or "-" doesn't become a list.
md.block.ruler.before('fence', 'math_block', (state, start, end, silent) => {
  const line = (n: number) => state.src.slice(state.bMarks[n]! + state.tShift[n]!, state.eMarks[n]).trim()
  if (!line(start).startsWith('$$')) return false
  let last = start
  let text = line(start).slice(2)
  while (!text.endsWith('$$')) {
    if (++last >= end) return false
    text += '\n' + line(last)
  }
  if (text.slice(0, -2).includes('$$')) return false
  if (silent) return true
  Object.assign(state.push('math', '', 0), { content: text.slice(0, -2), meta: true, block: true })
  state.line = last + 1
  return true
}, { alt: ['paragraph', 'blockquote', 'list'] })
md.renderer.rules.math = (tokens, i) => math(tokens[i]!.content, !!tokens[i]!.meta)
md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
  tokens[i]!.attrSet('target', '_blank')
  tokens[i]!.attrSet('rel', 'noreferrer')
  return self.renderToken(tokens, i, options)
}

export const renderNote = (text: string): string => md.render(text)
/** For short labels: bold, code and math, but "+ 3" stays "+ 3" instead of becoming a list. */
export const renderLabel = (text: string): string => md.renderInline(text)
