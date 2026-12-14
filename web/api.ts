const read = async (r: Response) => {
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error ?? `Request failed (${r.status})`)
  return data
}
const call = async (method: string, path: string, body?: unknown, signal?: AbortSignal) => {
  try {
    return await fetch(`/api/${path}`, { method, signal, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new Error("Can't reach Heapstr. Is the server still running?")
  }
}
export const api = async <T,>(method: string, path: string, body?: unknown): Promise<T> => read(await call(method, path, body))

/** Reads newline-delimited JSON as it arrives. */
export async function stream<T>(path: string, body: unknown, on: (e: T) => void, signal?: AbortSignal) {
  const r = await call('POST', path, body, signal)
  if (!r.ok || !r.body) return void (await read(r))
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (rest + value).split('\n')
    rest = lines.pop()!
    for (const l of lines) if (l) on(JSON.parse(l))
  }
}

/** Debounced saves, one pending write per key, flushed before anything reads from disk. */
export class Saver {
  pending = new Map<string, { run: () => Promise<unknown>; timer: ReturnType<typeof setTimeout> }>()
  active = new Set<Promise<unknown>>()
  onError: (e: Error) => void = () => {}
  queue(key: string, run: () => Promise<unknown>, ms = 400) {
    clearTimeout(this.pending.get(key)?.timer)
    this.pending.set(key, { run, timer: setTimeout(() => this.fire(key), ms) })
  }
  private fire(key: string) {
    const p = this.pending.get(key)
    if (!p) return
    clearTimeout(p.timer)
    this.pending.delete(key)
    const job: Promise<unknown> = p.run().catch(e => this.onError(e)).finally(() => this.active.delete(job))
    this.active.add(job)
  }
  async flush() { for (const k of [...this.pending.keys()]) this.fire(k); await Promise.all(this.active) }
  get busy() { return this.pending.size + this.active.size > 0 }
}
