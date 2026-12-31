// A regular expression takes the first alternative that fits, so Print|Println stops at the Print of Println. When you
// look for one word or another you mean the whole word, so alternatives that are plain text go longest first.

const PLAIN = String.raw`(?:\\[^\w\s]|[^\\()[\]{}*+?|^$.])+`
const LIST = new RegExp(String.raw`(^|(?<!\\)\((?:\?:)?)(${PLAIN}(?:\|${PLAIN})+)(?=$|\))`, 'g')
export const longestFirst = (pattern: string) => pattern.replace(LIST, (_, open: string, list: string) => open + sorted(list.split('|')).join('|'))
/** Only what a later one starts with has to move, so each goes in front of the first that is its beginning. */
function sorted(all: string[]): string[] {
  const out: string[] = []
  for (const s of all) { const i = out.findIndex(o => s !== o && s.toLowerCase().startsWith(o.toLowerCase())); if (i < 0) out.push(s); else out.splice(i, 0, s) }
  return out
}
