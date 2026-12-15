import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'heapstr-templates-'))
process.env.HEAPSTR_WORKSPACE = root
const { readTemplates, setTemplate, setFolder } = await import('../server/library.ts')
test.after(() => rmSync(root, { recursive: true, force: true }))

test('your own starting code is kept per language, and can go back to Heapstr\'s', () => {
  assert.deepEqual(readTemplates(), {})
  const mine = '#include <bits/stdc++.h>\r\nusing namespace std;\r\nvoid solve() {}\r\nint main() { solve(); }'
  assert.deepEqual(setTemplate('cpp', mine), { cpp: mine.replace(/\r\n/g, '\n') + '\n' })
  setTemplate('python', 'print(1)\n')
  assert.deepEqual(Object.keys(readTemplates()).sort(), ['cpp', 'python'])
  // Other settings stay as they were.
  setFolder(root)
  assert.equal(readTemplates().python, 'print(1)\n')
  assert.equal(JSON.parse(readFileSync(join(root, '_settings.json'), 'utf8')).library, root)
  setTemplate('python', '   ')
  assert.deepEqual(Object.keys(readTemplates()), ['cpp'])
  setTemplate('cpp', null)
  assert.deepEqual(readTemplates(), {})
  assert.throws(() => setTemplate('cobol' as never, 'x'))
})
