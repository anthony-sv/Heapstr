import test from 'node:test'
import assert from 'node:assert/strict'
import { contrast, fromHsv, parseHex, toHex, toHsv, toRgb, visibleOn } from '../web/color.ts'

test('colours survive every conversion', () => {
  for (const [s, want] of [['#ABC', '#aabbcc'], ['12fe9a', '#12fe9a'], [' #000000 ', '#000000'], ['#12345', null], ['red', null], ['', null]] as const) assert.equal(parseHex(s), want, s)
  for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
    const hex = toHex([r, g, b])
    assert.equal(toHex(fromHsv(toHsv(toRgb(hex)))), hex)
  }
  assert.deepEqual(toHsv([0, 0, 255]), [240, 1, 1])
})

test('a custom colour is only changed where it could not be seen', () => {
  const light = '#fbfcff', dark = '#0b1022'
  assert.equal(visibleOn('#ffffff', dark), '#ffffff')
  assert.equal(visibleOn('#8a2be2', light), '#8a2be2')
  for (const [c, bg] of [['#ffffff', light], ['#fffbe0', light], ['#000000', dark], ['#0a0a20', dark]] as const) {
    assert.notEqual(visibleOn(c, bg), c)
    assert.ok(contrast(visibleOn(c, bg), bg) >= 1.6)
  }
})
