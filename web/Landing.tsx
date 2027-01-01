import { useEffect, useMemo, useRef, useState } from 'react'
import { quick } from '../shared/calculator.ts'
import type { Item } from '../shared/types.ts'
import { LAB } from './common.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { ThemeButton } from './ThemeButton.tsx'
import { useDark } from './theme.ts'
import './landing.css'

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
const ALT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌥' : 'Alt'

const stillWanted = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** A picture of the app, taken in the theme you are looking at. */
function Shot({ name, alt, wide }: { name: string; alt: string; wide?: boolean }) {
  const dark = useDark()
  return (
    <figure className={`l-shot${wide ? ' wide' : ''}`}>
      <img src={`/landing/${name}-${dark ? 'dark' : 'light'}.webp`} alt={alt} loading={wide ? 'eager' : 'lazy'} decoding="async" />
    </figure>
  )
}

/**
 * A short recording of the app in the theme you are looking at. It plays only while you can see it and while `playing`,
 * and loops unless `onEnd` is given. For people who ask for less motion it stays a picture: its last moment.
 */
function Clip({ name, alt, size, playing = true, onEnd, eager }: { name: string; alt: string; /** in pixels, so the page doesn't move as it loads */ size: [number, number]; playing?: boolean; onEnd?: (v: HTMLVideoElement) => void; eager?: boolean }) {
  const dark = useDark(), still = useMemo(stillWanted, [])
  const video = useRef<HTMLVideoElement>(null)
  const src = `/landing/${name}-${dark ? 'dark' : 'light'}`
  useEffect(() => {
    const v = video.current
    if (!v) return
    let seen = false
    const sync = () => { if (seen && playing) void v.play().catch(() => { /* stays on its first picture */ }); else v.pause() }
    const watch = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; sync() }, { threshold: 0.25 })
    watch.observe(v)
    sync()
    return () => watch.disconnect()
  }, [playing, src])
  // From the start each time it is shown again in a carousel.
  useEffect(() => { const v = video.current; if (v && !playing) v.currentTime = 0 }, [playing])
  if (still) return <img src={`${src}.webp`} alt={alt} width={size[0]} height={size[1]} loading={eager ? 'eager' : 'lazy'} decoding="async" />
  return <video ref={video} key={src} width={size[0]} height={size[1]} muted playsInline loop={!onEnd} preload={eager ? 'auto' : 'metadata'} poster={`${src}.webp`} aria-label={alt} onEnded={e => onEnd?.(e.currentTarget)}><source src={`${src}.webm`} type="video/webm" /></video>
}

type Picture = { name: string; label: string; alt: string; /** a recording, not a still picture: how many seconds it lasts in the dark and the light theme, and its size */ clip?: [number, number]; size?: [number, number] }
/**
 * Several pictures in one frame, one at a time, with a tab for each below. It moves on by itself until you pick one:
 * a recording when it has played to the end, a picture after five seconds. It waits while the pointer or focus is on it.
 * Not at all for people who ask for less motion.
 */
function Carousel({ shots, label }: { shots: Picture[]; label: string }) {
  const dark = useDark()
  const [at, setAt] = useState(0)
  const [chosen, setChosen] = useState(false)
  const [held, setHeld] = useState(false)
  const still = useMemo(stillWanted, [])
  const next = () => setAt(i => (i + 1) % shots.length)
  useEffect(() => {
    if (chosen || held || still || shots[at]!.clip) return
    const t = setTimeout(next, 5000)
    return () => clearTimeout(t)
  }, [at, chosen, held, still, shots.length])
  // A recording that was chosen, or is being looked at, plays again instead of moving on.
  const ended = (v: HTMLVideoElement) => { if (chosen || held) void v.play(); else next() }
  return (
    <div className="l-carousel" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <figure className="l-shot l-slides">
        {shots.map((s, i) => (
          <div key={s.name} id={`slide-${s.name}`} role="tabpanel" className={i === at ? 'on' : ''} aria-hidden={i !== at}>
            {s.clip ? <Clip name={s.name} alt={s.alt} size={s.size!} playing={i === at} onEnd={ended} />
              : <img src={`/landing/${s.name}-${dark ? 'dark' : 'light'}.webp`} alt={s.alt} loading="lazy" decoding="async" />}
          </div>
        ))}
      </figure>
      <div className="l-tabs" role="tablist" aria-label={label}>
        {shots.map((s, i) => <button key={s.name} role="tab" aria-selected={i === at} aria-controls={`slide-${s.name}`} className={i === at ? 'on' : ''} onClick={() => { setAt(i); setChosen(true) }}>{s.label}{i === at && !chosen && !held && !still && <i key={`${at}${dark}`} style={{ animationDuration: `${s.clip ? s.clip[dark ? 0 : 1] : 5}s` }} />}</button>)}
      </div>
    </div>
  )
}

/** Two pointers you can drag along an array, with the window between them drawn the way step-through draws it. */
function WindowToy() {
  const values = [3, 1, 4, 1, 5, 9, 2, 6]
  const [l, setL] = useState(1), [r, setR] = useState(4)
  const row = useRef<HTMLDivElement>(null)
  const C = 42
  const drag = (which: 'l' | 'r') => (e: React.PointerEvent) => {
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const x = ev.clientX - row.current!.getBoundingClientRect().left
      const i = Math.max(0, Math.min(values.length - 1, Math.floor(x / C)))
      if (which === 'l') setL(Math.min(i, r)); else setR(Math.max(i, l))
    }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const key = (which: 'l' | 'r') => (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!d) return
    e.preventDefault()
    if (which === 'l') setL(v => Math.max(0, Math.min(r, v + d))); else setR(v => Math.min(values.length - 1, Math.max(l, v + d)))
  }
  const sum = values.slice(l, r + 1).reduce((a, b) => a + b, 0)
  return (
    <div className="l-toy" aria-label="Two pointers to drag">
      <p className="l-toy-say">Drag <b>l</b> and <b>r</b></p>
      <div className="arr l-toy-arr" style={{ width: values.length * C }}>
        <div className="run-window" style={{ left: l * C, width: (r - l + 1) * C - 1 }}><span>size {r - l + 1} · sum {sum}</span></div>
        <div className="cells" ref={row}>
          {values.map((v, i) => <div key={i} className="slot"><div className={`cell${i >= l && i <= r ? ' within' : ''}`}>{v}</div><span className="idx">{i}</span></div>)}
        </div>
        {(['l', 'r'] as const).map(p => {
          const i = p === 'l' ? l : r
          return <button key={p} type="button" className="ptr l-toy-ptr" style={{ left: i * C + C / 2 + (l === r && p === 'r' ? 18 : 0), top: C + 22 }}
            aria-label={`${p}, at ${i}. Arrow keys move it.`} onPointerDown={drag(p)} onKeyDown={key(p)}>{p}</button>
        })}
      </div>
    </div>
  )
}

type Feature = { id: string; kicker: string; title: string; text: React.ReactNode; points?: string[]; /** something to try, under the points */ toy?: React.ReactNode } & ({ shot: string; alt: string; shots?: never } | { shots: Picture[]; shot?: never; alt?: never })
const FEATURES: Feature[] = [
  {
    id: 'read', kicker: 'Read', title: 'Paste a problem. Get everything in it.',
    text: <>Copy a problem on Codeforces, AtCoder or CSES and press <kbd>{MOD} V</kbd>. Heapstr keeps the statement, the limits and the samples, and reads the constraints for you: which sums need <code>long long</code>, how fast the solution has to be, which tables won't fit in memory.</>,
    points: ['The input format, read back in words, so you can check it', 'Competitive Companion sends problems from the browser in one click'],
    shot: 'read', alt: 'The constraints of a problem, with notes that the sum needs long long and that O(n√n) is fast enough, and the input format read back in words',
  },
  {
    id: 'test', kicker: 'Test', title: 'Find the failing test before the judge does.',
    text: <>Stress testing runs your solution against a slow brute force on inputs built from the constraints. When they disagree, Heapstr shrinks the input to the smallest one that still fails, and puts it on the board so you can see why.</>,
    points: ['Time and memory for every test, and a verdict when it uses too much', 'One-click tests: the largest case, a long path, a star, all values equal', 'Your own generator or checker, in any of the four languages; testlib.h works too', 'C++ tests run again with sanitizers, which find overflow and bad indexes even when the answer is right'],
    shots: [
      { name: 'stress', label: 'Stress test', clip: [10.09, 8.17], size: [1004, 1140], alt: 'Stress test is pressed; it finds a failure within a few rounds, shrinks it to a single node, shows the input, the expected answer and the output side by side, and saves it as test 3' },
      { name: 'checks', label: 'Checks', clip: [9.28, 9.23], size: [1004, 1140], alt: 'Run on a range-sum solution: both tests are accepted, then the checks mark both UB for reading a[5] in an array of 5, and Go to line 10 highlights the loop that runs to i <= n' },
    ],
  },
  {
    id: 'draw', kicker: 'Draw', title: 'A whiteboard that knows data structures.',
    text: <>Any test becomes an array, a graph, a tree or a grid that you can edit and draw over. The bigger structures work like the real thing: ask a segment tree for a range and it marks the nodes it uses, drag one element onto another and union-find joins them.</>,
    points: ['Segment and Fenwick trees, tries with suffix links, union-find, bitmasks, and sets on their red-black tree or in the buckets GCC really uses', 'Stacks, queues, deques and heaps; a monotonic stack shows what each push takes out', 'Graphs lay themselves out and show distances from a node; flow networks push one path at a time', 'Strings reverse, cut, join and search with a regex, with their prefix function, Z function and suffix array', 'Points with their convex hull, and lines through them', 'Plots whose formulas turn into real math as you type, with a slider for one more letter', 'Figures, arrows that hold on to what they point at, a pen and a highlighter', 'Notes in Markdown and LaTeX, pictures and GIFs', 'A calculator for contests: modular inverses, CRT, binomials, factors and bits'],
    shots: [
      { name: 'board', label: 'Your tests', clip: [12.55, 12.39], size: [1177, 1050], alt: 'Show on board draws test 3 as N, M and the arrays A and B; then A gets a sorted copy and a sorted set, each growing in under it' },
      { name: 'structures', label: 'Structures', alt: 'A trie that has read h, e, r; a union-find with the way from 4 to its root marked, over its parent and size arrays; and a set as a red-black tree, showing where lower_bound of 9 lands' },
      { name: 'segtree', label: 'Segment trees', alt: 'A segment tree over 12 numbers answering sum(3..9) = 35 with three nodes, and the same numbers as a Fenwick tree answering sum(1..7) = 28' },
      { name: 'stacks', label: 'Stacks and heaps', alt: 'An array standing up beside a monotonic stack, a heap as a tree over its array with the way of the last push marked, a deque and a queue' },
      { name: 'graphs', label: 'Graphs', alt: 'A directed graph with the distance of every node from node 1, and a flow network with one path pushed and the next one marked' },
      { name: 'dp', label: 'DP', alt: 'The DP table of a longest common subsequence between its two strings, with the letters kept marked and the recurrence written below' },
      { name: 'points', label: 'Points and lines', alt: 'Twelve points with their convex hull, and below them three lines drawn through pairs of points' },
      { name: 'plots', label: 'Plots', alt: 'sin(x)/x beside its product with n = 4 on a slider, with the axis marked in multiples of pi; below it x squared, x log x and the square root of x' },
      { name: 'figures', label: 'Figures', alt: 'Three states joined by labelled arrows, a step of a binary search as a flowchart, a hexagon, a dashed triangle and a free figure, and an array with a cell highlighted and another circled by hand' },
      { name: 'notes', label: 'Notes', alt: 'A note with a heading, a sum in LaTeX, a block of C++, a list and a table' },
      { name: 'pictures', label: 'Pictures and GIFs', clip: [4.96, 4.96], size: [1110, 990], alt: 'A GIF of a search flooding a maze plays on the board until it finds the way out, with a picture turned a little below it' },
      { name: 'calculator', label: 'Calculator', alt: 'The calculator on its contest side solving a Chinese remainder theorem: 23, and every 105 after that, beside a note with the three congruences' },
    ],
  },
  {
    id: 'trace', kicker: 'Trace', title: 'Watch your code run, line by line.',
    text: <>Write C++, Python or C# in a block on the board and use your drawing as its input. <b>Step through</b> records the run and draws every variable after each line: arrays with their indexes, maps, queues, structs, graphs and the calls in progress.</>,
    toy: <WindowToy />,
    points: ['Two pointers and sliding windows, with the window’s size and sum', 'Sets with their iterators, or as the red-black tree GCC or .NET keeps; heaps as trees, union-find as its forest, bitmasks as bits', 'A wrong guess is fixed with a comment, like // heapstr: p union-find', 'Skip a sieve or a table with // heapstr: skip, and it runs in one step', 'What each step prints lights up under the code', 'A sieve up to 10⁶ shows its first 10 rounds and its last, and how many ran between', 'Drag the slider to go back in time', 'The same works on a failing test of your solution'],
    shots: [
      { name: 'step-python', label: 'Python', clip: [10.55, 9.84], size: [1650, 900], alt: 'A Python block on the board stepping through a DP over stock prices, line by line, with the array p and the variables hold, sold, rest and x changing beside the code' },
      { name: 'step-cpp', label: 'C++', clip: [9.63, 9.82], size: [1650, 900], alt: 'A C++ block stepping through inserts into a set drawn as the red-black tree GCC builds: 70 is inserted, the values in order make room for it, and lower_bound puts the iterator it on 27' },
      { name: 'step-csharp', label: 'C#', clip: [9.92, 9.8], size: [1650, 900], alt: 'A C# Dijkstra stepping through pq.Enqueue and Dequeue: the graph with u and v marked, the distances updating, and the PriorityQueue as the heap with four children to a place that .NET keeps' },
    ],
  },
  {
    id: 'write', kicker: 'Write', title: 'An editor that keeps up with you.',
    text: <>{MOD}+click a function to go to its code, and {ALT}+← to come back. Type <code>fori</code> and press Tab for the whole loop. F2 renames a variable and leaves others with the same name alone, and one key formats the file.</>,
    points: ['Type s. to see everything a string can do, with what it costs; your own structs work too', 'Select an expression or a few lines and turn them into a variable or a function', 'A forgotten & in C++ is pointed out: a change that only reaches a copy, or a whole vector copied on every call', 'Copy, move and join lines, add cursors, and end a line with ; from anywhere in it', 'Every one of these hotkeys can be changed', 'Your own snippets for Tab, in each language, made from code you select', 'Formatting only changes spaces and line breaks, never your code', 'A minimap, with matches and errors marked on it', 'Rainbow brackets, lines for each level of indentation, and a colour for each level if you like', '37 themes, panels as islands if you like them, and a Power Mode with sparks and a combo counter, if that is your thing'],
    shots: [
      { name: 'definition', label: 'Go to definition', alt: 'The code of a Fenwick tree solution with a call underlined under the pointer, ready to go to the function' },
      { name: 'rename', label: 'Rename', alt: 'Renaming n inside one function: its five places are marked, the global n is not, and a small field at the code takes the new name' },
      { name: 'copy', label: 'Copies', alt: 'auto st = c == b ? l : U underlined in a solution, with a card that says st is a copy, so the original stays as it was, and a button that makes it auto&' },
      { name: 'find', label: 'Find', alt: 'The bar for find and replace above the code: six matches of the variable i, marked only inside the function that was selected, about to become at' },
      { name: 'minimap', label: 'Minimap', alt: 'A long solution with its minimap beside it: the whole file in small, with the part on screen and the matches of a search marked' },
      { name: 'rainbow', label: 'Rainbow', alt: 'Code with every pair of brackets in its own colour, and each level of indentation on a faint band of the same colour with a line at its edge' },
      { name: 'power', label: 'Power Mode', alt: 'Code being typed with sparks flying from the cursor and a count of keys in a row in the corner' },
      { name: 'themes', label: 'Themes', alt: 'The list of themes, each shown as a few lines of code in its own colours' },
      { name: 'islands', label: 'Islands', alt: 'A problem with its panels as islands: the board, the code with a tab for each solution, and the tests are rounded panels with a gap between them' },
      { name: 'hotkeys', label: 'Hotkeys', alt: 'The list of the code editor’s hotkeys, each with its keys, and one of them waiting for new keys to be pressed' },
    ],
  },
  {
    id: 'reuse', kicker: 'Reuse', title: 'A library you can trust in a contest.',
    text: <>68 snippets, from a Fenwick tree to link-cut trees, general matching and polynomial multiplication. Each one is tested against a slow version of itself. <b>Insert</b> puts it above <code>main</code>, together with anything it needs.</>,
    points: ['Save your own next to them', 'Or list the files you already keep somewhere, without moving them'],
    shot: 'library', alt: 'The library beside the code: snippets grouped by topic, with one opened to show its code',
  },
  {
    id: 'stl', kicker: 'Look up', title: 'The STL, without leaving your code.',
    text: <>Search by name or by what you want, like “first greater than x”. Every entry says what it does, what it costs and how it goes wrong, and <b>Insert</b> writes it with your own variables in it.</>,
    points: ['Point at a function to read about it, or at a struct to see its size and alignment', 'Names are suggested as you type, and what won’t compile is underlined', 'It fits your standard: ranges for C++20 and 23, iterators for 17'],
    shots: [
      { name: 'stl', label: 'The sheet', alt: 'The STL sheet open on priority_queue: ways to declare it, a warning about its comparison, an example with its result, and what each member function costs' },
      { name: 'hover', label: 'In the code', alt: 'The mouse on upper_bound in the code, with a card that says what it does, that it takes O(log n), and an example' },
    ],
  },
  {
    id: 'teach', kicker: 'Teach', title: 'Lessons that run.',
    text: <>A lesson is a series of boards and recorded programs that you go through one step at a time. Give Heapstr a program and it draws the pointers, arrays and queues as they change; you add a sentence where it matters, or a question that hides the next step.</>,
    points: ['Present fills the screen; arrow keys and clickers move between steps', 'Draw over any step while you talk', 'Export a lesson as one file. Five come with Heapstr'],
    shot: 'lesson', alt: 'A lesson about two pointers: the pages on the left, and an array with l and r pointers and the running sum on the right',
  },
  {
    id: 'organize', kicker: 'Organize', title: 'Everything you solve, in one place.',
    text: <>CP Lab keeps your problems, boards and lessons together. Mark each problem trying, solved or upsolve later, and give it a difficulty and tags. Folders hold a contest, or anything else.</>,
    points: ['Show only what you are trying, or what is left to upsolve; search finds tags and difficulty', 'A list view that previews whatever the pointer rests on', 'Every problem is a folder of ordinary files; save in VS Code and the tests run in Heapstr'],
    shot: 'lab', alt: 'CP Lab as a list, each problem with its status, difficulty and tags, and a preview of a board beside the row the pointer is on',
  },
  {
    id: 'track', kicker: 'Track', title: 'See how you are doing.',
    text: <><b>Stats</b> counts what you solved this week and in all, how long a typical solve takes on the timer, and shows what you solved each week, by topic and by difficulty.</>,
    points: ['The problems waiting to be upsolved, a click away', 'Worked out from your own files; nothing leaves your computer'],
    shot: 'stats', alt: 'The Stats page: problems solved, trying and to upsolve, and charts of problems solved per week, by tag and by difficulty',
  },
]

const SMALL: { icon: IconName; title: string; text: string }[] = [
  { icon: 'copy', title: 'Several solutions', text: 'Copy one to clean it up, try another idea, or write it in another language. Run and stress test use the tab you are on.' },
  { icon: 'timer', title: 'A timer', text: `${ALT}+T starts and pauses it, for virtual contests and upsolving.` },
  { icon: 'check', title: 'Checkers', text: 'For problems that accept many answers, in any language. Floating-point answers compare with a tolerance.' },
  { icon: 'code', title: 'Four languages', text: 'C++ with GCC, inside WSL, or Visual Studio. Python, C# and Java. Heapstr finds the compilers you have.' },
  { icon: 'keyboard', title: 'Your setup', text: `Your own starting code, the C++ standard and flags, font, theme, indent, hotkeys, and Vim mode. ${MOD}+K for every command.` },
  { icon: 'lock', title: 'Yours', text: 'No account and nothing sent anywhere. Your work is plain files on your own computer.' },
]

const EXAMPLES = ['inv 3 998244353', 'C 50 25', 'factor 360360', 'crt 2 3 3 5', '2^61 - 1', 'log 3 13 17']

/** The calculator, right on the page: the same one as on the board and in Ctrl+K. */
function TryIt() {
  const [q, setQ] = useState(EXAMPLES[0]!)
  const answer = useMemo(() => quick(q), [q])
  return (
    <div className="l-try">
      <label className="l-try-input">
        <Icon name="calculator" size={18} />
        <input value={q} onChange={e => setQ(e.target.value)} spellCheck={false} aria-label="Try the calculator" placeholder="Type a sum, or pick one below" />
      </label>
      <output className={`l-try-answer${answer ? '' : ' empty'}`} aria-live="polite">
        {answer ? <><strong key={answer.value}>{answer.value}</strong><span>{answer.detail}</span></> : <span>{q.trim() ? 'Keep typing…' : 'Type a sum, or pick one below'}</span>}
      </output>
      <div className="l-try-examples">
        {EXAMPLES.map(e => <button key={e} type="button" className={q === e ? 'on' : ''} onClick={() => setQ(e)}>{e}</button>)}
      </div>
    </div>
  )
}

/** What people see first: what Heapstr does, and the way into the lab. */
export function Landing({ items }: { items: Item[] | null }) {
  const top = useRef<HTMLElement>(null)
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const count = items?.length ?? 0
  useEffect(() => {
    // L opens the lab, as long as you are not typing.
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey && !e.altKey && !t.closest('input, textarea, [contenteditable]') && !document.querySelector('dialog[open]')) location.hash = LAB
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  // Each section below the first screen rises into place once, as it is scrolled to.
  const page = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = page.current!
    if (stillWanted()) return
    const parts = [...root.querySelectorAll<HTMLElement>('.l-feature, .l-math, .l-small, .l-end')].filter(el => el.getBoundingClientRect().top > innerHeight)
    parts.forEach(el => el.classList.add('l-later'))
    const watch = new IntersectionObserver(seen => seen.forEach(e => { if (e.isIntersecting) { e.target.classList.add('l-seen'); watch.unobserve(e.target) } }), { rootMargin: '0px 0px -12% 0px' })
    parts.forEach(el => watch.observe(el))
    return () => watch.disconnect()
  }, [])
  const open = <a className="l-btn primary" href={`#${LAB}`}>Open CP Lab <Icon name="chevron" size={16} /></a>
  return (
    <div className="landing" ref={page}>
      <nav className="l-nav" aria-label="Heapstr">
        <div className="l-wrap">
          <button type="button" className="l-brand" onClick={() => top.current?.scrollIntoView({ behavior: 'smooth' })}><img src="/logo.svg" alt="" width={26} height={26} />Heapstr</button>
          <div className="l-links">
            {FEATURES.slice(0, 4).map(f => <button key={f.id} type="button" onClick={() => go(f.id)}>{f.kicker}</button>)}
            <button type="button" onClick={() => go('teach')}>Teach</button>
            <a href="https://github.com/anthony-sv/Heapstr" target="_blank" rel="noreferrer">GitHub</a>
          </div>
          <ThemeButton />
          <a className="l-btn primary small" href={`#${LAB}`}>Open CP Lab</a>
        </div>
      </nav>

      <header className="l-hero" ref={top}>
        <div className="l-wrap">
          <p className="l-eyebrow">A lab for competitive programming</p>
          <h1>The whiteboard, the editor and the judge <span>in one window.</span></h1>
          <p className="l-lead">Paste a problem, sketch the idea on a board that knows data structures, write the solution, and let Heapstr hunt for the test you would have failed. It runs on your own computer, in C++, Python, C# and Java.</p>
          <div className="l-cta">
            {open}
            <button type="button" className="l-btn" onClick={() => go('read')}>See what it does</button>
            <span className="l-hint">or press <kbd>L</kbd>{count > 0 && <> · {count} {count === 1 ? 'thing' : 'things'} waiting in your lab</>}</span>
          </div>
        </div>
        <div className="l-wrap l-hero-shot"><figure className="l-shot wide"><Clip eager name="solve" size={[1920, 1147]} alt="A problem in Heapstr: a tree and an array on the whiteboard with notes, and the C++ solution beside it. Run passes both tests, then a stress test against the brute force finds no difference in 300 rounds" /></figure></div>
      </header>

      <section className="l-facts" aria-label="In numbers">
        <div className="l-wrap">
          <div><strong>4</strong><span>languages: C++, Python, C#, Java</span></div>
          <div><strong>68</strong><span>library snippets, each one tested</span></div>
          <div><strong>12</strong><span>structures you can draw and change</span></div>
          <div><strong>0</strong><span>accounts. It all stays on your computer</span></div>
        </div>
      </section>

      <div className="l-features">
        {FEATURES.map((f, i) => (
          <section key={f.id} id={f.id} className={`l-feature${i % 2 ? ' flip' : ''}`}>
            <div className="l-wrap">
              <div className="l-copy">
                <p className="l-kicker"><span>{String(i + 1).padStart(2, '0')}</span>{f.kicker}</p>
                <h2>{f.title}</h2>
                <p>{f.text}</p>
                {f.points && <ul>{f.points.map(p => <li key={p}><Icon name="check" size={16} />{p}</li>)}</ul>}
                {f.toy}
              </div>
              {f.shots ? <Carousel shots={f.shots} label={f.kicker} /> : <Shot name={f.shot!} alt={f.alt!} />}
            </div>
          </section>
        ))}
      </div>

      <section className="l-math" id="compute">
        <div className="l-wrap">
          <div className="l-copy">
            <p className="l-kicker"><span>{String(FEATURES.length + 1).padStart(2, '0')}</span>Compute</p>
            <h2>Contest maths, exact.</h2>
            <p>Integers of any size, modular powers and inverses, binomials, the Chinese remainder theorem, factoring and discrete logs. Press <kbd>=</kbd> on a board, or <kbd>{MOD} K</kbd> anywhere. This one is real: try it.</p>
          </div>
          <TryIt />
        </div>
      </section>

      <section className="l-small" aria-labelledby="small-title">
        <div className="l-wrap">
          <h2 id="small-title">And the small things that matter at 2 a.m.</h2>
          <div className="l-cards">
            {SMALL.map(s => <div key={s.title} className="l-card"><Icon name={s.icon} size={20} /><h3>{s.title}</h3><p>{s.text}</p></div>)}
          </div>
        </div>
      </section>

      <section className="l-end">
        <div className="l-wrap">
          <h2>Ready when you are.</h2>
          <p>Your problems, boards and lessons are in CP Lab. Paste a problem there to start.</p>
          <div className="l-cta center">{open}</div>
          <details className="l-install">
            <summary>Setting Heapstr up on another computer</summary>
            <p>You need Node 22.18 or newer, pnpm, and a compiler for at least one language.</p>
            <pre><code>{'git clone https://github.com/anthony-sv/Heapstr.git\ncd Heapstr\npnpm install\npnpm build\npnpm start'}</code></pre>
            <p>Then open <code>http://localhost:4700</code>. Code runs with your permissions and no sandbox, so only run code you trust.</p>
          </details>
        </div>
      </section>

      <footer className="l-foot">
        <div className="l-wrap">
          <span><img src="/logo.svg" alt="" width={18} height={18} />Heapstr</span>
          <span className="grow" />
          <a href="https://github.com/anthony-sv/Heapstr" target="_blank" rel="noreferrer">Source on GitHub</a>
          <span>MIT licence</span>
        </div>
      </footer>
    </div>
  )
}
