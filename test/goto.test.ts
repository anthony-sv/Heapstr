import test from 'node:test'
import assert from 'node:assert/strict'
import { readGoto } from '../shared/goto.ts'

test('a line, a column, and steps from here', () => {
  assert.deepEqual(readGoto('42', 10, 100), { line: 42, col: 1 })
  assert.deepEqual(readGoto(' 42:7 ', 10, 100), { line: 42, col: 7 })
  assert.deepEqual(readGoto('42:', 10, 100), { line: 42, col: 1 }, 'while the column is still being typed')
  assert.deepEqual(readGoto('+5', 10, 100), { line: 15, col: 1 })
  assert.deepEqual(readGoto('-5', 10, 100), { line: 5, col: 1 })
})
test('a line that is not there goes to the nearest', () => {
  assert.deepEqual(readGoto('500', 10, 100), { line: 100, col: 1, out: 'past' })
  assert.deepEqual(readGoto('-50', 10, 100), { line: 1, col: 1, out: 'before' })
  assert.deepEqual(readGoto('0', 10, 100), { line: 1, col: 1, out: 'before' })
})
test('anything else is no line', () => { for (const s of ['', ' ', '+', 'main', '4 2', '4.5', '99999999999']) assert.equal(readGoto(s, 1, 9), null, s) })
