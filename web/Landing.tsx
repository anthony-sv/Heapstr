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

/** A picture of the app, taken in the theme you are looking at. */
function Shot({ name, alt, wide }: { name: string; alt: string; wide?: boolean }) {
  const dark = useDark()
  return (
    <figure className={`l-shot${wide ? ' wide' : ''}`}>
      <img src={`/landing/${name}-${dark ? 'dark' : 'light'}.webp`} alt={alt} loading={wide ? 'eager' : 'lazy'} decoding="async" />
    </figure>
  )
}

type Picture = { name: string; label: string; alt: string }
/**
 * Several pictures in one frame, one at a time, with a tab for each below. It moves on by itself until you pick one,
 * and waits while the pointer or focus is on it. Not at all for people who ask for less motion.
 */
function Carousel({ shots }: { shots: Picture[] }) {
  const dark = useDark()
  const [at, setAt] = useState(0)
  const [chosen, setChosen] = useState(false)
  const [held, setHeld] = useState(false)
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  useEffect(() => {
    if (chosen || held || still) return
    const t = setTimeout(() => setAt(i => (i + 1) % shots.length), 5000)
    return () => clearTimeout(t)
  }, [at, chosen, held, still, shots.length])
  return (
    <div className="l-carousel" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <figure className="l-shot l-slides">
        {shots.map((s, i) => <img key={s.name} id={`slide-${s.name}`} role="tabpanel" className={i === at ? 'on' : ''} aria-hidden={i !== at} src={`/landing/${s.name}-${dark ? 'dark' : 'light'}.webp`} alt={s.alt} loading="lazy" decoding="async" />)}
      </figure>
      <div className="l-tabs" role="tablist" aria-label="Language">
        {shots.map((s, i) => <button key={s.name} role="tab" aria-selected={i === at} aria-controls={`slide-${s.name}`} className={i === at ? 'on' : ''} onClick={() => { setAt(i); setChosen(true) }}>{s.label}{i === at && !chosen && !held && !still && <i key={at} />}</button>)}
      </div>
    </div>
  )
}

type Feature = { id: string; kicker: string; title: string; text: React.ReactNode; points?: string[] } & ({ shot: string; alt: string; shots?: never } | { shots: Picture[]; shot?: never; alt?: never })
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
    shot: 'stress', alt: 'A stress test result: wrong answer on a single node worth 2, with the input, the expected answer and the output side by side',
  },
  {
    id: 'draw', kicker: 'Draw', title: 'A whiteboard that knows data structures.',
    text: <>Any test becomes an array, a graph, a tree or a grid that you can edit and draw over. The bigger structures work like the real thing: segment and Fenwick trees show which nodes a range uses, tries grow suffix links, flow networks push one path at a time, and union-find joins as you click. An array becomes a sorted set that shows where <code>lower_bound</code> lands, on its red-black tree if you like, or a hash set with the buckets GCC really uses.</>,
    points: ['Several tests side by side, each with its number', 'Arrows hold on to nodes, cells and figures, and follow them', 'Notes take Markdown and LaTeX', 'Pictures and GIFs, box selection, resizing and turning'],
    shot: 'structures', alt: 'A board with a segment tree answering a range sum with three nodes, a trie with suffix links, a flow network and a union-find',
  },
  {
    id: 'trace', kicker: 'Trace', title: 'Watch your code run, line by line.',
    text: <>Write C++, Python or C# in a block on the board and use your drawing as its input. <b>Step through</b> records the run and draws every variable after each line: arrays with their indexes, maps, queues, structs, graphs and the calls in progress.</>,
    points: ['Two pointers and sliding windows, with the window’s size and sum', 'Sets with their iterators, or as the red-black tree GCC or .NET keeps; heaps as trees, union-find as its forest, bitmasks as bits', 'A wrong guess is fixed with a comment, like // heapstr: p union-find', 'Drag the slider to go back in time', 'The same works on a failing test of your solution'],
    shots: [
      { name: 'step-python', label: 'Python', alt: 'A Python block on the board, stopped on line 6, with the array p and the variables hold, sold, rest and x drawn beside the code' },
      { name: 'step-cpp', label: 'C++', alt: 'A C++ block stopped on lower_bound: the set drawn as the red-black tree GCC built, with the iterator it on 27, and the same values in order underneath' },
      { name: 'step-csharp', label: 'C#', alt: 'A C# Dijkstra stopped on pq.Enqueue: the graph with u and v marked, the distances, and the PriorityQueue as the heap with four children to a place that .NET keeps' },
    ],
  },
  {
    id: 'reuse', kicker: 'Reuse', title: 'A library you can trust in a contest.',
    text: <>68 snippets, from a Fenwick tree to link-cut trees, general matching and polynomial multiplication. Each one is tested against a slow version of itself. <b>Insert</b> puts it above <code>main</code>, together with anything it needs.</>,
    points: ['Save your own next to them', 'Or list the files you already keep somewhere, without moving them'],
    shot: 'library', alt: 'The library beside the code: snippets grouped by topic, with one opened to show its code',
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
  { icon: 'keyboard', title: 'Your setup', text: `Your own starting code, the C++ standard and flags, font size, indent, and Vim keys. ${MOD}+K for every command.` },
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
        {answer ? <><strong>{answer.value}</strong><span>{answer.detail}</span></> : <span>{q.trim() ? 'Keep typing…' : 'Type a sum, or pick one below'}</span>}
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
  const open = <a className="l-btn primary" href={`#${LAB}`}>Open CP Lab <Icon name="chevron" size={16} /></a>
  return (
    <div className="landing">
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
        <div className="l-wrap l-hero-shot"><Shot wide name="solve" alt="A problem in Heapstr: a tree and an array on the whiteboard with notes, the C++ solution in two tabs with a timer, and the statement below" /></div>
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
              </div>
              {f.shots ? <Carousel shots={f.shots} /> : <Shot name={f.shot!} alt={f.alt!} />}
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
