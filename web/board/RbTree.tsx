import type { RbShape } from '../../shared/lesson.ts'
import { depths } from '../../shared/rbtree.ts'
import { CELL, R } from './model.ts'
import { LEVEL } from './sets.ts'
import { keysOf, usePrevious, useTurn } from '../motion.ts'

/**
 * A red-black tree with each value straight above its place in the row of values underneath,
 * so reading the tree left to right is reading the set in order.
 */
export function RbTree({ v, s, cls, tags, step }: {
  v: string[]; s: RbShape
  /** extra classes for a place: on the lookup path, say */ cls?: (i: number) => string
  /** names to show on a place, such as iterators */ tags?: Map<number, string>
  /** in a step-through, the step: each value then glides from where it was to where the tree put it */ step?: object
}) {
  const d = depths(s), deepest = Math.max(0, ...d)
  const x = (i: number) => i * CELL + CELL / 2, y = (i: number) => d[i]! * LEVEL + R + 1
  const keys = keysOf(v)
  const places = new Map(keys.flatMap((k, i) => (d[i]! < 0 ? [] : [[k, [x(i), y(i)] as const]])))
  const was = usePrevious(places, step)
  const b = useTurn(step)
  // Where a value was, relative to where it is now; new values grow in where they land.
  const motion = (i: number): [string, React.CSSProperties | undefined] => {
    if (!step || !was) return ['', undefined]
    const p = was.get(keys[i]!)
    if (!p) return [` born-${b}`, undefined]
    const dx = p[0] - x(i), dy = p[1] - y(i)
    return dx || dy ? [` moved-${b}`, { '--dx': `${dx}px`, '--dy': `${dy}px` } as React.CSSProperties] : ['', undefined]
  }
  return (
    <div className="rb-tree" style={{ width: Math.max(1, v.length) * CELL, height: v.length ? (deepest + 1) * LEVEL : 0 }}>
      <svg overflow="visible" width={1} height={1} aria-hidden="true">
        {v.flatMap((_, i) => [s.l[i]!, s.r[i]!].filter(j => j >= 0 && d[j]! >= 0).map(j => <line key={`${keys[i]}-${keys[j]}-${x(i)},${y(i)}-${x(j)},${y(j)}`} x1={x(i)} y1={y(i)} x2={x(j)} y2={y(j)} className={`edge${cls?.(i).includes('seen') && cls(j).includes('seen') ? ' on' : ''}`} />))}
      </svg>
      {v.map((val, i) => { if (d[i]! < 0) return null; const [m, glide] = motion(i); return (
        <div key={i} className={`node rb-node${s.red[i] === '1' ? ' red' : ' black'}${cls ? ` ${cls(i)}` : ''}${m}`} data-long={val.length > 3 || undefined}
          style={{ left: x(i) - R, top: y(i) - R, width: R * 2, height: R * 2, ...glide }} title={`${val}, ${s.red[i] === '1' ? 'red' : 'black'}${i === s.root ? ', the root' : ''}`}>
          {val}
          {tags?.get(i) && <span className="tag">{tags.get(i)}</span>}
        </div>
      ) })}
    </div>
  )
}
