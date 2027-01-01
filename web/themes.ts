import { contrast, toHex, toRgb } from './color.ts'
import type { Rgb } from './color.ts'

// Colour themes. Each is written as a few colours, and everything else Heapstr needs is worked out from them,
// moving a colour towards black or white wherever it would be hard to read.
//   ui:  background, panel, line, text, soft text, accent, text on the accent, bar, text on the bar, highlight, error
//   syn: keyword, type, name, function, string, number, symbol, comment, preprocessor

export type SceneId = 'matrix' | 'newyear' | 'halloween' | 'valentine' | 'xmas' | 'sakura'
export const GROUPS = ['Editors', 'Modern', 'High contrast', 'Retro', 'Out there', 'Hidden'] as const
export type Theme = { id: string; name: string; group: (typeof GROUPS)[number]; ui: string; syn: string; light?: boolean; /** the code font that belongs to it */ font?: string; /** backgrounds the lines of code take in turn */ rows?: string[]; scene?: SceneId; /** no colour in the code: bold and slanted letters tell words apart */ mono?: boolean; /** the code glows */ glow?: boolean; /** other words to find it by */ also?: string; /** kept out of the lists until someone searches for this */ hide?: RegExp; say?: string }
export const THEMES: Theme[] = [
  { id: 'turbo', name: 'Turbo', group: 'Retro', ui: '0a1a9a 06105f 5a6bdc ffffff b4c0ff ffe65c 1c1900 c9ccd3 0b0d18 ffe65c d3261b', syn: 'ffffff 5ff0ff ffe65c 8dffb8 ffa6cf ffb878 ffecc4 9fb0f5 8dffb8' },
  { id: 'onedark', name: 'One Dark', group: 'Editors', ui: '282c34 21252b 3e4451 dfe3ea 929aa8 61afef 10202f 21252b c8ced8 e5c07b be3a45', syn: 'c678dd e5c07b e58088 61afef 98c379 d19a66 d5dae3 7f8796 c678dd' },
  { id: 'onedarker', name: 'One Dark Darker Vivid', group: 'Editors', ui: '14161a 1c1f25 353b45 e6eaf0 959dab 52adff 04182b 0f1114 ccd3de ffcb6b c4323e', syn: 'd55fde ffcb6b f0596f 52adff 8fd975 f0a052 dfe4ec 747e8f 2bc8d4', also: 'atom pro black night' },
  { id: 'vscode', name: 'VS Code Dark+', group: 'Editors', ui: '1e1e1e 252526 3c3c3c e8e8e8 949494 2489db 061622 323233 dddddd dcdcaa c4302b', syn: '569cd6 4ec9b0 9cdcfe dcdcaa ce9178 b5cea8 d4d4d4 6a9955 c586c0' },
  { id: 'vs', name: 'Visual Studio Dark', group: 'Editors', ui: '1f1f1f 2b2b2b 454545 f1f1f1 989898 9d8cf5 17122e 2b2536 e6e0ff d8b4ff c4302b', syn: '569cd6 4ec9b0 dadada dcdcaa d69d85 b5cea8 b4b4b4 57a64a beb7ff' },
  { id: 'vslight', name: 'Visual Studio Light', group: 'Editors', ui: 'ffffff f4f4f8 cccedb 1e1e1e 6b6f7b 5c4bc4 ffffff 5c2d91 ffffff 5c2d91 c42b1c', syn: '0000ff 217a94 1f377f 74531f a31515 098658 1e1e1e 007000 7d5b00', light: true },
  { id: 'clion', name: 'CLion', group: 'Editors', ui: '1e1f22 2b2d30 43454a dfe1e5 969ba5 5b90f7 07152e 2b2d30 dfe1e5 cf8e6d c9423f', syn: 'cf8e6d b5b6e3 bcbec4 56a8f5 6aab73 2aacb8 d5d7dc 7a7e85 b3ae60' },
  { id: 'darcula', name: 'Darcula', group: 'Editors', ui: '2b2b2b 35383a 555759 d6dde5 a4a9af 6d9cdf 0b1626 3c3f41 d0d0d0 ffc66d c43e3c', syn: 'd9843f b5b6e3 a9b7c6 ffc66d 7fa066 7da4c9 cdd5dd 808080 bbb529' },
  { id: 'github', name: 'GitHub Light', group: 'Editors', ui: 'ffffff f6f8fa d1d9e0 1f2328 656d76 0969da ffffff f6f8fa 1f2328 bc4c00 cf222e', syn: 'cf222e 953800 1f2328 8250df 0a3069 0550ae 24292f 59636e 116329', light: true },
  { id: 'tokyo', name: 'Tokyo Night', group: 'Modern', ui: '1a1b26 24283b 3b4261 d5dcfa 8f97bf 7aa2f7 0c1326 16161e c0caf5 ff9e64 c53b53', syn: 'bb9af7 2ac3de c0caf5 7aa2f7 9ece6a ff9e64 89ddff 737aa2 7dcfff' },
  { id: 'mocha', name: 'Catppuccin Mocha', group: 'Modern', ui: '1e1e2e 292a3c 45475a cdd6f4 9197b3 cba6f7 1e1230 181825 cdd6f4 f9e2af c4365c', syn: 'cba6f7 f9e2af cdd6f4 89b4fa a6e3a1 fab387 94e2d5 7f849c f5c2e7' },
  { id: 'rose', name: 'Rosé Pine', group: 'Modern', ui: '191724 26233a 403d52 e0def4 908caa ebbcba 2a1718 1f1d2e e0def4 f6c177 b4405f', syn: 'c4a7e7 9ccfd8 e0def4 ebbcba f6c177 ea9a97 a9a5c4 7c7896 3e8fb0' },
  { id: 'dracula', name: 'Dracula', group: 'Modern', ui: '282a36 343746 535770 f8f8f2 9aa3c4 bd93f9 1a1030 21222c f8f8f2 50fa7b cf3b3b', syn: 'ff79c6 8be9fd f8f8f2 50fa7b f1fa8c bd93f9 e6e6e0 8290c0 ff79c6' },
  { id: 'gruvbox', name: 'Gruvbox', group: 'Modern', ui: '282828 3c3836 5a524c ebdbb2 b2a594 fabd2f 2a1f00 1d2021 ebdbb2 fe8019 c2281d', syn: 'fb5a49 fabd2f ebdbb2 b8bb26 8ec07c d3869b dcc9a0 928374 8ec07c' },
  { id: 'material', name: 'Material', group: 'Modern', ui: '263238 2f3d44 465a64 eeffff a7bcc6 80cbc4 0b2623 1e282d eeffff ffcb6b c23b3b', syn: 'c792ea ffcb6b eeffff 82aaff c3e88d f78c6c 89ddff 8199a5 89ddff', also: 'material design google oceanic' },
  { id: 'nord', name: 'Nord', group: 'Modern', ui: '2e3440 3b4252 566178 eceff4 aeb8c9 88c0d0 14232b 292e39 e5e9f0 ebcb8b b0434e', syn: '81a1c1 8fbcbb d8dee9 88c0d0 a3be8c c79bc0 eceff4 8791a5 ebcb8b' },
  { id: 'monokai', name: 'Monokai', group: 'Modern', ui: '272822 34352d 57584c f8f8f2 a6a490 a6e22e 172200 1e1f1a f8f8f2 fd971f c4265e', syn: 'ff4f8b 66d9ef f8f8f2 a6e22e e6db74 ae81ff dddcd2 88846f ff4f8b' },
  { id: 'solar', name: 'Solarized Light', group: 'Modern', ui: 'fdf6e3 eee8d5 d3cbb7 073642 55686e 1f76b5 ffffff eee8d5 073642 cb4b16 c9302c', syn: '637000 876100 4a5f67 1c6ca6 1a736d b52c72 3f535a 657b83 b8420f', light: true },
  { id: 'synthwave', name: "Synthwave '84", group: 'Out there', ui: '262335 1b1730 5a4a86 ffffff a49bcb ff7edb 32061f 1b1730 ffffff fede5d d02c50', syn: 'fede5d ff7edb f3d9ff 36f9f6 ff9b5e f97e72 e8e4ff 848bbd 72f1b8' },
  { id: 'hcdark', name: 'High Contrast Dark', group: 'High contrast', ui: '000000 0c0c0c 6fc3df ffffff d6d6d6 ffd500 000000 000000 ffffff ffd500 b00020', syn: '6db3ff 4ee6c5 ffffff ffee8c ffa98a c3f5a5 ffffff 9ad67f ff9df5', also: 'accessibility a11y black oled' },
  { id: 'hclight', name: 'High Contrast Light', group: 'High contrast', ui: 'ffffff f4f4f4 292929 000000 333333 0f4a85 ffffff ffffff 000000 7a3e00 a80016', syn: '0f4a85 005a50 000000 5e2cbc 8f1010 0a5a1e 000000 3f4a3f 8a0a6a', light: true, also: 'accessibility a11y white' },
  { id: 'hcyellow', name: 'Yellow on Black', group: 'High contrast', ui: '000000 111100 b3a100 ffff66 e0d84a ffff00 000000 000000 ffff66 00ffff b00020', syn: 'ffffff 7dffff ffff66 ffd23d 9dff9d ffb3ff ffff66 c9c077 7dffff', also: 'accessibility a11y low vision' },
  { id: 'mac', name: 'Macintosh', group: 'Retro', ui: 'ffffff f2f2f2 000000 000000 4a4a4a 000000 ffffff ffffff 000000 5a5a5a 000000', syn: '000000 000000 000000 000000 000000 000000 000000 555555 000000', light: true, mono: true, font: 'VT323', also: 'apple 1984 black and white monochrome 1-bit system' },
  { id: 'vt100', name: 'VT100', group: 'Retro', ui: '000000 121212 6a6a6a f4f4f4 a8a8a8 ffffff 000000 000000 f4f4f4 c8c8c8 5a5a5a', syn: 'ffffff cfcfcf cfcfcf cfcfcf cfcfcf cfcfcf cfcfcf 8f8f8f ffffff', mono: true, font: 'VT323', also: 'black and white monochrome terminal dec' },
  { id: 'neon', name: 'Neon', group: 'Out there', ui: '09070f 15111f 3b2a5c f3f0ff a096c4 00e5ff 001a1f 0c0a14 f3f0ff ff2bd6 c2185b', syn: 'ff3ddb 00e5ff f3f0ff fff04d 4dff7a ff9340 b7a8ff 857aad ff3ddb', glow: true, also: 'cyberpunk glow pink cyan' },
  { id: 'phosphor', name: 'Phosphor terminal', group: 'Retro', ui: '04140a 08220f 1c6b34 7dffa0 3aa65c 7dffa0 02180a 04140a 7dffa0 d8ffe2 8f2a1a', syn: 'd8ffe2 7dffa0 7dffa0 b5ffc8 a4ffbb 9dffb6 7dffa0 3aa65c d8ffe2', font: 'VT323' },
  { id: 'gameboy', name: 'Game Boy', group: 'Retro', ui: '0f380f 184618 4d7a1f e3f58a 9bbc0f e3f58a 0f380f 9bbc0f 0f380f e3f58a 7a2a12', syn: 'e3f58a e3f58a e3f58a e3f58a e3f58a e3f58a e3f58a 9bbc0f e3f58a', font: 'Press Start 2P' },
  { id: 'matrix', name: 'Matrix', group: 'Out there', ui: '010a05 04160b 0f5c2b d6ffe0 45b568 00e05a 001a08 020d06 a6ffbf eaffef b3202a', syn: 'f0fff4 5cffa8 4dff85 b8ff6a 4dffd8 dcff5a 8cf7a6 2f8f50 a8ffe0', also: 'neo red pill rain rabbit', scene: 'matrix' },
  { id: 'newyear', name: 'New Year', group: 'Out there', ui: '070a18 11172e 37446f eef2ff 9aa5c4 ffcf5a 261a00 0a0e1f eef2ff 8fc7ff c2281d', syn: 'ffcf5a 8fc7ff eef2ff ffe59a 8fe3b8 ff9fb0 bcc6e2 8390b5 ffcf5a', also: 'new years eve fireworks countdown midnight holiday', scene: 'newyear' },
  { id: 'halloween', name: 'Halloween', group: 'Out there', ui: '0d0812 1a1124 4a2f66 f6ecff a892bd ff8a1f 2a1200 120b19 f6ecff b6f04a c2281d', syn: 'ff9d3d c79bff f0e6ff b6f04a ffd257 ff9b8a cbb8dc 9480a8 ff9d3d', also: 'spooky pumpkin bats moon holiday', scene: 'halloween' },
  { id: 'valentine', name: 'Valentine', group: 'Out there', ui: '16080e 260f19 6b2a41 ffeaf0 c995a6 ff7a9c 33000f 1d0b13 ffeaf0 ffc2a1 c2281d', syn: 'ff7a9c ffb0c8 ffeaf0 ff9fd8 ffc79a ffd9a0 e6bcc9 b07d8e ff7a9c', also: 'valentines love hearts heartbeat holiday', scene: 'valentine' },
  { id: 'xmas', name: 'Christmas', group: 'Out there', ui: '060a08 101a14 2c5a43 eef4ea 8fb5a0 ffd257 241a00 0b130f eef4ea ff8a4c c2281d', syn: 'ff8a4c ffd257 eef4ea 2fd394 ffd98a ffb3a1 9fdcc0 6c9a82 ff8a4c', also: 'xmas holiday snow lights', scene: 'xmas' },
  { id: 'sakura', name: 'Sakura', group: 'Out there', ui: 'fff7f9 fdeaf0 eec3d1 43262f 84606c c43a69 ffffff fbdfe8 43262f a8325c c0283c', syn: 'b8316a 7a4bab 43262f 9a4a12 3f7030 a34a5e 5c3d48 8c6d78 2f6f86', light: true, also: 'cherry blossom petals spring japan pink hanami', scene: 'sakura' },
  { id: 'sakuranight', name: 'Sakura Night', group: 'Out there', ui: '17131f 221c2d 4a3b58 f7ebf2 ab9ab0 ffa9c6 330f1f 120e19 f7ebf2 ffd3a3 c22f50', syn: 'ff9dbf c9b0ff f7ebf2 ffc9a3 a9d8a0 ffb3a8 dccbd8 8d7d98 9fd0e0', also: 'cherry blossom petals spring japan pink yozakura dark', scene: 'sakura' },
  { id: 'godbolt', name: 'Compiler Explorer', group: 'Out there', ui: 'ffffff f3f5f7 c5cdd5 1c2733 52616f 3b7a1a ffffff 2f3a45 ffffff 2f7000 c42b1c', syn: '0000c8 0b6a7d 1c2733 6f4210 a31515 09704a 1c2733 4a6a4a 7a4a00', light: true, rows: ['fff3b8', 'd9f2c4', 'cfe6fb', 'fbd9d3', 'e6dafa', 'cdf0ea', 'fde2c2'] },
  { id: 'greenbar', name: 'Line printer', group: 'Retro', ui: 'fbfdf6 eef5e6 a9c79a 22261f 5c6656 2c6b2f ffffff dfeed3 22261f 2c6b2f b3261e', syn: '22261f 22261f 22261f 22261f 22261f 22261f 22261f 5c6656 22261f', light: true, rows: ['fbfdf6', 'fbfdf6', 'dcefd0', 'dcefd0'] },
  { id: 'coredump', name: 'Core dump', group: 'Out there', ui: '0b0000 1f0505 6a1a1a ffd9d4 c0716a ff5140 1d0000 2a0606 ffd9d4 ff5140 8c1010', syn: 'ff7a6b ffb3a8 ffd9d4 ff9d5c ffc9a0 ffe08a ffb0a5 a05a55 ff5140' },
  { id: 'rust', name: 'Rust', group: 'Hidden', ui: '1f1410 2c1d17 5e3d2f ffe6d9 b59282 f2744a 260b00 2c1d17 ffe6d9 f7a072 b3261e', syn: 'f2744a f7c27a ffe6d9 ffb08a c9c58a e8a0a0 e5c9bb 94776a f7a072', hide: /^rust$/, say: 'Unlocked Rust. The borrow checker approves. Your coworkers may not.' },
  { id: 'hotdog', name: 'Hot Dog Stand', group: 'Hidden', ui: 'd40000 a80000 ffff00 ffffff ffff66 ffff00 000000 ffff00 000000 ffff00 000000', syn: 'ffffff ffff00 ffffff ffff00 ffffff ffff00 ffffff ffd0d0 ffff00', hide: /^(hot ?dog( stand)?|windows 3\.1)$/, say: 'Unlocked Hot Dog Stand. Windows 3.1 sends its regards.' },
  { id: 'ub', name: 'Undefined behavior', group: 'Hidden', ui: '14141c 20202c 474760 f2f2ff 9a9ab8 b7ff4a 142000 1a1a24 f2f2ff ff6ad5 c4265e', syn: 'ff6ad5 5ce1ff f2f2ff b7ff4a ffd35c ff9b5e c9b6ff 8a8aaa 6affc1', hide: /^(ub|undefined( behaviou?r)?|nasal demons)$/, say: 'Unlocked Undefined behavior. Colours are now unspecified on every test.' },
]
export const themeById = (id: string | null | undefined) => THEMES.find(t => t.id === id)
export const hexes = (s: string) => s.split(' ').map(c => '#' + c)

const mix = (a: string, b: string, t: number) => { const x = toRgb(a), y = toRgb(b); return toHex(x.map((v, i) => v + (y[i]! - v) * t) as Rgb) }
const fade = (hex: string, t: number) => hex + Math.round(t * 255).toString(16).padStart(2, '0')
/** How far text stands out from what it is on: enough for everybody, and more in the high contrast themes. */
export const AA = 4.5, AAA = 7
export const leastOf = (t: Theme) => (t.group === 'High contrast' ? AAA : AA)
const worst = (c: string, on: string[]) => Math.min(...on.map(b => contrast(c, b)))
/** The colour, or the nearest shade towards `to` (then black or white) that can be read on all of these. */
export function readable(c: string, on: string[], to: string, least = AA): string {
  for (const end of [to, ...['#ffffff', '#000000'].sort((a, b) => worst(b, on) - worst(a, on))]) {
    for (let t = 0; t <= 1.001; t += 0.05) { const m = mix(c, end, Math.min(1, t)); if (worst(m, on) >= least) return m }
  }
  return worst('#ffffff', on) > worst('#000000', on) ? '#ffffff' : '#000000'
}
const shade = readable
/** A background tinted with a colour, as strongly as the text on it allows. */
function tintFor(bg: string, c: string, t: number, text: string, least: number): string {
  for (let k = t; k > 0; k -= 0.02) { const m = mix(bg, c, k); if (contrast(text, m) >= least) return m }
  return bg
}

const apart = (a: string, b: string) => { const x = toRgb(a), y = toRgb(b), r = (x[0] + y[0]) / 2; return Math.sqrt((2 + r / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - r) / 256) * (x[2] - y[2]) ** 2) }
const HUES = ['#ffc64d', '#e58af0', '#5eb0ff', '#7fdc8f', '#ff9d6b', '#56d6dc'], DARK_HUES = ['#9a5b00', '#a32bb0', '#0f62c4', '#1b7030', '#b3400c', '#0a7280']
/** Six colours for nested brackets: the theme's own as far as they can be told apart, then others. Themes without colour stay without. */
function pairs(own: string[], avoid: string[], { mono, light }: Theme, code: (c: string) => string): string[] {
  if (mono) return Array(6).fill(own[0]!)
  const pool = [...own.map(c => [c, 1] as const), ...(light ? DARK_HUES : HUES).map(c => [code(c), 0.8] as const)], out: string[] = []
  while (out.length < 6) {
    const far = ([c, k]: readonly [string, number]) => k * Math.min(...[...avoid, ...out].map(o => apart(c, o)))
    out.push(pool.reduce((a, b) => (far(b) > far(a) ? b : a))[0])
  }
  return out
}

/** Every colour in styles.css, for one theme. */
export function colorsOf(t: Theme, syn = hexes(t.syn)): Record<string, string> {
  const least = leastOf(t), readable = (c: string, on: string[], to: string) => shade(c, on, to, least), tint = (b: string, c: string, k: number, x: string) => tintFor(b, c, k, x, least)
  const [bg, panel, line, text, soft, acc, onAcc, , , pop] = hexes(t.ui) as [string, string, string, string, string, string, string, string, string, string]
  const deep = t.light ? mix(bg, '#000000', 0.035) : mix(bg, '#000000', 0.28), board = t.light ? bg : mix(bg, '#000000', 0.12)
  const raised = contrast(text, panel) >= 5 ? panel : mix(bg, text, 0.08), all = [bg, deep, board, raised]
  const good = readable(t.light ? '#0b7446' : '#4fd69c', all, text), bad = readable(t.light ? '#bf2438' : '#ff7a86', all, text)
  const accent = readable(acc, all, text), amber = readable(pop, all, text), muted = readable(soft, all, text), faint = readable(mix(soft, bg, 0.12), all, text)
  const cell = mix(board, raised, 0.6), mark = tint(bg, pop, 0.3, text), within = tint(bg, acc, 0.3, text), node = tint(bg, acc, 0.16, text), now = tint(bg, acc, 0.24, text), warn = tint(bg, pop, 0.2, text)
  const wall = mix(bg, soft, least > AA && !t.light ? 0.35 : 0.5), rows = (t.rows ?? []).map(c => '#' + c), code = (c: string) => readable(c, [bg, board, ...rows], text)
  const onAccent = contrast(onAcc, acc) >= least ? onAcc : readable(onAcc, [acc], '#000000')
  const [keyword, type, name, fn, string, number, symbol, comment, meta] = syn.map(code) as [string, string, string, string, string, string, string, string, string]
  const pair = pairs([amber, accent, keyword, fn, type, string, number, meta], [text, bad, comment], t, code)
  return {
    ink: deep, board, panel: bg, raised, line, 'line-strong': mix(line, text, 0.25), text, muted, faint,
    accent, 'accent-deep': acc, 'accent-hover': [0.14, 0.08, 0].map(k => mix(acc, onAccent === '#000000' || contrast(onAccent, '#000000') < contrast(onAccent, '#ffffff') ? '#ffffff' : '#000000', k)).find(c => contrast(onAccent, c) >= least) ?? acc, 'on-accent': onAccent,
    amber, 'amber-fill': pop, 'on-amber': readable(mix(pop, '#000000', 0.85), [pop], '#000000'), good, bad, 'bad-tint': fade(bad, 0.18),
    hover: fade(acc, 0.16), glow: fade(acc, 0.5), shadow: t.light ? 'rgb(0 0 0 / 18%)' : 'rgb(0 0 0 / 50%)', scrim: t.light ? 'rgb(0 0 0 / 35%)' : 'rgb(0 0 0 / 60%)', dots: mix(board, line, 0.6),
    cell, 'cell-line': mix(line, soft, 0.4), 'cell-line-on': mix(line, acc, 0.65), mark, 'on-mark': readable(pop, [mark], text), within, wall, 'on-wall': readable(text, [wall], '#ffffff'),
    edge: mix(bg, soft, 0.75), node, 'node-line': mix(acc, bg, 0.2), now, head: mix(deep, raised, 0.6), 'head-button': raised, 'head-line': mix(line, soft, 0.45),
    thumb: raised, 'thumb-line': line, 'thumb-text': muted, 'thumb-cell': bg, 'thumb-cell-line': mix(line, soft, 0.5), 'warn-bg': warn, 'warn-line': mix(warn, pop, 0.4), ask: readable(pop, [warn, bg], text),
    'code-keyword': keyword, 'code-type': type, 'code-name': name, 'code-function': fn, 'code-string': string, 'code-number': number, 'code-symbol': symbol, 'code-comment': comment, 'code-meta': meta,
    ...Object.fromEntries(pair.map((c, i) => [`pair-${i + 1}`, c])),
    'code-select': fade(acc, 0.28), 'code-line': fade(text, 0.05),
    'pen-0': text, 'pen-1': accent, 'pen-2': amber, 'pen-3': good, 'pen-4': bad,
    glass: fade(raised, 0.6), 'glass-solid': fade(raised, 0.92), folder: fade(mix(raised, acc, 0.25), 0.5),
  }
}
export const cssOf = (c: Record<string, string>) => Object.entries(c).map(([k, v]) => `--${k}:${v}`).join(';')
