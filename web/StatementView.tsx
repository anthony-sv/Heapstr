import { useEffect, useMemo, useRef, useState } from 'react'
import { renderNote } from './markdown.ts'

export function StatementView({ text, onPaste }: { text: string; onPaste: (html: string, text: string) => void }) {
  const [replacing, setReplacing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const asking = !text || replacing
  useEffect(() => { if (asking) box.current?.focus() }, [asking])
  const html = useMemo(() => renderNote(text), [text])
  if (!asking) return (
    <div className="statement" tabIndex={0} aria-label="Problem statement">
      <button className="replace" onClick={() => setReplacing(true)}>Replace</button>
      {/* Safe to inject: renderNote never passes raw HTML through. */}
      <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
  return (
    <div className="paste" tabIndex={0} role="textbox" aria-label="Paste the problem statement here" ref={box}
      onPaste={e => { e.preventDefault(); setReplacing(false); onPaste(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain')) }}>
      <strong>Paste the statement here</strong>
      <span>On the problem page, select from the title down to the last sample and copy. The limits, samples and constraints get filled in too.</span>
      {replacing && <button onClick={() => setReplacing(false)}>Keep the current one</button>}
    </div>
  )
}
