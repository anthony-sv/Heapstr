import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { WslShell } from '../server/exec.ts'
import { traceCpp } from '../server/record.ts'
import { build, checkedCpp, cleanup, listToolchains, wsl as shell } from '../server/toolchains.ts'

const wsl = process.platform === 'win32' && spawnSync('wsl.exe', ['-e', 'bash', '-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok'

test('without a folder it can write to, WSL says so and leaves the files here alone', { skip: !wsl }, async () => {
  const s = new WslShell(), home = s.home
  s.home = '/proc/heapstr'
  // Twice, since the shell ends after the first.
  for (let i = 0; i < 2; i++) {
    const r = await s.run('a', 'cat', { input: 'hello', timeout: 2000, files: [['heapstr-stray.txt', 'x']] })
    assert.notEqual(r.exit, 0)
    assert.match(r.stderr, /can't write to WSL's temporary folder.*wsl --shutdown/)
  }
  assert.ok(!existsSync('heapstr-stray.txt') && !existsSync('.in'))
  const w = spawnSync('wsl.exe', ['-e', 'bash', '-c', 'f=$(mktemp 2>/dev/null) && rm $f && echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok'
  if (w) { s.home = home; assert.equal((await s.run('a', 'cat', { input: 'hello', timeout: 2000 })).stdout, 'hello') }
  s.stop()
})

after(cleanup)
test('after WSL restarts with an empty temporary folder, everything is built again', { skip: !wsl }, async t => {
  if (!(await listToolchains()).some(x => x.id === 'wsl-gcc')) return t.skip()
  const code = '#include <iostream>\nint main() {\n  int a = 2;\n  std::cout << a + 1;\n}\n'
  const all = async () => {
    const b = await build('wsl-gcc', code), c = await checkedCpp(code)
    assert.ok(b.ok && c.ok)
    assert.equal((await b.program.run({ input: '', timeout: 5000, memoryMb: 256 })).stdout, '3')
    assert.equal((await c.run('', 5000)).stdout, '3')
    assert.ok((await traceCpp(code, '')).steps.length > 1)
  }
  await all()
  // What a restart leaves: no shell, and nothing in /tmp.
  const old = shell.child!, closed = new Promise(r => old.once('close', r))
  shell.stop()
  await closed
  assert.equal(shell.child, null)
  await all()
})
