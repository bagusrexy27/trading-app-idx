// Starts an isolated backend for Playwright on :1113.
// Never touches stock-api/data: data is copied into a temp dir that is wiped
// on every run, and the server runs from there (DATA_DIR + cwd), with no .env.
// Research dirs are pointed at the repo read-only so the uji status line works.
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const api = resolve(import.meta.dirname, '..', '..')        // stock-api/
const work = join(tmpdir(), 'idx-e2e')
const exe = join(work, process.platform === 'win32' ? 'stock-api.exe' : 'stock-api')

rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
cpSync(join(api, 'data'), join(work, 'data'), { recursive: true })
cpSync(join(api, 'static'), join(work, 'static'), { recursive: true })
execFileSync('go', ['build', '-o', exe, '.'], { cwd: api, stdio: 'inherit' })

const srv = spawn(exe, [], {
  cwd: work,
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: '1113',
    DATA_DIR: join(work, 'data'),
    FROZEN_DIR: join(api, 'research', 'frozen'),
    FORWARD_DIR: join(api, 'research', 'forward'),
    RAPOR_DIR: join(api, 'research', 'rapor'),
    PORTOFOLIO_DIR: join(api, 'research', 'portofolio', 'picks'),
  },
})
const stop = () => { srv.kill(); process.exit(0) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
srv.on('exit', code => process.exit(code ?? 0))
