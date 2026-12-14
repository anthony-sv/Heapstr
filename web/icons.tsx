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
  array: 'M3 8h18v8H3zM9 8v8M15 8v8',
  graph: 'M3.6 7a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M15.6 9a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M7.6 18a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M8.4 7.4L15.6 8.6M6.8 9.3L9.2 15.7M16.4 10.8L11.7 16.3',
  tree: 'M9.6 5a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M3.6 18a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M15.6 18a2.4 2.4 0 104.8 0 2.4 2.4 0 10-4.8 0M11 7.2L7 15.8M13 7.2L17 15.8',
  grid: 'M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16',
  table: 'M4 4h16v16H4zM4 9h16M9 4v16M12 12l4.5 4.5M16.5 13v3.5H13',
  lesson: 'M3 5h18v11H3zM12 16v4M8 20h8M7 12l3-3 2.5 2L17 8',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z',
  open: 'M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 10.5v5M9.5 13l2.5-2.5 2.5 2.5',
  dropper: 'M13.5 6.5l4 4M11.5 8.5l4 4-7.5 7.5H4v-4zM14.5 5.5l1.2-1.2a2.8 2.8 0 014 4l-1.2 1.2z',
  stop: 'M6 6h12v12H6z',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
