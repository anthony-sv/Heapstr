import { useEffect, useRef, useState } from 'react'
import { fromHsv, parseHex, toHex, toHsv, toRgb } from './color.ts'
import type { Hsv, Rgb } from './color.ts'
import { Glass } from './Dock.tsx'
import { Icon } from './icons.tsx'

type Dropper = new () => { open(): Promise<{ sRGBHex: string }> }
const EyeDropper = (window as unknown as { EyeDropper?: Dropper }).EyeDropper
/** Picking a pixel from the screen is only offered by Chrome, Edge and their relatives. */
export const canPickPixel = !!EyeDropper
export async function pickPixel(): Promise<string | null> {
  try {
    const { sRGBHex } = await new EyeDropper!().open()
    // Some versions answer "rgb(1, 2, 3)" instead of a hex.
    const n = sRGBHex.match(/\d+(\.\d+)?/g)
    return parseHex(sRGBHex) ?? (n && n.length >= 3 ? toHex(n.slice(0, 3).map(Number) as Rgb) : null)
  } catch { return null /* cancelled with Escape */ }
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  // Kept here as well, because black and grey have no hue of their own to remember.
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(toRgb(value)))
  const [typed, setTyped] = useState<string | null>(null)
  const square = useRef<HTMLDivElement>(null)
  useEffect(() => { if (toHex(fromHsv(hsv)) !== value) setHsv(([h]) => { const n = toHsv(toRgb(value)); return n[1] ? n : [h, n[1], n[2]] }) }, [value])

  const set = (next: Hsv) => { setHsv(next); setTyped(null); onChange(toHex(fromHsv(next))) }
  const at = (e: React.PointerEvent) => {
    const r = square.current!.getBoundingClientRect(), in01 = (v: number) => Math.min(1, Math.max(0, v))
    set([hsv[0], in01((e.clientX - r.left) / r.width), in01(1 - (e.clientY - r.top) / r.height)])
  }
  const nudge = (e: React.KeyboardEvent) => {
    const by = e.shiftKey ? 0.1 : 0.02
    const [x, y] = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key] ?? [0, 0]
    if (!x && !y) return
    e.preventDefault()
    e.stopPropagation()
    set([hsv[0], Math.min(1, Math.max(0, hsv[1] + x!)), Math.min(1, Math.max(0, hsv[2] + y!))])
  }
  const rgb = toRgb(value)
  const hue = `hsl(${hsv[0]} 100% 50%)`
  return (
    <Glass className="picker" role="group" aria-label="Custom colour" onPointerDown={e => e.stopPropagation()}>
      <div className="picker-in">
        <div ref={square} className="picker-square" style={{ '--hue': hue } as React.CSSProperties} tabIndex={0} role="slider" aria-label="Shade. Left and right for saturation, up and down for brightness"
          aria-valuenow={Math.round(hsv[1] * 100)} aria-valuetext={`Saturation ${Math.round(hsv[1] * 100)}%, brightness ${Math.round(hsv[2] * 100)}%`} onKeyDown={nudge}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); at(e) }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e) }}>
          <i style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: value }} />
        </div>
        <input className="picker-hue" type="range" min={0} max={359} value={Math.round(hsv[0])} aria-label="Hue" onChange={e => set([e.target.valueAsNumber, hsv[1], hsv[2]])} />
        <div className="picker-values">
          <span className="picker-now" style={{ background: value }} />
          <label className="hex">Hex<input spellCheck={false} maxLength={7} value={typed ?? value} aria-invalid={typed !== null && !parseHex(typed)} onFocus={e => e.target.select()}
            onChange={e => { const t = e.target.value; setTyped(t); const h = t.replace('#', '').length === 6 ? parseHex(t) : null; if (h) onChange(h) }}
            onBlur={() => { const h = typed && parseHex(typed); if (h) onChange(h); setTyped(null) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          {(['R', 'G', 'B'] as const).map((c, i) => (
            <label key={c}>{c}<input type="number" min={0} max={255} value={rgb[i]} onFocus={e => e.target.select()}
              onChange={e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) { setTyped(null); onChange(toHex(rgb.map((q, k) => (k === i ? v : q)) as Rgb)) } }} /></label>
          ))}
        </div>
        {canPickPixel && <button type="button" className="pill picker-drop" onClick={() => void pickPixel().then(h => h && onChange(h))}><Icon name="dropper" size={17} />Pick from the screen<kbd>I</kbd></button>}
      </div>
    </Glass>
  )
}
