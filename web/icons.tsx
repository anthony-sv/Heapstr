const PATHS = {
  select: 'M5 3l14 8-6 2-3 6z',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  erase: 'M9 20L3.5 14.5 14 4l6.5 6.5L11 20zM8 9.5l6.5 6.5M9 20h12',
  pan: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  plus: 'M12 5v14M5 12h14',
  undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3',
  redo: 'M16 5l4 4-4 4M20 9H10a6 6 0 000 12h3',
  play: 'M7 4l13 8-13 8z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  chevron: 'M6 9l6 6 6-6',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14',
  stop: 'M6 6h12v12H6z',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
