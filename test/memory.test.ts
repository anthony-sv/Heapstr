import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { build, cleanup, listToolchains } from '../server/toolchains.ts'
import { overMemory } from '../server/judge.ts'
import type { Lang } from '../shared/types.ts'

after(cleanup)
const tools = await listToolchains()

// Each fills about 100 MB and touches all of it, then prints how much.
const BIG: Record<Lang, string> = {
  cpp: '#include <bits/stdc++.h>\nint main() { std::vector<char> v(100 << 20, 1); long long s = 0; for (char c : v) s += c; printf("%lld\\n", s); }\n',
  python: 'b = bytearray(100 << 20)\nfor i in range(0, len(b), 4096): b[i] = 1\nprint(sum(b[::4096]))\n',
  csharp: 'var b = new byte[100 << 20];\nfor (int i = 0; i < b.Length; i += 4096) b[i] = 1;\nlong s = 0; foreach (var x in b) s += x;\nConsole.WriteLine(s);\n',
  java: 'public class Main { public static void main(String[] a) { byte[] b = new byte[100 << 20]; long s = 0; for (int i = 0; i < b.length; i += 4096) { b[i] = 1; s += b[i]; } System.out.println(s); } }\n',
}

for (const t of tools) {
  test(`${t.label} measures the memory a program uses`, { timeout: 180_000 }, async () => {
    const b = await build(t.id, BIG[t.lang])
    assert.ok(b.ok, b.ok ? '' : b.log)
    const r = await b.program.run({ input: '', timeout: 20_000, memoryMb: 512 })
    assert.equal(r.exit, 0, r.stderr)
    assert.ok(r.kb !== undefined, 'measured')
    assert.ok(r.kb! > 95 * 1024 && r.kb! < 400 * 1024, `${r.kb} KB`)
    assert.equal(overMemory(r, 64), true, 'over a 64 MB limit')
    assert.equal(overMemory(r, 512), false)
  })
}

test('a crash asking for too much memory counts as too much memory', () => {
  const r = { stdout: '', stderr: "terminate called after throwing an instance of 'std::bad_alloc'", exit: 134, ms: 5, timedOut: false, truncated: false }
  assert.equal(overMemory(r, 256), true)
  assert.equal(overMemory({ ...r, stderr: 'Segmentation fault' }, 256), false)
})
