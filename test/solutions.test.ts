import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isSlot } from '../shared/types.ts'

const root = mkdtempSync(join(tmpdir(), 'heapstr-solutions-'))
process.env.HEAPSTR_WORKSPACE = root
const s = await import('../server/store.ts')
after(() => rmSync(root, { recursive: true, force: true }))

test('only real slots are accepted', () => {
  for (const ok of ['solution', 'solution-2', 'solution-15', 'brute', 'checker', 'generator']) assert.ok(isSlot(ok), ok)
  for (const bad of ['solution-1', 'solution-0', 'solution-x', '../solution', 'solution-2.cpp', 'Solution', '']) assert.ok(!isSlot(bad), bad)
})

test('a problem keeps several solutions, each in its own files and language', () => {
  const m = s.create({ name: 'Two ways' })
  s.writeCode(m.id, 'solution', 'cpp', 'int main(){}')
  s.writeCode(m.id, 'solution-2', 'python', 'print(1)')
  s.patchMeta(m.id, { solutions: [{ slot: 'solution', name: 'First try' }, { slot: 'solution-2', name: 'In Python' }], toolchain: { 'solution-2': 'py' } })
  const p = s.readProblem(m.id)
  assert.deepEqual(p.solutions?.map(x => x.name), ['First try', 'In Python'])
  assert.equal(p.code['solution-2']?.python, 'print(1)')
  assert.equal(s.toolOf(p, 'solution-2'), 'py')
  // A solution without a compiler of its own uses the first one's.
  assert.equal(s.toolOf({ ...p, toolchain: { ...p.toolchain, solution: 'gcc' } }, 'solution-3'), 'gcc')
  // Junk is ignored rather than saved.
  s.patchMeta(m.id, { solutions: [{ slot: 'brute', name: 'x' }] as never, toolchain: { '../evil': 'x' } as never })
  assert.equal(s.readMeta(m.id).solutions?.length, 2)
  assert.equal((s.readMeta(m.id).toolchain as Record<string, string>)['../evil'], undefined)
  s.deleteCode(m.id, 'solution-2')
  assert.ok(!existsSync(join(root, 'problems', m.id, 'solution-2.py')))
  assert.throws(() => s.deleteCode(m.id, 'solution'))
})

test('the timer is kept with the problem', () => {
  const m = s.create({ name: 'Timed' })
  s.patchMeta(m.id, { timer: { ms: 1500, since: 1_700_000_000_000 } })
  assert.deepEqual(s.readMeta(m.id).timer, { ms: 1500, since: 1_700_000_000_000 })
  // A problem with time on it isn't thrown away as empty.
  assert.equal(s.discardIfEmpty(m.id), false)
  s.patchMeta(m.id, { timer: null })
  assert.equal(s.readMeta(m.id).timer, undefined)
  s.patchMeta(m.id, { timer: { ms: -5 } })
  assert.equal(s.readMeta(m.id).timer, undefined)
})
