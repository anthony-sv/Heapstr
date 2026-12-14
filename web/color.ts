export type Rgb = [number, number, number]
/** hue 0-360, saturation and value 0-1 */
export type Hsv = [number, number, number]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Accepts #abc, #aabbcc, with or without the #. Returns a full lowercase hex, or null. */
export function parseHex(s: string): string | null {
  const t = s.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(t)) return '#' + [...t].map(c => c + c).join('')
  return /^[0-9a-f]{6}$/.test(t) ? '#' + t : null
}
export const toRgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
export const toHex = (c: Rgb) => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')

export function toHsv([r, g, b]: Rgb): Hsv {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, max ? d / max : 0, max / 255]
}
export function fromHsv([h, s, v]: Hsv): Rgb {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) }
  return [f(5), f(3), f(1)]
}

const light = (c: Rgb) => { const [r, g, b] = c.map(v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb; return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string) => { const x = light(toRgb(a)), y = light(toRgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

const ENOUGH = 1.6
/** The colour itself, or the nearest shade of it that can be seen on this background. */
export function visibleOn(hex: string, background: string): string {
  if (contrast(hex, background) >= ENOUGH) return hex
  const target = light(toRgb(background)) > 0.5 ? 0 : 255
  for (let t = 0.05; t < 1; t += 0.05) {
    const c = toHex(toRgb(hex).map(v => v + (target - v) * t) as Rgb)
    if (contrast(c, background) >= ENOUGH) return c
  }
  return target ? '#ffffff' : '#000000'
}
