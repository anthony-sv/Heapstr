// Comments above C++ code are often written for a documentation tool, with marks like @brief and @param. This reads them
// into what they mean, GCC's own notes as well as yours.

/** Text has `code` in backticks and TeX between \u0001 marks, or \u0002 for a formula on its own line. A line that starts with "- " is part of a list. */
export type Doc = { /** the first paragraph is the short version */ text: string[]; params: [name: string, about: string][]; returns?: string; /** other parts with a title */ more: [title: string, about: string][] }

const TITLES: Record<string, string> = { note: 'Note', remark: 'Note', remarks: 'Note', warning: 'Careful', attention: 'Careful', pre: 'Needs', post: 'Afterwards', throw: 'Throws', throws: 'Throws', exception: 'Throws', see: 'See also', sa: 'See also', deprecated: 'Outdated', invariant: 'Always' }
const BLOCKS = `brief|short|details|par|param|tparam|returns?|result|retval|${Object.keys(TITLES).join('|')}`
/** Where it is filed, which only the tool needs. */
const FILED = /(^|\s)[@\\](?:ingroup|headerfile|headername|since|relates(?:also)?|defgroup|addtogroup|version|author|date|file|name|cond|todo|doctodo|overload|copydoc|section|subsection|anchor|related)\b[^\n]*|(^|\s)[@\\](?:endcond|nosubgrouping|[{}])/g

const code = (s: string) => { const t = s.trim(); return t ? `\`${t.replace(/`/g, '')}\`` : '' }
/** The library's names for its own parameters: __first is first, _Tp is T. */
export const plainName = (s: string) => s.replace(/(?<!\w)_Tp(\d?)(?!\w)/g, 'T$1').replace(/(?<!\w)__(?!builtin|int128|gnu|gcd|cxx|lg)([a-z]\w*?)(?!\w)/g, '$1').replace(/(?<!\w)_([A-Z][a-z]\w*)/g, '$1')

function inline(s: string): string {
  return s
    .replace(/<a\s[^<>]*>([\s\S]*?)<\/a>/gi, '$1').replace(/<(code|tt)>([\s\S]*?)<\/\1>/gi, (_, _t, m: string) => code(m)).replace(/<li>\s*|(?<=^|\s)[@\\]li\s+/gi, '\n- ').replace(/<br\s*\/?>|(?<=\s)[@\\]n(?=\s)/gi, '\n').replace(/<\/?(?:p|ul|ol|li|b|i|em|strong|pre|h\d|table|tr|td|th|caption|sup|sub)(?:\s[^<>]*)?>/gi, '')
    .replace(/[@\\]link\s+(\S+)([\s\S]*?)[@\\]endlink/g, (_, a: string, b: string) => b.trim() || a)
    // @c x is code, and so is a range written after it: [first, last).
    .replace(/(?<!\w)[@\\](?:[acp]|ref)\s+([[(](?=[^\s`]*,)[^\])`\n]*[\])]|[^\s`@]+)/g, (_, w: string) => { const end = /[^)\]>\w*+\-"'%~&]+$/.exec(w)?.[0] ?? '', body = w.slice(0, w.length - end.length), open = (body.match(/[([]/g) ?? []).length, shut = (body.match(/[)\]]/g) ?? []).length, extra = shut > open && !/^[[(]/.test(w) ? body.slice(-1) : ''; return code(extra ? body.slice(0, -1) : body) + extra + end })
    .replace(/(?<![\w`])[@\\](?:e|em|b)\s+(?=\S)/g, '').replace(/(^|[\s`("'/])%(?=[A-Za-z_])/g, '$1').replace(/\b(?:std::)?forward<\w+>\(args\)\.\.\./g, 'args...')
}
/** Lines that belong together become one; lists keep theirs. */
const flow = (s: string) => inline(s).split('\n').map(l => l.trim().replace(/^[*+-]\s+/, '- ')).filter(Boolean).reduce((a, l) => (!a ? l : l.startsWith('- ') ? `${a}\n${l}` : `${a} ${l}`), '').replace(/[ \t]+/g, ' ').trim()

export function readDoc(raw: string, library = false): Doc | null {
  // Notes to themselves stand in front of the real one: [27.4.2.4] ios_base static members.
  let s = raw.replace(/\r/g, '').replace(/^\s*(?:\[[\w.]+\][^\n]*|_GLIBCXX_RESOLVE\w*[^\n]*|\d+\. [^\n]*|DR \d+[^\n]*)$/gm, m => (library ? '' : m))
  if (library) { const at = s.search(/(?:^|\s)[@\\](?:brief|short)\b/); if (at > 0) s = s.slice(at); s = plainName(s) }
  const blocks: string[] = [], tex: string[] = []
  // Formulas are out of the way before anything else is read.
  s = s.replace(/[@\\]f(\$|\[)([\s\S]*?)[@\\]f(?:\$|\])/g, (_, k: string, m: string) => { const f = k === '[' ? '\u0002' : '\u0001'; tex.push(`${f}${m.replace(/\s+/g, ' ').trim()}${f}`); return `\u0003${tex.length - 1}\u0003` })
  s = s.replace(/[@\\]code(?:\{[^}]*\})?\n?([\s\S]*?)[@\\]endcode/g, (_, c: string) => { blocks.push(c.replace(/^\n+|\s+$/g, '')); return `\n\n\u0000${blocks.length - 1}\u0000\n\n` }).replace(FILED, '$1$2')
  const doc: Doc = { text: [], params: [], more: [] }
  const put = (t: string) => { const m = /^\u0000(\d+)\u0000$/.exec(t.trim()), x = m ? `\`\`\`${blocks[Number(m[1])]}` : flow(t); if (x) doc.text.push(x) }
  const marks = [...s.matchAll(new RegExp(`(?<![^\\s([])[@\\\\](${BLOCKS})\\b(?:\\[[\\w, ]+\\])?`, 'g'))]
  const lead = s.slice(0, marks[0]?.index ?? s.length)
  for (const p of lead.split(/\n\s*\n/)) put(p)
  marks.forEach((m, i) => {
    // Each part goes on up to an empty line. What follows is the description again.
    const [first = '', ...rest] = s.slice(m.index + m[0].length, marks[i + 1]?.index ?? s.length).replace(/^\s+/, '').split(/\n\s*\n/), what = m[1]!
    if (/^(?:brief|short)$/.test(what)) { const t = flow(first); if (t) doc.text.unshift(t) }
    else if (/^(?:details|par)$/.test(what)) put(first)
    else if (/^(?:t?param|retval)$/.test(what)) {
      const [, name, about] = /^(\S+)\s*([\s\S]*)$/.exec(first) ?? []
      if (what === 'retval' && name) doc.more.push([`Returns ${name}`, flow(about ?? '')])
      else if (name && flow(about ?? '')) doc.params.push([name, flow(about!)])
    } else if (/^re(?:turns?|sult)$/.test(what)) { const t = flow(first); if (t) doc.returns = t }
    else { const t = flow(first); if (t) doc.more.push([TITLES[what]!, t]) }
    for (const p of rest) put(p)
  })
  const back = (t: string) => t.replace(/\u0003(\d+)\u0003/g, (_, i: string) => tex[Number(i)]!)
  doc.text = doc.text.map(back); doc.params = doc.params.map(([n, t]) => [back(n), back(t)]); doc.more = doc.more.map(([n, t]) => [back(n), back(t)])
  if (doc.returns) doc.returns = back(doc.returns)
  return doc.text.length || doc.params.length || doc.returns || doc.more.length ? doc : null
}
