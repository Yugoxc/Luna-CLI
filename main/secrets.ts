import { app } from 'electron'
import * as fs from 'fs'
import * as path from 'path'

function secretsPath (): string {
    return path.join(app.getPath('userData'), 'luna-secrets.json')
}

function loadAll (): Record<string, string> {
    try {
        return JSON.parse(fs.readFileSync(secretsPath(), 'utf-8'))
    } catch {
        return {}
    }
}

function persist (data: Record<string, string>): void {
    const file = secretsPath()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data))
    try { fs.chmodSync(file, 0o600) } catch {}
}

export function get (key: string): string | null {
    return loadAll()[key] ?? null
}

export function set (key: string, value: string): void {
    const data = loadAll()
    data[key] = value
    persist(data)
}

export function del (key: string): void {
    const data = loadAll()
    delete data[key]
    persist(data)
}
