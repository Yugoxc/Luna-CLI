import { ipcMain, app, shell, WebContents } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import * as http from 'http'
import { execFile, spawn, ChildProcess } from 'child_process'
import * as ptyManager from './pty'
import * as secrets from './secrets'

function getResourcesPath (): string {
    return process.env.LUNA_DEV === '1'
        ? path.join(__dirname, '../../resources')
        : process.resourcesPath
}

type DaemonState = 'off' | 'starting' | 'ready' | 'error'

// ── llama-server daemon ───────────────────────────────────────────────────────
const LLAMA_PORT = 18322
let llamaServerProc: ChildProcess | null = null
let llamaServerReady = false
let llamaServerStarting: Promise<void> | null = null
let llamaState: DaemonState = 'off'
let llamaError = ''
let llamaLogs: string[] = []

function addLlamaLog (msg: string): void {
    llamaLogs.push(`[${new Date().toISOString().slice(11, 19)}] ${msg}`)
    if (llamaLogs.length > 200) llamaLogs.shift()
}

function killProcessOnPort (port: number): Promise<void> {
    return new Promise(resolve => {
        execFile('lsof', ['-ti', `tcp:${port}`], (_err, stdout) => {
            const pids = stdout.trim().split('\n').filter(Boolean)
            if (!pids.length) { resolve(); return }
            for (const pid of pids) {
                try { process.kill(parseInt(pid), 'SIGKILL') } catch {}
            }
            setTimeout(resolve, 300)
        })
    })
}

function startLlamaServer (): Promise<void> {
    if (llamaServerReady) return Promise.resolve()
    if (llamaServerStarting) return llamaServerStarting

    llamaState = 'starting'
    llamaError = ''
    addLlamaLog('Iniciando llama-server...')

    llamaServerStarting = killProcessOnPort(LLAMA_PORT).then(() => new Promise<void>((resolve, reject) => {
        const r = getResourcesPath()
        const bin   = path.join(r, 'bin', 'llama-server')
        const model = path.join(r, 'models', 'qwen2.5-coder-1.5b-q4_k_m.gguf')
        if (!fs.existsSync(bin) || !fs.existsSync(model)) {
            llamaState = 'error'
            llamaError = 'llama-server o modelo no encontrado en ' + r
            addLlamaLog('ERROR: ' + llamaError)
            reject(new Error(llamaError))
            return
        }

        const backendsPath = path.join(r, 'lib', 'ggml-backends')
        addLlamaLog(`bin: ${bin}`)
        addLlamaLog(`model: ${model}`)
        addLlamaLog(`GGML_BACKEND_PATH: ${backendsPath}`)

        const proc = spawn(bin, [
            '-m', model,
            '--port', String(LLAMA_PORT),
            '--host', '127.0.0.1',
            '-ngl', '99',
            '--ctx-size', '1024',
        ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GGML_BACKEND_PATH: backendsPath } })

        llamaServerProc = proc

        const onData = (chunk: Buffer) => {
            const text = chunk.toString()
            text.split('\n').filter(Boolean).forEach(l => addLlamaLog(l.trim()))
            if (text.toLowerCase().includes('server is listening')) {
                llamaServerReady = true
                llamaState = 'ready'
                addLlamaLog('Servidor listo ✓')
                resolve()
            }
        }
        proc.stdout!.on('data', onData)
        proc.stderr!.on('data', onData)

        proc.on('error', (err) => { llamaServerStarting = null; reject(err) })
        proc.on('exit', () => {
            llamaServerProc = null
            llamaServerReady = false
            llamaServerStarting = null
        })

        proc.on('error', (err) => {
            llamaState = 'error'
            llamaError = err.message
            addLlamaLog('ERROR: ' + err.message)
            llamaServerStarting = null
            reject(err)
        })
        proc.on('exit', (code) => {
            llamaServerProc = null
            llamaServerReady = false
            llamaServerStarting = null
            if (!llamaServerReady) {
                llamaState = 'error'
                llamaError = `proceso terminado (code ${code})`
                addLlamaLog('ERROR: ' + llamaError)
                reject(new Error(llamaError))
            }
        })

        setTimeout(() => {
            if (!llamaServerReady) {
                llamaState = 'error'
                llamaError = 'Timeout de inicio (90s)'
                addLlamaLog('ERROR: ' + llamaError)
                proc.kill()
                reject(new Error(llamaError))
            }
        }, 90_000)
    }))

    return llamaServerStarting
}

function llamaComplete (prompt: string, nPredict = 128): Promise<string> {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({ prompt, n_predict: nPredict, temperature: 0.1, stop: ['\n\n', '<|im_end|>'] })
        const req = http.request({
            hostname: '127.0.0.1', port: LLAMA_PORT, path: '/completion',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
        }, (res) => {
            let data = ''
            res.on('data', (c) => data += c)
            res.on('end', () => {
                try { resolve(JSON.parse(data).content?.trim() ?? '') }
                catch { reject(new Error('respuesta inválida del servidor')) }
            })
        })
        req.setTimeout(30_000, () => { req.destroy(); reject(new Error('Timeout de inferencia (>30s)')) })
        req.on('error', reject)
        req.write(body)
        req.end()
    })
}

export function destroyDaemons (): void {
    if (llamaServerProc) { llamaServerProc.kill('SIGKILL'); llamaServerProc = null }
}

export function register (getWebContents: () => WebContents): void {
    startLlamaServer().catch(() => { /* silencioso si no hay binario */ })
    // PTY
    ipcMain.handle('pty:create', (_e, opts: { id: string; cols: number; rows: number; cwd?: string }) => {
        ptyManager.create(opts.id, opts.cols, opts.rows, opts.cwd || '', getWebContents())
        return opts.id
    })

    ipcMain.on('pty:write', (_e, { id, data }: { id: string; data: string }) => {
        ptyManager.write(id, data)
    })

    ipcMain.on('pty:resize', (_e, { id, cols, rows }: { id: string; cols: number; rows: number }) => {
        ptyManager.resize(id, cols, rows)
    })

    ipcMain.on('pty:destroy', (_e, id: string) => {
        ptyManager.destroy(id)
    })

    // Secrets
    ipcMain.handle('secret:get', (_e, key: string) => secrets.get(key))

    ipcMain.handle('secret:set', (_e, key: string, value: string) => {
        secrets.set(key, value)
        return true
    })

    ipcMain.handle('secret:del', (_e, key: string) => {
        secrets.del(key)
        return true
    })

    // App
    ipcMain.handle('app:version', () => app.getVersion())
    ipcMain.on('app:devtools', (e) => { e.sender.openDevTools() })

    // File system (para Command Palette)
    ipcMain.handle('fs:readdir', (_e, dirPath: string) => {
        try {
            return fs.readdirSync(dirPath).map(name => {
                try {
                    const stat = fs.statSync(path.join(dirPath, name))
                    return { name, isFile: stat.isFile() }
                } catch {
                    return { name, isFile: false }
                }
            })
        } catch { return [] }
    })

    ipcMain.handle('fs:readfile', (_e, filePath: string) => {
        try { return fs.readFileSync(filePath, 'utf8') }
        catch { return null }
    })

    // Shell
    ipcMain.on('shell:reveal', (_e, filePath: string) => {
        shell.showItemInFolder(filePath)
    })

    // IA local — estado de recursos
    ipcMain.handle('ai:recursos-status', () => {
        const r = getResourcesPath()
        return {
            llamaBin  : fs.existsSync(path.join(r, 'bin', 'llama-server')),
            qwenModel : fs.existsSync(path.join(r, 'models', 'qwen2.5-coder-1.5b-q4_k_m.gguf')),
        }
    })

    // IA local — generación de comandos Shell vía Qwen2.5-Coder + llama-server
    ipcMain.handle('ai:generar-vps', async (_e, opts: { prompt: string; cwd?: string; fileList?: string }): Promise<{ type: 'cmd' | 'msg'; content: string }> => {
        await startLlamaServer()
        const cwdLine      = opts.cwd      ? `Current working directory: ${opts.cwd}\n`       : ''
        const filesSection = opts.fileList ? `Files in current directory:\n${opts.fileList}\n` : ''
        const fullPrompt =
            `<|im_start|>system\n` +
            `You are a Linux/Bash expert and helpful assistant inside a developer terminal.\n` +
            `${cwdLine}` +
            `${filesSection}` +
            `The user may write in Spanish or English.\n` +
            `Respond in EXACTLY one of these two formats — nothing else:\n` +
            `  CMD: <shell command>   (when the user wants something executed)\n` +
            `  MSG: <answer>          (when the user asks a question or chats)\n` +
            `Use CMD for actions. Use MSG for questions, explanations, or conversation.\n` +
            `<|im_end|>\n<|im_start|>user\n${opts.prompt}<|im_end|>\n<|im_start|>assistant\n`
        const raw = (await llamaComplete(fullPrompt, 512)).trim()
        if (raw.startsWith('CMD:')) return { type: 'cmd', content: raw.replace(/^CMD:\s*/, '').trim() }
        if (raw.startsWith('MSG:')) return { type: 'msg', content: raw.replace(/^MSG:\s*/, '').trim() }
        // fallback: si no sigue el formato, asumir comando
        return { type: 'cmd', content: raw }
    })

    // IA local — traducción vía Qwen
    ipcMain.handle('ai:traducir', async (_e, text: string): Promise<string> => {
        await startLlamaServer()
        const fullPrompt =
            `<|im_start|>system\n` +
            `You are a professional translator. Translate the following text to English. Output ONLY the translation, nothing else.\n` +
            `<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n`
        return llamaComplete(fullPrompt, 256)
    })

    // Diagnóstico de daemons
    ipcMain.handle('daemon:status', () => ({
        llama: llamaState,
        llamaError,
        llamaLogs: llamaLogs.slice(-50).join('\n'),
    }))

    ipcMain.handle('daemon:test-translate', async (_e, text: string) => {
        const t0 = Date.now()
        try {
            await startLlamaServer()
            const fullPrompt =
                `<|im_start|>system\nTranslate to English. Output ONLY the translation.\n<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n`
            const result = await llamaComplete(fullPrompt, 256)
            return { ok: true, result, ms: Date.now() - t0 }
        } catch (err: any) {
            return { ok: false, error: err.message, ms: Date.now() - t0 }
        }
    })

    ipcMain.handle('daemon:test-llama', async (_e, text: string) => {
        const t0 = Date.now()
        try {
            await startLlamaServer()
            const result = await llamaComplete(text)
            return { ok: true, result, ms: Date.now() - t0 }
        } catch (err: any) {
            return { ok: false, error: err.message, ms: Date.now() - t0 }
        }
    })

    ipcMain.handle('daemon:restart-llama', () => {
        if (llamaServerProc) { llamaServerProc.kill(); llamaServerProc = null }
        llamaServerReady = false
        llamaServerStarting = null
        llamaState = 'off'
        llamaLogs = []
        startLlamaServer().catch(() => {})
        return true
    })
}
