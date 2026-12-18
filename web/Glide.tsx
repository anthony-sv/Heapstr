import { useLayoutEffect, useRef } from 'react'

/**
 * The highlight behind the chosen tab, as one piece that slides to the next tab you choose.
 * Put it first inside the row of tabs; `on` finds the chosen one. `line` draws an underline instead of a fill.
 */
export function Glide({ on, line }: { on: string; line?: boolean }) {
  const mark = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const m = mark.current!, row = m.parentElement!
    row.classList.add(line ? 'glides-line' : 'glides')
    let placed = false
    const place = () => {
      const t = row.querySelector<HTMLElement>(on)
      if (!t || !t.offsetWidth) { m.style.opacity = '0'; placed = false; return }
      // The first time it appears where it belongs, without sliding in from nowhere.
      m.style.transition = placed ? '' : 'none'
      m.style.opacity = '1'
      m.style.left = `${t.offsetLeft}px`
      m.style.width = `${t.offsetWidth}px`
      m.style.top = line ? `${t.offsetTop + t.offsetHeight - 2}px` : `${t.offsetTop}px`
      m.style.height = line ? '2px' : `${t.offsetHeight}px`
      placed = true
    }
    const changes = new MutationObserver(place)
    changes.observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-pressed'] })
    const sizes = new ResizeObserver(place)
    sizes.observe(row)
    place()
    return () => { changes.disconnect(); sizes.disconnect(); row.classList.remove('glides', 'glides-line') }
  }, [on, line])
  return <span ref={mark} className={`glide${line ? ' line' : ''}`} aria-hidden="true" />
}
