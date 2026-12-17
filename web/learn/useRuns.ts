import { useEffect, useRef, useState } from 'react'
import { settle, toFrames } from '../../shared/lesson.ts'
import type { Frame, Page, RunPage, Trace } from '../../shared/lesson.ts'
import { api } from '../api.ts'
import { withHints } from '../../shared/hints.ts'

export type Run = { sig: string; trace: Trace | null; error: string | null }
const sigOf = (p: RunPage) => `${p.lang ?? ''}\0${p.code}\0${p.input}`

/** Keeps a recording for every code page, made again shortly after its code or input changes. */
export function useRuns(pages: Page[], allowed: boolean): Record<string, Run> {
  const [runs, setRuns] = useState<Record<string, Run>>({})
  const asked = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!allowed) return
    const stale = pages.filter((p): p is RunPage => p.type === 'run' && asked.current[p.id] !== sigOf(p))
    if (!stale.length) return
    const go = async () => {
      for (const p of stale) {
        const sig = (asked.current[p.id] = sigOf(p))
        const done = (r: Omit<Run, 'sig'>) => { if (asked.current[p.id] === sig) setRuns(q => ({ ...q, [p.id]: { sig, ...r } })) }
        if (!p.code.trim()) { done({ trace: null, error: null }); continue }
        await api<Trace>('POST', 'trace', { code: p.code, input: p.input, lang: p.lang }).then(trace => done({ trace: settle(withHints(trace, p.code)), error: null }), e => done({ trace: null, error: (e as Error).message }))
      }
    }
    const timer = setTimeout(() => void go(), Object.keys(asked.current).length ? 600 : 0)
    return () => clearTimeout(timer)
  }, [pages, allowed])
  return runs
}

export const framesOf = (p: RunPage, r: Run | undefined): Frame[] => (r?.trace ? toFrames(r.trace, p.show, p.notes) : [])
