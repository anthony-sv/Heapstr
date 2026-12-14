/**
 * News from the server: problems that were imported, code saved in another editor.
 * A browser allows six connections to one address, shared by all tabs, so only one
 * tab listens and tells the others. When it closes, another takes over.
 */
export function listen(on: (e: any) => void): () => void {
  const others = new BroadcastChannel('heapstr-events')
  others.onmessage = e => on(e.data)
  let leave: (() => void) | null = null
  const join = () => {
    if (leave) return
    const gone = new AbortController()
    leave = () => gone.abort()
    navigator.locks.request('heapstr-events', { signal: gone.signal }, () => new Promise<void>(done => {
      if (gone.signal.aborted) return done()
      const events = new EventSource('/api/events')
      events.onmessage = e => { const d = JSON.parse(e.data); on(d); others.postMessage(d) }
      gone.signal.addEventListener('abort', () => { events.close(); done() })
    })).catch(() => { /* left before its turn came */ })
  }
  const part = () => { leave?.(); leave = null }
  join()
  // A page kept for the back button must not keep the connection.
  window.addEventListener('pagehide', part)
  window.addEventListener('pageshow', join)
  return () => { window.removeEventListener('pagehide', part); window.removeEventListener('pageshow', join); part(); others.close() }
}
