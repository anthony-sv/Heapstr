import { EditorView, ViewPlugin } from '@codemirror/view'
import type { ViewUpdate } from '@codemirror/view'
import { combo, countKey, onComboEnd, PAUSE, tellHit } from './combo.ts'
import { calm, look } from './look.ts'
import { sound } from './sound.ts'
import { onTheme } from './theme.ts'

// Power Mode: particles from the cursor, a count of keys in a row, and a small shake or click if you want them.
// Nothing here runs while a key is handled. The cursor is measured with the editor's own layout pass, and drawing waits for a frame.

const MOST = 1200
type Bit = { x: number; y: number; vx: number; vy: number; left: number; life: number; size: number; color: string; kind: 'spark' | 'flame' | 'glyph'; ch: string }
const bits: Bit[] = []
let canvas: HTMLCanvasElement | null = null, g: CanvasRenderingContext2D, frame = 0, last = 0, shake = 0, shaken: HTMLElement | null = null
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const HOT = ['#ffffff', '#fff2a0', '#ffc23d', '#ff7a2e', '#e23a2a']

function ready() {
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.className = 'power-fx'
    canvas.setAttribute('aria-hidden', 'true')
    g = canvas.getContext('2d')!
  }
  if (!canvas.isConnected) document.body.append(canvas)
  const d = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  g.setTransform(d, 0, 0, d, 0, 0)
}
const put = (b: Omit<Bit, 'life'>) => { if (bits.length >= MOST) bits.shift(); bits.push({ ...b, life: b.left }) }

function burst(x: number, y: number, colors: string[], ch: string, combo: number, erased: boolean) {
  const some = () => colors[Math.floor(Math.random() * colors.length)]!, ring = some()
  const p = look(), pow = (1 + Math.min(combo / 60, 2)) * p.amount
  if (erased) { for (let i = 0; i < 5 * p.amount; i++) put({ x, y, vx: rnd(-130, 130), vy: rnd(-160, 40), left: rnd(0.2, 0.45), size: rnd(2, 4), color: some(), kind: 'spark', ch: '' }) }
  else if (p.fx === 'flames') for (let i = 0; i < 5 + pow * 4; i++) put({ x: x + rnd(-5, 5), y: y + 5, vx: rnd(-26, 26), vy: rnd(-170, -50) * Math.min(2.4, pow) * 0.7, left: rnd(0.3, 0.75), size: rnd(4, 9), color: some(), kind: 'flame', ch: '' })
  else if (p.fx === 'glyphs') {
    if (ch.trim()) put({ x, y, vx: rnd(-120, 120), vy: rnd(-330, -190), left: rnd(0.7, 1.1), size: 17, color: colors[0]!, kind: 'glyph', ch })
    for (let i = 0; i < pow * 2; i++) put({ x, y, vx: rnd(-170, 170), vy: rnd(-240, -40), left: 0.4, size: 2.5, color: some(), kind: 'spark', ch: '' })
  } else {
    for (let i = 0; i < 4 + pow * 4; i++) put({ x, y, vx: rnd(-150, 150) * Math.min(3, pow), vy: rnd(-290, -60), left: rnd(0.35, 0.8), size: rnd(2, 4.5), color: some(), kind: 'spark', ch: '' })
    // Fireworks: a ring of sparks each time a word or a statement ends.
    if (p.fx === 'fireworks' && !/\w/.test(ch)) for (let i = 0, n = Math.min(90, 22 + pow * 10); i < n; i++) { const a = (i / n) * 2 * Math.PI, v = rnd(190, 240) * (0.7 + pow * 0.3); put({ x, y: y - 20, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, left: rnd(0.5, 0.9), size: 3, color: ring, kind: 'spark', ch: '' }) }
  }
  if (p.shake) shake = Math.min(9, Math.max(shake, p.shake * (0.55 + Math.min(3, pow) * 0.35)))
  if (!frame) { last = 0; frame = requestAnimationFrame(draw) }
}
/** The theme's colours for sparks, as plain colours a canvas understands. Worked out once for each theme. */
let own: { accent: string; amber: string; bad: string } | null = null
onTheme(() => { own = null })
function ours() {
  if (own) return own
  const el = document.createElement('i'), get = (n: string) => { el.style.color = `var(--${n})`; return getComputedStyle(el).color }
  document.body.append(el)
  own = { accent: get('accent'), amber: get('amber'), bad: get('bad') }
  el.remove()
  return own
}
function still() { if (shaken) { shaken.style.transform = ''; shaken = null } shake = 0 }
function draw(t: number) {
  frame = 0
  const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016
  last = t
  ready()
  g.clearRect(0, 0, innerWidth, innerHeight)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  let kept = 0
  for (const b of bits) {
    if ((b.left -= dt) <= 0) continue
    if (b.kind !== 'flame') b.vy += 780 * dt
    b.x += b.vx * dt; b.y += b.vy * dt
    const q = b.left / b.life
    g.globalAlpha = q < 0.5 ? q * 2 : 1
    if (b.kind === 'glyph') { g.fillStyle = b.color; g.font = `600 ${b.size}px ${getComputedStyle(document.documentElement).getPropertyValue('--code-font') || 'monospace'}`; g.fillText(b.ch, b.x, b.y) }
    else { const s = b.kind === 'flame' ? b.size * q : b.size; g.fillStyle = b.kind === 'flame' ? HOT[Math.min(4, Math.floor((1 - q) * 5))]! : b.color; g.fillRect(b.x - s / 2, b.y - s / 2, s, s) }
    bits[kept++] = b
  }
  bits.length = kept
  g.globalAlpha = 1
  if (shake > 0 && shaken) {
    shake *= Math.exp(-dt * 13)
    if (shake < 0.15) still()
    else shaken.style.transform = `translate3d(${rnd(-shake, shake)}px, ${rnd(-shake, shake)}px, 0)`
  }
  if (bits.length || shake) frame = requestAnimationFrame(draw)
  else canvas!.remove()
}

function click(combo: number, erased: boolean) {
  const a = sound(), t = a.currentTime, o = a.createOscillator(), v = a.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime((erased ? 150 : 260 + Math.min(combo, 120) * 2.5) * rnd(0.97, 1.03), t)
  o.frequency.exponentialRampToValueAtTime(90, t + 0.045)
  v.gain.setValueAtTime(0.09, t)
  v.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
  o.connect(v).connect(a.destination)
  o.start(t); o.stop(t + 0.06)
}

/** The count in the corner of the editor, with a line that runs out as the pause gets longer. */
class Counter {
  box = document.createElement('div')
  n = document.createElement('b')
  bar = document.createElement('i')
  constructor(host: HTMLElement) {
    this.box.className = 'combo'
    this.box.setAttribute('aria-hidden', 'true')
    this.box.append(this.n, 'combo', this.bar)
    host.append(this.box)
  }
  show(k: number) {
    this.n.textContent = String(k)
    this.box.classList.toggle('on', k > 4)
    this.box.classList.toggle('hot', k >= 50)
    for (const x of this.bar.getAnimations()) x.cancel()
    this.bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: PAUSE * 1000, fill: 'forwards' })
    if (!calm()) this.n.animate([{ transform: `scale(${1.18 + Math.min(k, 100) / 400})` }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' })
  }
  hide() { this.box.classList.remove('on', 'hot') }
}

/** Goes in the editor of a problem and of a code block. Counts keys, and shows the effects when they are on. */
export const power = () => ViewPlugin.fromClass(class {
  counter: Counter | null = null
  off: () => void
  view: EditorView
  constructor(view: EditorView) { this.view = view; this.off = onComboEnd(() => this.counter?.hide()) }
  update(u: ViewUpdate) {
    if (!u.docChanged) return
    const typed = u.transactions.some(t => t.isUserEvent('input') && !t.isUserEvent('input.paste') && !t.isUserEvent('input.drop') && !t.isUserEvent('input.format')), erased = !typed && u.transactions.some(t => t.isUserEvent('delete'))
    if (!typed && !erased) return
    const k = typed ? countKey() : combo(), head = u.state.selection.main.head, ch = u.state.sliceDoc(Math.max(0, head - 1), head)
    u.view.requestMeasure({
      key: this,
      read: v => {
        const at = v.coordsAtPos(head), node = look().power ? v.domAtPos(Math.max(0, head - 1)).node : null, el = node && (node.nodeType === 3 ? node.parentElement : node as HTMLElement)
        return at && { x: at.left, y: (at.top + at.bottom) / 2, colors: !el ? [] : erased ? [ours().bad] : [getComputedStyle(el).color, ours().accent, ours().amber] }
      },
      write: (at, v) => {
        if (typed) tellHit({ combo: k, x: at?.x ?? 0, y: at?.y ?? 0 })
        const p = look()
        if (!p.power) { this.counter?.hide(); return }
        if (typed) (this.counter ??= new Counter(v.dom.parentElement!)).show(k)
        if (p.clicks) click(k, erased)
        if (!at || calm()) return
        if (shaken && shaken !== v.dom) still()
        shaken = v.dom
        burst(at.x, at.y, at.colors, ch, k, erased)
      },
    })
  }
  destroy() { this.off(); this.counter?.box.remove(); if (shaken === this.view.dom) still() }
})
