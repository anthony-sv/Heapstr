/** Accepts what people paste ("codeforces.com/..." included) and returns a safe web address, or null. */
export function cleanUrl(s: string): string | null {
  const t = s.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[\w.-]+:\d/.test(t) ? t : `https://${t}`)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null
  } catch { return null }
}

const codeforces = (url: string) => /^https?:\/\/(?:[\w-]+\.)?codeforces\.com\/(?:(contest|gym)\/(\d+)\/problem|(problemset)\/problem\/(\d+))\/(\w+)/i.exec(url)

/** Codeforces serves one problem from two addresses; both give the same key. */
export function problemKey(url: string): string {
  const m = codeforces(url)
  return m ? `cf/${m[2] ?? m[4]}/${m[5]!.toUpperCase()}` : url.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^http:/i, 'https:')
}

export function judgeOf(url: string): string {
  const m = codeforces(url)
  if (m) return `Codeforces ${m[2] ?? m[4]}`
  const a = /atcoder\.jp\/contests\/([\w-]+)/i.exec(url)
  if (a) return `AtCoder ${a[1]!.toUpperCase()}`
  try { const h = new URL(url).hostname.replace(/^www\./, ''); return h === 'cses.fi' ? 'CSES' : h } catch { return '' }
}
