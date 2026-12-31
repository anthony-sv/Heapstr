import { onComboEnd, onHit } from './combo.ts'
import { calm, look, onLook } from './look.ts'
import { rain } from './rain.ts'
import type { Rain } from './rain.ts'
import { currentTheme, onTheme } from './theme.ts'
import type { SceneId } from './themes.ts'

// The moving backgrounds of some themes, on one canvas behind the page. They show on the home page and faintly behind
// the code. Typing drives them: more snow, a fuller moon, more fireworks. They stop while the tab is hidden, and
// are a still picture when the system asks for less movement.

type Flake = { x: number; y: number; r: number; p: number }
const flakes: Flake[] = Array.from({ length: 120 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() ** 2 * 2.4, p: Math.random() * 9 }))
type Draw = (g: CanvasRenderingContext2D, W: number, H: number, t: number, dt: number, heat: number) => void

const glow = (g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) => {
  const h = g.createRadialGradient(x, y, 0, x, y, r)
  h.addColorStop(0, color); h.addColorStop(1, color + '00')
  g.globalAlpha = alpha; g.fillStyle = h; g.fillRect(x - r, y - r, r * 2, r * 2)
}

/* Snow that lies: one height for every few pixels along the bottom, and what is too steep slides to the side. */
const STEP = 4
let drift: Float32Array = new Float32Array(0)
function lie(x: number, much: number) {
  let i = Math.max(0, Math.min(drift.length - 1, Math.floor(x / STEP)))
  for (let k = 0; k < 12; k++) {
    const l = i > 0 ? drift[i - 1]! : Infinity, r = i < drift.length - 1 ? drift[i + 1]! : Infinity
    if (drift[i]! - Math.min(l, r) < 2) break
    i += l < r ? -1 : 1
  }
  if (drift[i]! < 46) drift[i]! += much
}
const snow: Draw = (g, W, H, t, dt, heat) => {
  const n = Math.ceil(W / STEP) + 1
  if (drift.length !== n) drift = Float32Array.from({ length: n }, (_, i) => 9 + 4 * Math.sin(i * 0.05) + 3 * Math.sin(i * 0.017 + 2))
  g.fillStyle = '#eaf5f0'
  for (const f of flakes) {
    f.y += dt * (0.02 + f.r * 0.022) * (1 + heat * 1.6)
    const x = (f.x + Math.sin(t * 0.5 + f.p) * 0.012) * W, floor = H - (drift[Math.max(0, Math.min(n - 1, Math.floor(x / STEP)))] ?? 0)
    if (f.y * H > floor) { lie(x, f.r * 1.3); f.y = -0.02; f.x = Math.random() }
    g.globalAlpha = 0.25 + f.r * 0.2
    g.beginPath(); g.arc(x, f.y * H, f.r, 0, 7); g.fill()
  }
  // It melts slowly, so it never climbs over anything.
  for (let i = 0; i < n; i++) if (drift[i]! > 7) drift[i]! -= dt * 0.05 * (drift[i]! / 12)
  g.globalAlpha = 0.9
  g.beginPath(); g.moveTo(0, H)
  drift.forEach((h, i) => g.lineTo(i * STEP, H - h))
  g.lineTo(W, H); g.fill()
}

const BAT = [['#.......#', '##.#.#.##', '#########', '.##.#.##.', '....#....'], ['...#.#...', '..#####..', '####.####', '##.....##', '#.......#']]
let moon = 0.35
const halloween: Draw = (g, W, H, t, dt, heat) => {
  moon += ((0.35 + heat * 0.6) - moon) * (1 - Math.exp(-dt * 1.4))
  const r = Math.min(W, H) * 0.16, x = W * 0.66, y = H * (1.02 - moon * 0.8), hot = Math.max(0, Math.min(1, (moon - 0.7) * 4))
  glow(g, x, y, r * 2.6, hot > 0.5 ? '#ff7a1f' : '#c98a4a', 0.16 + hot * 0.16)
  g.globalAlpha = 0.4 + hot * 0.2; g.fillStyle = hot > 0.5 ? '#e8742a' : '#b98a5e'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
  g.globalAlpha = 0.16; g.fillStyle = '#3a1c10'
  for (const [a, b, k] of [[-0.35, -0.3, 0.22], [0.3, 0.1, 0.28], [-0.1, 0.45, 0.16], [0.45, -0.45, 0.12], [-0.55, 0.2, 0.1]] as const) { g.beginPath(); g.arc(x + a * r, y + b * r, k * r, 0, 7); g.fill() }
  const n = 9 + Math.round(heat * 32)
  for (let i = 0; i < n; i++) {
    const f = flakes[i]!, s = 1.3 + f.r * 0.8, row = BAT[Math.sin(t * (9 + f.r * 2) + f.p) > 0 ? 1 : 0]!
    f.x += dt * (0.02 + f.r * 0.016) * (1 + heat) * (i % 2 ? 1 : -1)
    if (f.x > 1.06) f.x = -0.06
    if (f.x < -0.06) f.x = 1.06
    const bx = f.x * W, by = ((f.y % 1) * 0.86 + 0.05 + Math.sin(t * (1 + f.r * 0.4) + f.p) * 0.035) * H
    g.globalAlpha = 0.75; g.fillStyle = i % 6 ? '#7d5cab' : '#a4662c'
    row.forEach((l, a) => [...l].forEach((c, b) => { if (c === '#') g.fillRect(bx + (b - 4.5) * s, by + (a - 2.5) * s, s + 0.4, s + 0.4) }))
  }
  const fog = g.createLinearGradient(0, H * 0.8, 0, H)
  fog.addColorStop(0, '#5a3a8600'); fog.addColorStop(1, '#5a3a86')
  g.globalAlpha = 0.3 + 0.06 * Math.sin(t * 0.5); g.fillStyle = fog; g.fillRect(0, H * 0.8, W, H * 0.2)
}

const heart = (g: CanvasRenderingContext2D, x: number, y: number, s: number) => { g.beginPath(); g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.9, y - s * 0.25, x - s * 0.95, y - s * 1.35, x, y - s * 0.4); g.bezierCurveTo(x + s * 0.95, y - s * 1.35, x + s * 1.9, y - s * 0.25, x, y + s); g.fill() }
const hearts: Draw = (g, W, H, t, dt, heat) => {
  for (let i = 0; i < 20 + Math.round(heat * 80); i++) {
    const f = flakes[i]!
    f.y -= dt * (0.014 + f.r * 0.02) * (1 + heat * 1.6)
    if (f.y < -0.05) { f.y = 1.05; f.x = Math.random() }
    g.globalAlpha = 0.24 + heat * 0.3; g.fillStyle = i % 3 ? '#e0446e' : '#ff9fd8'
    heart(g, (f.x + Math.sin(t * 0.6 + f.p) * 0.014) * W, f.y * H, 3 + f.r * 3.6)
  }
}

const SPARKS = [['#ffcf5a', '#fff1c4'], ['#ff5d6c', '#ffd0d6'], ['#5db8ff', '#d8efff'], ['#5fe3a1', '#d6ffe9'], ['#c98bff', '#f0deff'], ['#ff9f45', '#ffe6c8']]
type Shot = { x: number; y: number; at: number; size: number; n: number }
let shots: Shot[] = [], lastShot = -9, shotCount = 0
const launch = (t: number, size: number) => { shots.push({ x: 0.06 + Math.random() * 0.88, y: 0.1 + Math.random() * 0.4, at: t + 0.7, size, n: shotCount++ }); if (shots.length > 26) shots.shift() }
const midnight: Draw = (g, W, H, t, _dt, heat) => {
  g.fillStyle = '#dfe8ff'
  for (const f of flakes) { g.globalAlpha = 0.15 + 0.35 * Math.max(0, Math.sin(t * (0.4 + f.r * 0.2) + f.p * 3)); g.fillRect(f.x * W, (f.y % 1) * H * 0.8, f.r, f.r) }
  if (t < lastShot) { lastShot = t; shots = [] }
  if (t - lastShot > 3.4 - heat * 3) { lastShot = t; launch(t, 80 + heat * 50) }
  shots = shots.filter(s => t - s.at < 2)
  for (const s of shots) {
    const q = t - s.at, [color, hot] = SPARKS[s.n % 6]!, x = s.x * W, y = s.y * H, n = s.n % 3 ? 44 : 60
    if (q < 0) { const k = -q / 0.7; g.globalAlpha = 0.8; g.fillStyle = hot!; g.fillRect(x - 1, y + k * k * s.size * 3.4, 2, s.size * 0.16 * k + 3); continue }
    if (q < 0.4) glow(g, x, y, s.size * 1.1, color!, 0.3 * (1 - q / 0.4))
    const out = 1 - Math.exp(-q * 2.7), tail = 1 - Math.exp(-Math.max(0, q - 0.09) * 2.7)
    g.lineWidth = 1.7; g.lineCap = 'round'; g.globalAlpha = (1 - q / 2) ** 1.4
    for (let k = 0; k < 2; k++) {
      g.strokeStyle = k ? hot! : color!; g.beginPath()
      for (let i = k; i < n; i += 2) { const a = (i / n) * 2 * Math.PI + s.n, v = s.size * (s.n % 3 ? 0.5 + 0.5 * ((i * 0.618 + s.n * 0.3) % 1) : i % 2 ? 1 : 0.55), cx = Math.cos(a) * v, cy = Math.sin(a) * v; g.moveTo(x + cx * tail, y + cy * tail + s.size * 0.2 * q * q); g.lineTo(x + cx * out, y + cy * out + s.size * 0.21 * q * q) }
      g.stroke()
    }
  }
  for (let x = 0, i = 0; x < W; i++) {
    const w = 26 + (i * 37) % 30, h = 26 + (i * 53) % 74 + (i % 9 === 4 ? 44 : 0)
    g.globalAlpha = 1; g.fillStyle = '#0a0f20'; g.fillRect(x, H - h, w, h)
    g.globalAlpha = 0.35 + heat * 0.25; g.fillStyle = '#ffcf7a'
    for (let a = 0; a < w / 8 - 1; a++) for (let b = 0; b < h / 10 - 1; b++) if ((a * 7 + b * 13 + i * 5) % 4 === 0) g.fillRect(x + a * 8 + 5, H - h + b * 10 + 6, 3, 4)
    x += w + 2
  }
}
const DRAW: Record<Exclude<SceneId, 'matrix'>, Draw> = { xmas: snow, halloween, valentine: hearts, newyear: midnight }

let canvas: HTMLCanvasElement | null = null, shown: SceneId | null = null, drops: Rain | null = null, frame = 0, last = 0, clock = 0, heat = 0, heatTo = 0
function paint(dt: number) {
  const level = look().scene === 'dim' ? 0.45 : 1
  clock += dt
  heat += (heatTo - heat) * (1 - Math.exp(-dt * 2.2))
  if (drops) {
    // Darker behind the code, so it stays easy to read.
    const r = document.querySelector('.right')?.getBoundingClientRect()
    return drops.frame(dt, level, r ? [r.left + r.width / 2, r.top + r.height / 2, r.width / 2, r.height / 2] : [0, 0, 0, 0])
  }
  if (!canvas || !shown || shown === 'matrix') return
  const g = canvas.getContext('2d')!, d = Math.min(1.5, devicePixelRatio || 1), W = innerWidth, H = innerHeight
  if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d) }
  g.setTransform(d, 0, 0, d, 0, 0)
  g.clearRect(0, 0, W, H)
  DRAW[shown](g, W, H, clock, dt, heat)
  g.globalAlpha = 1
}
function loop(t: number) {
  frame = 0
  if (!canvas || document.hidden) return
  // 30 pictures a second are plenty for what moves this slowly, and leave the computer to your code.
  if (t - last >= 31) { const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.016; last = t; paint(dt) }
  frame = requestAnimationFrame(loop)
}
const go = () => { if (canvas && !frame && !document.hidden) { if (calm()) { paint(0); return } last = 0; frame = requestAnimationFrame(loop) } }

function sync() {
  const want = look().scene === 'off' ? null : currentTheme()?.scene ?? null
  if (want !== shown) {
    cancelAnimationFrame(frame); frame = 0
    drops?.end(); drops = null
    canvas?.remove(); canvas = null
    shown = want
    if (want) {
      canvas = document.createElement('canvas')
      canvas.className = 'scene'
      canvas.setAttribute('aria-hidden', 'true')
      document.body.prepend(canvas)
      if (want === 'matrix' && !(drops = rain(canvas))) { canvas.remove(); canvas = null; shown = null }
      clock = 5; heat = heatTo = 0; shots = []; lastShot = 0
    }
  }
  if (shown) document.documentElement.dataset.scene = shown
  else delete document.documentElement.dataset.scene
  if (canvas) canvas.style.opacity = look().scene === 'dim' && !drops ? '0.45' : ''
  go()
}
export function startScenes() {
  sync()
  onTheme(sync); onLook(sync)
  onHit(h => { heatTo = Math.min(1, h.combo / 80); drops?.hit(h.x, h.y, h.combo) })
  onComboEnd(() => { heatTo = 0; drops?.hit(0, 0, 0) })
  document.addEventListener('visibilitychange', go)
  addEventListener('resize', () => { if (calm() && canvas) paint(0) })
}
