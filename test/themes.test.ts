import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contrast, parseHex, toRgb } from '../web/color.ts'
import { colorsOf, hexes, leastOf, readable, themeById, THEMES } from '../web/themes.ts'

const PAIRS = [1, 2, 3, 4, 5, 6].map(k => `pair-${k}`)
const CODE = ['keyword', 'type', 'name', 'function', 'string', 'number', 'symbol', 'comment', 'meta'].map(k => `code-${k}`)
const READ: [string, string[]][] = [
  ['text', ['ink', 'board', 'panel', 'raised', 'cell', 'mark', 'within', 'node', 'now', 'head', 'thumb-cell']], ['muted', ['panel', 'raised', 'board']], ['faint', ['panel', 'board']], ['accent', ['panel', 'raised', 'board']],
  ['amber', ['panel', 'board']], ['good', ['panel', 'raised']], ['bad', ['panel', 'raised']], ['on-accent', ['accent-deep', 'accent-hover']], ['on-amber', ['amber-fill']], ['on-mark', ['mark']], ['on-wall', ['wall']], ['ask', ['warn-bg']], ['thumb-text', ['thumb']],
  ...[...CODE, ...PAIRS].map((c): [string, string[]] => [c, ['panel', 'board']]),
]
test('every theme is complete and its own', () => {
  assert.equal(new Set(THEMES.map(t => t.id)).size, THEMES.length)
  for (const t of THEMES) { assert.equal(hexes(t.ui).length, 11, t.id); assert.equal(hexes(t.syn).length, 9, t.id); for (const c of [...hexes(t.ui), ...hexes(t.syn)]) assert.ok(parseHex(c), `${t.id} ${c}`) }
  assert.equal(themeById('nope'), undefined)
  assert.equal(themeById('light'), undefined, 'a theme must not take the name of a plain choice')
  assert.ok(THEMES.filter(t => t.hide).every(t => t.say))
})
test('text can be read in every theme', () => {
  for (const t of THEMES) {
    const c = colorsOf(t), least = leastOf(t)
    for (const [text, on] of READ) for (const b of on) assert.ok(contrast(c[text]!, c[b]!) >= least, `${t.id}: ${text} on ${b} is ${contrast(c[text]!, c[b]!).toFixed(2)}`)
    for (const r of t.rows ?? []) for (const k of [...CODE, ...PAIRS]) assert.ok(contrast(c[k]!, `#${r}`) >= 4.5, `${t.id}: ${k} on a line of code`)
  }
})
test('the colours of nested brackets can be told apart in every theme that has colour', () => {
  for (const t of THEMES.filter(t => !t.mono)) {
    const c = colorsOf(t), six = PAIRS.map(k => toRgb(c[k]!))
    for (const [i, a] of six.entries()) for (const [j, b] of six.entries()) if (i < j) assert.ok(Math.hypot(...a.map((v, k) => v - b[k]!)) >= (j === i + 1 || j - i === 5 ? (t.hide ? 30 : 45) : 20), `${t.id}: ${PAIRS[i]} ${c[PAIRS[i]!]} and ${PAIRS[j]} ${c[PAIRS[j]!]}`)
  }
})
test('a theme sets every colour that styles.css names', () => {
  const root = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8').split('\n}')[0]!
  const names = [...root.matchAll(/^\s+--([\w-]+):/gm)].map(m => m[1]!).filter(n => !['ui', 'mono', 'code-font'].includes(n))
  assert.ok(names.length > 60)
  for (const t of THEMES) assert.deepEqual(Object.keys(colorsOf(t)).sort(), [...names].sort(), t.id)
})
test('a colour that already reads well is kept', () => {
  assert.equal(readable('#ffffff', ['#000000'], '#ffffff'), '#ffffff')
  assert.ok(contrast(readable('#333333', ['#222222'], '#ffffff'), '#222222') >= 4.5)
})
