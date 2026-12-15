import { readStatement } from './statement.ts'
import type { Statement } from './statement.ts'

/** The address of the lab: where your problems, boards and lessons are listed. The landing page is the empty address. */
export const LAB = 'lab'
/** The address of the stats page. */
export const STATS = 'stats'

export type Notify = (text: string, action?: { label: string; run: () => void }) => void
export const message = (e: unknown) => (e as Error).message
export const isLink = (text: string) => /^https?:\/\/\S+$/.test(text.trim())

/** Reads the clipboard of a paste event, or explains why it can't. */
export function readPaste(html: string, text: string): Statement | string {
  if (/MathJax_Process/.test(html)) return 'The formulas were still loading when you copied. Wait until they appear on the page, then copy and paste again.'
  const s = readStatement(html, text, x => new DOMParser().parseFromString(x, 'text/html'))
  return s.body ? s : 'Nothing to read there. Copy the statement from the problem page and paste again.'
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, (now - ms) / 1000)
  for (const [unit, size] of UNITS) if (s >= size) return relative.format(-Math.floor(s / size), unit)
  return 'just now'
}
