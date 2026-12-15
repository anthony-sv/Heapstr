import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanUrl, judgeOf, problemKey } from '../shared/links.ts'

const root = mkdtempSync(join(tmpdir(), 'heapstr-store-'))
process.env.HEAPSTR_WORKSPACE = root
const s = await import('../server/store.ts')
after(() => rmSync(root, { recursive: true, force: true }))
const P = join(root, 'problems')
const folders = () => (existsSync(P) ? readdirSync(P).sort() : [])

test('folders follow the name, and old addresses keep working', () => {
  const a = s.create({ name: 'Untitled' })
  s.writeCode(a.id, 'solution', 'cpp', 'int main(){}')
  s.patchMeta(a.id, { name: 'A. Road To Zero' })
  s.tidyFolders()
  assert.deepEqual(folders(), ['a-road-to-zero'])
  assert.equal(s.readProblem('untitled').id, 'a-road-to-zero')
  s.writeCode('untitled', 'solution', 'cpp', 'late save')
  assert.equal(s.readCode('a-road-to-zero', 'solution', 'cpp'), 'late save')
  // A new problem must not take over an address that an open tab may still use.
  assert.equal(s.create({ name: 'Untitled' }).id, 'untitled-2')
  s.patchMeta('a-road-to-zero', { name: 'Untitled' })
  s.tidyFolders()
  assert.equal(s.readProblem('a-road-to-zero').id, 'untitled')
  assert.equal(s.readProblem('untitled').code.solution.cpp, 'late save')
  for (const f of folders()) s.trash(f)
})

test('a folder you renamed yourself stays put', () => {
  const a = s.create({ name: 'Two Sum' })
  renameSync(join(P, a.id), join(P, 'my-folder'))
  s.tidyFolders()
  assert.deepEqual(folders(), ['my-folder'])
  s.trash('my-folder')
})

test('only truly empty problems are discarded', () => {
  const a = s.create({ name: 'Nothing' })
  s.writeBoard(a.id, { objs: [], view: {} })
  assert.equal(s.discardIfEmpty(a.id), true)
  assert.equal(existsSync(join(P, a.id)), false)
  const touch: ((id: string) => void)[] = [
    id => s.writeCode(id, 'brute', 'python', 'x'), id => s.writeStatement(id, 'x'), id => s.writeBoard(id, { objs: [{}] }),
    id => void s.writeTest(id, { input: '', output: '' }), id => void s.patchMeta(id, { constraints: '1≤n≤5' }),
  ]
  for (const t of touch) { const b = s.create({ name: 'Something' }); t(b.id); assert.equal(s.discardIfEmpty(b.id), false); s.trash(b.id) }
})

test('delete can be undone, even when the name was reused', () => {
  const a = s.create({ name: 'Keep Me', tests: [{ input: '1\n', output: '2\n' }] })
  const key = s.trash(a.id)
  assert.equal(s.list().some(m => m.name === 'Keep Me'), false)
  s.create({ name: 'Keep Me' })
  const back = s.restore(key)
  assert.equal(back.id, 'keep-me-2')
  assert.equal(s.readTests(back.id).length, 1)
  assert.throws(() => s.restore('../../x~1'), /no longer/)
})

test('links are cleaned, and importing a pasted problem attaches its link', () => {
  assert.equal(cleanUrl(' codeforces.com/contest/1/problem/A '), 'https://codeforces.com/contest/1/problem/A')
  for (const bad of ['javascript:alert(1)', 'file:///c:/x', 'hello', 'two words.com', '']) assert.equal(cleanUrl(bad), null, bad)
  assert.equal(problemKey('https://codeforces.com/problemset/problem/1342/A'), problemKey('https://codeforces.com/contest/1342/problem/a?locale=en'))
  assert.equal(judgeOf('https://codeforces.com/problemset/problem/1342/A'), 'Codeforces 1342')
  assert.equal(judgeOf('https://atcoder.jp/contests/abc300/tasks/abc300_b'), 'AtCoder ABC300')

  const a = s.create({ name: 'A. Linked', statement: 'Pasted.' })
  const b = s.create({ name: 'A. Linked', url: 'https://codeforces.com/contest/1342/problem/A', group: 'Codeforces - Round', tests: [] })
  assert.equal(b.id, a.id)
  assert.equal(b.group, 'Codeforces - Round')
  assert.equal(s.readProblem(a.id).statement, 'Pasted.')
  assert.equal(s.create({ name: 'Other title', url: 'https://codeforces.com/problemset/problem/1342/A' }).id, a.id)
  assert.equal(s.patchMeta(a.id, { url: 'javascript:alert(1)' }).url, '')
})

test('boards are saved like problems, and can become one', () => {
  const b = s.create({ kind: 'board', name: 'Board 14 Dec' })
  assert.equal(s.readProblem(b.id).kind, 'board')
  s.writeBoard(b.id, { objs: [{ id: 'x' }], view: {} })
  assert.equal(s.discardIfEmpty(b.id), false)
  // An imported problem with the same name must not swallow the board.
  assert.notEqual(s.create({ name: 'Board 14 Dec', url: 'https://codeforces.com/contest/9/problem/B' }).id, b.id)
  s.patchMeta(b.id, { kind: 'problem' })
  assert.equal(s.readProblem(b.id).kind, 'problem')
  assert.deepEqual((s.readProblem(b.id).board as { objs: unknown[] }).objs, [{ id: 'x' }])
  const empty = s.create({ kind: 'board', name: 'Nothing drawn' })
  assert.equal(s.discardIfEmpty(empty.id), true)
})

test('the home screen gets a preview and the newest first', () => {
  for (const m of s.list()) s.trash(m.id)
  const a = s.create({ name: 'Words', statement: '### Words\n\nTime limit: 1 s\n\nFind $a \\le b$.' })
  const b = s.create({ name: 'Code' }), c = s.create({ kind: 'board', name: 'Drawn' })
  s.writeCode(b.id, 'solution', 'python', 'print(1)\n')
  s.writeBoard(c.id, { objs: [{ id: 't', type: 'text', x: 0, y: 0, text: 'hi' }, { id: 'broken' }], view: {} })
  const by = Object.fromEntries(s.library().map(x => [x.name, x]))
  assert.deepEqual(by.Words!.preview, { kind: 'text', text: 'Find a ≤ b.' })
  assert.deepEqual(by.Code!.preview, { kind: 'code', lines: ['print(1)', ''] })
  assert.equal(by.Drawn!.preview?.kind === 'board' && by.Drawn!.preview.objs.length, 1)
  assert.ok(by.Drawn!.updated >= by.Words!.updated && a.id)
})

test('older workspaces are sorted into problems, boards and lessons', () => {
  for (const [id, kind] of [['old-problem', 'problem'], ['old-board', 'board'], ['old-lesson', 'lesson']]) {
    mkdirSync(join(root, id, 'tests'), { recursive: true })
    writeFileSync(join(root, id, 'problem.json'), JSON.stringify({ name: id, kind, created: '2026-01-01' }))
  }
  writeFileSync(join(root, 'old-problem', 'solution.cpp'), 'int main(){}')
  s.scan()
  assert.ok(existsSync(join(root, 'problems', 'old-problem', 'solution.cpp')))
  assert.ok(existsSync(join(root, 'boards', 'old-board', 'problem.json')))
  assert.ok(existsSync(join(root, 'lessons', 'old-lesson', 'problem.json')))
  assert.ok(!existsSync(join(root, 'old-board')))
  assert.equal(s.readCode('old-problem', 'solution', 'cpp'), 'int main(){}')
  // A board that becomes a problem moves to the problems.
  s.patchMeta('old-board', { kind: 'problem' })
  assert.ok(existsSync(join(root, 'problems', 'old-board', 'problem.json')))
  // Deleted and brought back, it lands with its kind again.
  const key = s.trash('old-lesson')
  assert.equal(s.restore(key).kind, 'lesson')
  assert.ok(existsSync(join(root, 'lessons', 'old-lesson')))
  for (const id of ['old-problem', 'old-board', 'old-lesson']) s.trash(id)
})

test('pictures nothing uses are removed, after a while', () => {
  const pic = (b: number) => s.saveImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, b]))
  const kept = pic(1), dropped = pic(2), trashed = pic(3)
  const name = (src: string) => src.split('/').pop()!
  const a = s.create({ kind: 'board', name: 'With a picture' })
  s.writeBoard(a.id, { objs: [{ id: 'p', type: 'image', x: 0, y: 0, w: 9, h: 9, src: kept }] })
  const b = s.create({ kind: 'board', name: 'Deleted board' })
  s.writeBoard(b.id, { objs: [{ id: 'p', type: 'image', x: 0, y: 0, w: 9, h: 9, src: trashed }] })
  s.trash(b.id)
  // Not yet: it might come back with an undo.
  assert.deepEqual(s.sweepImages(30 * 60_000, 1_000), [])
  assert.deepEqual(s.sweepImages(30 * 60_000, 1_000 + 31 * 60_000), [name(dropped)])
  assert.ok(existsSync(join(root, '_images', name(kept))))
  assert.ok(existsSync(join(root, '_images', name(trashed))))
  s.trash(a.id)
})
