import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'

/** `kb` is the most memory the program used, when it could be measured. */
export type ExecResult = { stdout: string; stderr: string; exit: number | null; ms: number; timedOut: boolean; truncated: boolean; kb?: number }
export type ExecOptions = { cwd?: string; input?: string; timeout: number; env?: NodeJS.ProcessEnv }

const MAX_OUT = 16 * 2 ** 20

function killTree(pid: number) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true })
  else try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
}

/** Runs one native process with a wall-clock limit and capped output. */
export function exec(cmd: string, args: string[], o: ExecOptions): Promise<ExecResult> {
  return new Promise(resolve => {
    const start = performance.now()
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, windowsHide: true })
    const out: Buffer[] = [], err: Buffer[] = []
    let outSize = 0, errSize = 0, timedOut = false, truncated = false, settled = false
    const stop = () => { if (child.pid) killTree(child.pid) }
    const timer = setTimeout(() => { timedOut = true; stop() }, o.timeout)
    child.stdout.on('data', (b: Buffer) => {
      if (outSize + b.length > MAX_OUT) { if (!truncated) { truncated = true; stop() } return }
      outSize += b.length
      out.push(b)
    })
    child.stderr.on('data', (b: Buffer) => { if (errSize < 65536) { errSize += b.length; err.push(b) } })
    const finish = (exit: number | null, extra = '') => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() + extra, exit, ms: performance.now() - start, timedOut, truncated })
    }
    child.on('error', e => finish(null, e.message))
    child.on('close', code => finish(code))
    child.stdin.on('error', () => { /* program exited without reading everything */ })
    child.stdin.end(o.input ?? '')
  })
}

// Not a code that a program can end with.
const NO_HOME = -1
const NO_ROOM = "Heapstr can't write to WSL's temporary folder. This happens after the disk has been full. Free some space, run `wsl --shutdown` in a terminal to restart WSL (this closes everything open in it), and try again."

/**
 * One long-lived bash inside WSL. Starting wsl.exe costs ~100 ms, which would
 * swamp the timings and make stress tests crawl, so commands and data are piped
 * to a single shell and timed from the inside.
 */
export class WslShell {
  /** Unique per server, so closing one copy never deletes another's programs. */
  home = `/tmp/heapstr-${process.pid}-${Date.now().toString(36)}`
  child: ChildProcessWithoutNullStreams | null = null
  /** How many shells there have been. WSL may have restarted between two, and it empties /tmp when it does. */
  starts = 0
  queue: Promise<unknown> = Promise.resolve()
  chunks: Buffer[] = []
  size = 0
  /** Returns true once the reply is complete. */
  waiting: { ready: () => boolean; reject: (e: Error) => void } | null = null

  start() {
    if (this.child) return
    const child = spawn('wsl.exe', ['-e', 'bash', '--noprofile', '--norc'], { windowsHide: true })
    this.child = child
    this.starts++
    this.chunks = []
    this.size = 0
    child.stdout.on('data', (b: Buffer) => {
      this.chunks.push(b)
      this.size += b.length
      if (this.waiting?.ready()) this.waiting = null
    })
    child.stderr.resume()
    child.stdin.on('error', () => { /* reported by close */ })
    const gone = () => {
      if (this.child !== child) return
      this.child = null
      this.waiting?.reject(new Error('The WSL shell closed unexpectedly. Try again.'))
      this.waiting = null
    }
    child.on('close', gone)
    child.on('error', gone)
    child.stdin.write('ulimit -s unlimited 2>/dev/null || ulimit -s $(ulimit -Hs) 2>/dev/null; TIMEFORMAT=%R; export LC_ALL=C.UTF-8\n')
  }

  /** Runs `command` in <home>/<dir>, optionally writing files there first. */
  run(dir: string, command: string, o: { input?: string; timeout: number; memoryMb?: number; files?: [string, string][] }): Promise<ExecResult> {
    const job = this.queue.then(() => new Promise<ExecResult>((resolve, reject) => {
      this.start()
      const child = this.child!
      let head: { code: number; ms: number; out: number; err: number; kb: number; at: number } | null = null
      const ready = () => {
        if (!head) {
          const all = Buffer.concat(this.chunks)
          this.chunks = [all]
          const nl = all.indexOf(10)
          if (nl < 0) return false
          const [code, secs, out, err, kb] = all.subarray(0, nl).toString().split(' ')
          head = { code: Number(code), ms: Math.round(Number(secs) * 1000), out: Number(out), err: Number(err), kb: Number(kb), at: nl + 1 }
        }
        if (this.size < head.at + head.out + head.err) return false
        const all = Buffer.concat(this.chunks)
        this.chunks = []
        this.size = 0
        const mid = head.at + head.out
        // The shell has ended itself, so the next run needs a new one.
        if (head.code === NO_HOME) this.child = null
        resolve({
          stdout: all.subarray(head.at, mid).toString(), stderr: all.subarray(mid, mid + head.err).toString(),
          exit: head.code, ms: head.ms, timedOut: head.code === 137 && head.ms >= o.timeout * 0.95, truncated: head.out >= MAX_OUT,
          ...(head.kb >= 0 ? { kb: head.kb } : {}),
        })
        return true
      }
      this.waiting = { ready, reject }
      // bash reads a piped script byte by byte, so `head -c` picks up exactly the data after its line.
      const put = (name: string, text: string) => {
        const data = Buffer.from(text)
        if (!data.length) return child.stdin.write(`: >${name}\n`)
        child.stdin.write(`head -c ${data.length} >${name}\n`)
        child.stdin.write(data)
      }
      // Without its own folder the shell would write over files wherever it was started, so it answers and ends.
      child.stdin.write(`mkdir -p ${this.home}/${dir} 2>/dev/null && cd ${this.home}/${dir} && { : >.in; } 2>/dev/null || { printf -- '${NO_HOME} 0 0 ${Buffer.byteLength(NO_ROOM)} -1\\n%s' '${NO_ROOM.replaceAll("'", "'\\''")}'; exit; }\n`)
      for (const [name, text] of o.files ?? []) put(name, text)
      put('.in', o.input ?? '')
      const mem = o.memoryMb ? `ulimit -v ${(o.memoryMb + 32) * 1024}; ` : ''
      child.stdin.write([
        // A command that measures its memory writes it to .mem.
        `rm -f .mem; { time ( ${mem}timeout -s KILL ${(o.timeout / 1000).toFixed(2)} ${command} <.in 2>.err | head -c ${MAX_OUT} >.out; exit \${PIPESTATUS[0]} ) ; } 2>.time; code=$?`,
        'truncate -s "<65536" .err; secs=$(tail -n 1 .time); echo "$code $secs $(stat -c %s .out) $(stat -c %s .err) $(cat .mem 2>/dev/null || echo -1)"; cat .out .err',
        '',
      ].join('\n'))
    }))
    this.queue = job.catch(() => {})
    return job
  }

  stop() {
    this.child?.stdin.end(`cd /; rm -rf ${this.home}\n`)
  }
}
