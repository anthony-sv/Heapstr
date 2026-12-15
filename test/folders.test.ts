import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'heapstr-folders-'))
process.env.HEAPSTR_WORKSPACE = root
const s = await import('../server/store.ts')
after(() => rmSync(root, { recursive: true, force: true }))

test('folders group things without moving their files', () => {
  const dp = s.makeFolder('  Dynamic   programming ')
  assert.equal(dp.name, 'Dynamic programming')
  const a = s.create({ name: 'Knapsack' }), b = s.create({ kind: 'board', name: 'Sketch', place: dp.id })
  assert.equal(s.readMeta(b.id).place, dp.id)
  s.patchMeta(a.id, { place: dp.id })
  assert.ok(existsSync(join(root, 'problems', a.id)))
  assert.deepEqual(s.library().filter(m => m.place === dp.id).map(m => m.name).sort(), ['Knapsack', 'Sketch'])
  // Out again.
  s.patchMeta(a.id, { place: '' })
  assert.equal(s.readMeta(a.id).place, undefined)
  assert.throws(() => s.patchMeta(a.id, { place: 'nosuchfolder' }), /no longer exists/)
  // Made in a folder that has gone since: it simply lands at the top.
  assert.equal(s.create({ name: 'Late', place: 'gone1234' }).place, undefined)
  s.changeFolder(dp.id, { name: 'DP' })
  assert.equal(s.readFolders()[0]!.name, 'DP')
  // Deleting the folder keeps what was in it.
  s.deleteFolder(dp.id)
  assert.equal(s.readFolders().length, 0)
  assert.equal(s.readMeta(b.id).place, undefined)
  assert.ok(existsSync(join(root, 'boards', b.id)))
})

test('folders can hold folders, but never themselves', () => {
  const contests = s.makeFolder('Contests'), div2 = s.makeFolder('Div 2', contests.id), round = s.makeFolder('Round 900', div2.id)
  const p = s.create({ name: 'A', place: round.id })
  assert.throws(() => s.changeFolder(contests.id, { parent: round.id }), /inside itself/)
  assert.throws(() => s.changeFolder(div2.id, { parent: div2.id }), /inside itself/)
  assert.throws(() => s.makeFolder('x', 'nosuch12'), /no longer exists/)
  // Out to the top, and back in.
  assert.equal(s.changeFolder(round.id, { parent: '' }).parent, undefined)
  assert.equal(s.changeFolder(round.id, { parent: div2.id }).parent, div2.id)
  // Deleting Div 2 moves what was in it up into Contests.
  s.deleteFolder(div2.id)
  assert.equal(s.readFolders().find(f => f.id === round.id)?.parent, contests.id)
  assert.equal(s.readMeta(p.id).place, round.id)
  const q = s.create({ name: 'B', place: contests.id })
  s.deleteFolder(contests.id)
  assert.equal(s.readFolders().find(f => f.id === round.id)?.parent, undefined)
  assert.equal(s.readMeta(q.id).place, undefined)
})

test('a folder can go with everything in it, and come back', () => {
  const top = s.makeFolder('Old contest'), sub = s.makeFolder('Div 1', top.id), other = s.makeFolder('Keep')
  const a = s.create({ name: 'In top', place: top.id }), b = s.create({ name: 'In sub', place: sub.id }), c = s.create({ name: 'Elsewhere', place: other.id })
  const gone = s.deleteFolder(top.id, true)
  assert.equal(gone.keys.length, 2)
  assert.deepEqual(s.readFolders().map(f => f.name).filter(n => n !== 'Round 900'), ['Keep'])
  assert.deepEqual(s.library().map(m => m.name).filter(n => n.startsWith('In ')), [])
  assert.equal(s.readMeta(c.id).place, other.id)
  // Undo: the folders as they were, then everything out of the trash, still in its place.
  s.restoreFolders(gone.folders)
  for (const k of gone.keys) s.restore(k)
  assert.equal(s.readFolders().find(f => f.id === sub.id)?.parent, top.id)
  assert.equal(s.readMeta(a.id).place, top.id)
  assert.equal(s.readMeta(b.id).place, sub.id)
})
