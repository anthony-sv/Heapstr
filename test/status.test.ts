import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'heapstr-status-'))
process.env.HEAPSTR_WORKSPACE = root
const s = await import('../server/store.ts')
after(() => rmSync(root, { recursive: true, force: true }))

test('a problem keeps its status, the day it was solved, its tags and its difficulty', () => {
  const p = s.create({ name: 'Coins' })
  s.patchMeta(p.id, { status: 'trying' })
  assert.equal(s.readMeta(p.id).solvedAt, undefined)
  const solved = s.patchMeta(p.id, { status: 'solved' })
  assert.ok(Date.parse(solved.solvedAt!) > Date.now() - 60_000)
  // Marking it solved again keeps the first day.
  assert.equal(s.patchMeta(p.id, { status: 'solved' }).solvedAt, solved.solvedAt)
  assert.equal(s.patchMeta(p.id, { status: 'upsolve' }).solvedAt, undefined)
  s.patchMeta(p.id, { status: null as never })
  assert.equal(s.readMeta(p.id).status, undefined)
  s.patchMeta(p.id, { status: 'done' as never })
  assert.equal(s.readMeta(p.id).status, undefined, 'only the three statuses')

  assert.deepEqual(s.patchMeta(p.id, { tags: [' DP ', 'dp', 'Number  Theory', '', 7 as never] }).tags, ['dp', 'number theory'])
  assert.equal(s.patchMeta(p.id, { tags: [] }).tags, undefined)
  assert.equal(s.patchMeta(p.id, { rating: 1599.6 }).rating, 1600)
  assert.equal(s.patchMeta(p.id, { rating: -5 }).rating, 1600, 'nonsense is ignored')
  assert.equal(s.patchMeta(p.id, { rating: null as never }).rating, undefined)
})

test('no problem can take the address of the lab or the stats', () => {
  assert.equal(s.create({ name: 'Lab' }).id, 'lab-2')
  assert.equal(s.create({ name: 'Stats' }).id, 'stats-2')
})
