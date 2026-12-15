import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as RPointer, ReactNode } from 'react'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'

/** Bending what's behind the glass needs an SVG filter on the backdrop, which only Chromium draws. */
const BENDS = /Chrome\//.test(navigator.userAgent)
const EDGE = 16
const GROW = 0.32
const REACH = 92

/**
 * A map of how far each point looks sideways: red moves it along x, blue along y, and the
 * grey middle leaves things where they are, so only the rim bends like thick glass.
 */
const lens = (w: number, h: number, r: number) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="${w}" height="${h}"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:screen"/><rect x="${EDGE}" y="${EDGE}" width="${Math.max(0, w - EDGE * 2)}" height="${Math.max(0, h - EDGE * 2)}" rx="${Math.max(0, r - EDGE)}" fill="#800080" style="filter:blur(7px)"/></svg>`,
)}`

/** A floating pane of glass. */
export function Glass({ className = '', children, ...rest }: { className?: string; children: ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'className'>) {
  const id = useId().replace(/[^\w-]/g, '')
  const el = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    if (!BENDS) return
    const run = () => setSize([el.current!.offsetWidth, el.current!.offsetHeight])
    const watch = new ResizeObserver(run)
    watch.observe(el.current!)
    run()
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={el} className={`glass ${className}`} {...rest}>
      {size && (
        <svg className="glass-filter" width={0} height={0} aria-hidden="true">
          <filter id={`glass-${id}`} x="0" y="0" width={size[0]} height={size[1]} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="soft" />
            <feImage href={lens(size[0], size[1], Math.min(size[1] / 2, 32))} width={size[0]} height={size[1]} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="soft" in2="map" scale="46" xChannelSelector="R" yChannelSelector="B" result="bent" />
            <feColorMatrix in="bent" type="saturate" values="1.5" />
          </filter>
        </svg>
      )}
      {/* Its own layer, so the pane's backdrop isn't also applied to what sits on it. */}
      <div className="glass-pane" style={size ? { backdropFilter: `url(#glass-${id})` } : undefined} />
      {children}
    </div>
  )
}

/** Glass with round buttons that swell as the pointer passes, like the Mac dock. */
export function Dock({ label, className = '', grow = GROW, children }: { label: string; className?: string; /** how much the buttons swell */ grow?: number; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const swell = (at: { x: number; y: number } | null) => {
    const orbs = [...row.current!.querySelectorAll<HTMLElement>('.orb')].map(b => ({ b, r: b.getBoundingClientRect() }))
    // Only the row under the pointer swells, in a dock with more than one.
    const away = ({ r }: { r: DOMRect }) => (at ? Math.max(0, r.top - at.y, at.y - r.bottom) : 0)
    const nearest = Math.min(...orbs.map(away))
    for (const o of orbs) {
      const near = at === null || away(o) > nearest + 2 ? 0 : Math.max(0, 1 - Math.abs(at.x - (o.r.left + o.r.width / 2)) / REACH)
      o.b.style.setProperty('--grow', String(1 + grow * near * near * (3 - 2 * near)))
    }
  }
  return (
    <Glass className={`dock ${className}`} role="toolbar" aria-label={label} onPointerDown={e => e.stopPropagation()}
      onPointerMove={e => { if (e.pointerType === 'mouse') swell({ x: e.clientX, y: e.clientY }) }} onPointerLeave={() => swell(null)}>
      <div ref={row} className="dock-row">{children}</div>
    </Glass>
  )
}

export function Orb({ icon, label, hint, on, tint, text, disabled, onClick, onPointerDown, expanded }: {
  icon: IconName; label: string; hint?: string; on?: boolean; /** things you add, as opposed to tools you hold */ tint?: boolean
  /** show the name under the icon instead of only on hover */ text?: boolean
  disabled?: boolean; onClick: () => void; onPointerDown?: (e: RPointer<HTMLButtonElement>) => void; expanded?: boolean
}) {
  return (
    <button type="button" className={`orb${on ? ' on' : ''}${tint ? ' tint' : ''}${text ? ' named' : ''}`} aria-label={label} aria-pressed={on} aria-expanded={expanded} disabled={disabled} onClick={onClick} onPointerDown={onPointerDown}>
      <span className="orb-face"><Icon name={icon} size={text ? 22 : 19} /></span>
      {text ? <><span className="orb-name">{label}</span>{hint && <span className="orb-tip" aria-hidden="true"><kbd>{hint}</kbd></span>}</> : <span className="orb-tip" aria-hidden="true">{label}{hint && <kbd>{hint}</kbd>}</span>}
    </button>
  )
}
