import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { WslShell } from '../server/exec.ts'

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
