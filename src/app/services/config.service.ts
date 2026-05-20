import { Injectable } from '@angular/core'
import { BehaviorSubject } from 'rxjs'

export type AiProvider = 'openai' | 'anthropic' | 'deepseek' | 'ollama'

export interface LunaConfig {
    appearance: {
        fontSize: number
        fontFamily: string
        vibrancy: boolean
    }
    terminal: {
        shell: string
        args: string[]
        env: Record<string, string>
        cursorStyle: 'block' | 'bar' | 'underline'
        cursorBlink: boolean
    }
    ai: {
        provider: AiProvider
        model: string
        ollamaUrl: string
        enableAgent: boolean
    }
}

const DEFAULTS: LunaConfig = {
    appearance: {
        fontSize: 13,
        fontFamily: 'MesloLGS NF, Cascadia Code, JetBrains Mono, Menlo, monospace',
        vibrancy: true,
    },
    terminal: {
        shell: '/bin/zsh',
        args: [],
        env: {},
        cursorStyle: 'bar',
        cursorBlink: true,
    },
    ai: {
        provider: 'anthropic',
        model: 'claude-haiku-4-5-20251001',
        ollamaUrl: 'http://localhost:11434',
        enableAgent: false,
    },
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
    config$ = new BehaviorSubject<LunaConfig>(DEFAULTS)

    get config (): LunaConfig {
        return this.config$.value
    }

    async load (): Promise<void> {
        try {
            const raw = localStorage.getItem('luna-config')
            if (raw) {
                const saved = JSON.parse(raw) as Partial<LunaConfig>
                this.config$.next(this.merge(DEFAULTS, saved))
            }
        } catch {
            this.config$.next(DEFAULTS)
        }
    }

    save (partial: Partial<LunaConfig>): void {
        const next = this.merge(this.config$.value, partial)
        this.config$.next(next)
        localStorage.setItem('luna-config', JSON.stringify(next))
    }

    private merge (base: LunaConfig, override: Partial<LunaConfig>): LunaConfig {
        return {
            appearance: { ...base.appearance, ...(override.appearance ?? {}) },
            terminal: { ...base.terminal, ...(override.terminal ?? {}) },
            ai: { ...base.ai, ...(override.ai ?? {}) },
        }
    }
}
