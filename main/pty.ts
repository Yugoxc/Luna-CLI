import * as os from 'os'
import * as fs from 'fs'
import * as path from 'path'
import { WebContents } from 'electron'

// Lazy-load node-pty to handle optional dependency gracefully
let pty: typeof import('node-pty') | null = null
try {
    pty = require('node-pty')
} catch {
    console.warn('[pty] node-pty not available')
}

interface Session {
    pty: import('node-pty').IPty
    zdotdir?: string
}

const sessions = new Map<string, Session>()

function getShell (): string {
    return process.env.SHELL || (process.platform === 'win32' ? 'powershell.exe' : '/bin/zsh')
}

function createZdotdir (homeDir: string): string {
    const zdotdir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-'))
    const zshrc = [
        `[[ -f '${homeDir}/.zshrc' ]] && source '${homeDir}/.zshrc'`,
        `precmd() { printf '\\033]7;file://%s%s\\a' "$(hostname -s)" "$PWD" }`,
    ].join('\n')
    fs.writeFileSync(path.join(zdotdir, '.zshrc'), zshrc)
    return zdotdir
}

export function create (id: string, cols: number, rows: number, cwd: string, webContents: WebContents): void {
    if (!pty) {
        console.error('[pty] node-pty not loaded')
        return
    }
    const shell = getShell()
    const homeDir = process.env.HOME || os.homedir()
    const env: Record<string, string> = { ...process.env as Record<string, string> }

    let zdotdir: string | undefined
    if (shell.endsWith('zsh')) {
        zdotdir = createZdotdir(homeDir)
        env['ZDOTDIR'] = zdotdir
    }

    const proc = pty.spawn(shell, [], {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: cwd || homeDir,
        env,
    })

    proc.onData(data => {
        if (!webContents.isDestroyed()) {
            webContents.send('pty:data', id, data)
        }
    })

    proc.onExit(() => {
        if (!webContents.isDestroyed()) {
            webContents.send('pty:exit', id)
        }
        cleanup(id)
    })

    sessions.set(id, { pty: proc, zdotdir })
}

export function write (id: string, data: string): void {
    sessions.get(id)?.pty.write(data)
}

export function resize (id: string, cols: number, rows: number): void {
    const s = sessions.get(id)
    if (s) {
        try { s.pty.resize(cols, rows) } catch {}
    }
}

export function destroy (id: string): void {
    const s = sessions.get(id)
    if (s) {
        try { s.pty.kill() } catch {}
        cleanup(id)
    }
}

function cleanup (id: string): void {
    const s = sessions.get(id)
    if (s?.zdotdir) {
        try { fs.rmSync(s.zdotdir, { recursive: true }) } catch {}
    }
    sessions.delete(id)
}

export function destroyAll (): void {
    for (const id of sessions.keys()) destroy(id)
}
