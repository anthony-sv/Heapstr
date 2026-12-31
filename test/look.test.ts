import test from 'node:test'
import assert from 'node:assert/strict'
import { PLAIN, readLook } from '../web/look.ts'

test('everything for fun starts off, and saved settings that make no sense are normal again', () => {
  assert.deepEqual(readLook(null), PLAIN)
  assert.deepEqual([PLAIN.power, PLAIN.clicks, PLAIN.shake], [false, false, 0])
  for (const s of ['', '{', '7', 'null', '{"fx":"bees","amount":900,"font":"x;}","power":"yes"}']) assert.deepEqual(readLook(s), PLAIN, s)
  assert.deepEqual(readLook('{"power":true,"fx":"flames"}'), { ...PLAIN, power: true, fx: 'flames' })
})
