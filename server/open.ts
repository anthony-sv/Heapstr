import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { which } from './toolchains.ts'

/** VS Code, if it's on this computer. On Windows the program itself is used, because `code` there is a batch file. */
async function find(): Promise<string | null> {
  const env = process.env
  if (process.platform === 'win32') {
    const onPath = await which('code')
    const places = [
      ...(onPath ? [join(dirname(dirname(onPath)), 'Code.exe')] : []),
      ...[env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles].flatMap(d => (d ? [join(d, 'Microsoft VS Code', 'Code.exe')] : [])),
    ]
    return places.find(p => existsSync(p)) ?? null
  }
  const mac = '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'
  return (await which('code')) ?? (existsSync(mac) ? mac : null)
}

/** Opens a problem's folder in VS Code, with one file in front. */
export async function openInEditor(dir: string, file: string) {
  const exe = await find()
  if (!exe) throw new Error(`VS Code wasn't found on this computer. You can open this folder in any editor: ${dir}`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE // set when Heapstr itself was started from VS Code's terminal
  await new Promise<void>((resolve, reject) => {
    const child = spawn(exe, [dir, '--goto', file], { detached: true, stdio: 'ignore', env })
    child.on('error', () => reject(new Error("VS Code couldn't be started.")))
    child.on('spawn', () => { child.unref(); resolve() })
  })
}
