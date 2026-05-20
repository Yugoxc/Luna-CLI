import { Component, EventEmitter, OnInit, OnDestroy, Output, ChangeDetectorRef } from '@angular/core'
import { ConfigService, AiProvider, LunaConfig } from '../services/config.service'
import { SecretsService } from '../services/secrets.service'

type SettingsTab = 'apariencia' | 'ia' | 'terminal' | 'recursos'

interface RecursosStatus {
    translatorBin: boolean; llamaBin: boolean; qwenModel: boolean
    helsinkiEs: boolean; helsinkiFr: boolean
}

interface ModelOption { id: string; label: string }

const FALLBACK_MODELS: Record<AiProvider, ModelOption[]> = {
    anthropic: [
        { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
        { id: 'claude-sonnet-4-5',         label: 'Claude Sonnet 4.5' },
        { id: 'claude-opus-4-5',           label: 'Claude Opus 4.5' },
    ],
    openai: [
        { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
        { id: 'gpt-4o',      label: 'GPT-4o' },
        { id: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
    ],
    deepseek: [
        { id: 'deepseek-chat',   label: 'DeepSeek Chat' },
        { id: 'deepseek-coder',  label: 'DeepSeek Coder' },
    ],
    ollama: [],
}

@Component({
    selector: 'app-settings-modal',
    template: `
        <div class="modal-overlay" (click)="close.emit()">
            <div class="modal" (click)="$event.stopPropagation()">

                <div class="modal-header">
                    <h2>Ajustes</h2>
                    <button class="btn-close" (click)="close.emit()">×</button>
                </div>

                <div class="modal-body">
                    <nav class="side-tabs">
                        <button *ngFor="let t of settingsTabs"
                            class="side-tab" [class.active]="activeTab === t.id"
                            (click)="activeTab = t.id">{{ t.label }}</button>
                    </nav>

                    <div class="panel">

                        <!-- Apariencia -->
                        <ng-container *ngIf="activeTab === 'apariencia'">
                            <div class="field">
                                <label>Tamaño de fuente</label>
                                <input type="number" [(ngModel)]="draft.appearance!.fontSize" min="8" max="24" />
                            </div>
                            <div class="field">
                                <label>Familia de fuente</label>
                                <input type="text" [(ngModel)]="draft.appearance!.fontFamily" />
                            </div>
                            <div class="field row">
                                <label>Vibrancy (macOS)</label>
                                <input type="checkbox" [(ngModel)]="draft.appearance!.vibrancy" />
                            </div>
                        </ng-container>

                        <!-- IA -->
                        <ng-container *ngIf="activeTab === 'ia'">
                            <div class="field">
                                <label>Proveedor</label>
                                <select [(ngModel)]="draft.ai!.provider" (ngModelChange)="onProviderChange($event)">
                                    <option value="anthropic">Anthropic</option>
                                    <option value="openai">OpenAI</option>
                                    <option value="deepseek">DeepSeek</option>
                                    <option value="ollama">Ollama (local)</option>
                                </select>
                            </div>

                            <div class="field" *ngIf="draft.ai!.provider !== 'ollama'">
                                <label>API Key</label>
                                <div class="input-row">
                                    <input [type]="showKey ? 'text' : 'password'"
                                        [(ngModel)]="apiKey"
                                        placeholder="sk-..."
                                        (ngModelChange)="testResult = null" />
                                    <button class="btn-eye" (click)="showKey = !showKey">
                                        {{ showKey ? '🙈' : '👁' }}
                                    </button>
                                </div>
                            </div>

                            <div class="field" *ngIf="draft.ai!.provider === 'ollama'">
                                <label>URL de Ollama</label>
                                <input type="text" [(ngModel)]="draft.ai!.ollamaUrl" />
                            </div>

                            <!-- Verificar → carga modelos -->
                            <div class="verify-row">
                                <button class="btn-verify" (click)="verifyAndLoadModels()" [disabled]="verifying">
                                    {{ verifying ? 'Verificando…' : 'Verificar API y cargar modelos' }}
                                </button>
                                <span class="verify-status ok" *ngIf="testResult === 'ok'">✓ Conectado</span>
                                <span class="verify-status err" *ngIf="testResult === 'err'">✗ {{ testError }}</span>
                            </div>

                            <!-- Selector de modelo — solo después de verificar -->
                            <div class="field" *ngIf="availableModels.length > 0">
                                <label>Modelo</label>
                                <select [(ngModel)]="draft.ai!.model">
                                    <option *ngFor="let m of availableModels" [value]="m.id">{{ m.label }}</option>
                                </select>
                            </div>
                            <div class="field" *ngIf="availableModels.length === 0 && testResult === 'ok'">
                                <label>Modelo (manual)</label>
                                <input type="text" [(ngModel)]="draft.ai!.model" placeholder="nombre del modelo" />
                            </div>

                            <div class="field row" style="margin-top:8px; border-top:1px solid var(--border); padding-top:12px;">
                                <label>Habilitar modo Agent</label>
                                <input type="checkbox" [(ngModel)]="draft.ai!.enableAgent" />
                            </div>
                            <p class="field-hint" *ngIf="!draft.ai!.enableAgent">El modo Agent requiere una API key externa y envía datos a la nube.</p>
                        </ng-container>

                        <!-- Recursos locales (IA offline) -->
                        <ng-container *ngIf="activeTab === 'recursos'">
                            <div class="resource-row" *ngFor="let r of recursosItems">
                                <span class="resource-icon" [class.ok]="r.ok">{{ r.ok ? '✓' : '✗' }}</span>
                                <div class="resource-info">
                                    <span class="resource-name">{{ r.name }}</span>
                                    <span class="resource-desc">{{ r.desc }}</span>
                                </div>
                            </div>

                            <!-- Diagnóstico de daemons -->
                            <div class="diag-section">
                                <div class="diag-header">
                                    <span>Daemons</span>
                                    <button class="btn-diag-refresh" (click)="refreshDaemonStatus()" [disabled]="diagLoading">↻</button>
                                </div>

                                <div class="diag-row">
                                    <span class="diag-label">LLM</span>
                                    <span class="diag-pill" [class]="'pill-' + daemonStatus.llama">{{ daemonStatus.llama }}</span>
                                    <span class="diag-err" *ngIf="daemonStatus.llamaError">{{ daemonStatus.llamaError }}</span>
                                    <button class="btn-diag-action" (click)="restartLlama()" *ngIf="daemonStatus.llama === 'error' || daemonStatus.llama === 'off'">Reiniciar</button>
                                </div>

                                <!-- Test traductor -->
                                <div class="diag-test">
                                    <span class="diag-test-label">Test traducción</span>
                                    <div class="diag-test-row">
                                        <input class="diag-input" [(ngModel)]="testTranslateInput" placeholder="Hola mundo" (keydown.enter)="runTestTranslate()" />
                                        <button class="btn-diag-action" (click)="runTestTranslate()" [disabled]="diagLoading">Probar</button>
                                    </div>
                                    <div class="diag-result" *ngIf="testTranslateResult" [class.diag-ok]="testTranslateResult.ok" [class.diag-fail]="!testTranslateResult.ok">
                                        {{ testTranslateResult.ok ? testTranslateResult.result : testTranslateResult.error }} <span class="diag-ms">{{ testTranslateResult.ms }}ms</span>
                                    </div>
                                </div>

                                <!-- Test llama -->
                                <div class="diag-test">
                                    <span class="diag-test-label">Test LLM</span>
                                    <div class="diag-test-row">
                                        <input class="diag-input" [(ngModel)]="testLlamaInput" placeholder="list files in current directory" (keydown.enter)="runTestLlama()" />
                                        <button class="btn-diag-action" (click)="runTestLlama()" [disabled]="diagLoading">Probar</button>
                                    </div>
                                    <div class="diag-result" *ngIf="testLlamaResult" [class.diag-ok]="testLlamaResult.ok" [class.diag-fail]="!testLlamaResult.ok">
                                        {{ testLlamaResult.ok ? testLlamaResult.result : testLlamaResult.error }} <span class="diag-ms">{{ testLlamaResult.ms }}ms</span>
                                    </div>
                                </div>

                                <!-- Logs -->
                                <div class="diag-logs-wrap" *ngIf="showLogs">
                                    <div class="diag-logs-title">Logs LLM</div>
                                    <pre class="diag-logs">{{ daemonStatus.llamaLogs }}</pre>
                                </div>
                                <button class="btn-diag-toggle-logs" (click)="showLogs = !showLogs">{{ showLogs ? 'Ocultar logs' : 'Ver logs' }}</button>
                            </div>
                        </ng-container>

                        <!-- Terminal -->
                        <ng-container *ngIf="activeTab === 'terminal'">
                            <div class="field">
                                <label>Shell</label>
                                <input type="text" [(ngModel)]="draft.terminal!.shell" />
                            </div>
                            <div class="field">
                                <label>Cursor</label>
                                <select [(ngModel)]="draft.terminal!.cursorStyle">
                                    <option value="bar">Barra</option>
                                    <option value="block">Bloque</option>
                                    <option value="underline">Subrayado</option>
                                </select>
                            </div>
                            <div class="field row">
                                <label>Cursor parpadeante</label>
                                <input type="checkbox" [(ngModel)]="draft.terminal!.cursorBlink" />
                            </div>
                        </ng-container>

                    </div>
                </div>

                <div class="modal-footer">
                    <button class="btn-cancel" (click)="close.emit()">Cancelar</button>
                    <button class="btn-save" (click)="save()">Guardar</button>
                </div>
            </div>
        </div>
    `,
    styles: [`
        .modal-overlay {
            position: fixed; inset: 0;
            background: rgba(0,0,0,0.6);
            display: flex; align-items: center; justify-content: center;
            z-index: 1000; backdrop-filter: blur(4px);
        }
        .modal {
            background: var(--bg-secondary);
            border: 1px solid var(--border);
            border-radius: 12px;
            width: 520px;
            max-height: 80vh;
            display: flex;
            flex-direction: column;
            box-shadow: 0 24px 80px rgba(0,0,0,0.6);
        }
        .modal-header {
            display: flex; align-items: center; justify-content: space-between;
            padding: 16px 20px 12px;
            border-bottom: 1px solid var(--border);
            h2 { margin: 0; font-size: 15px; font-weight: 600; color: var(--text-primary); }
        }
        .btn-close {
            background: none; border: none; color: var(--text-dim);
            font-size: 20px; cursor: pointer; line-height: 1; padding: 2px 6px; border-radius: 4px;
        }
        .btn-close:hover { color: var(--text-primary); background: rgba(255,255,255,0.05); }
        .modal-body { display: flex; flex: 1; min-height: 0; overflow: hidden; }
        .side-tabs {
            width: 120px; flex-shrink: 0;
            padding: 12px 8px;
            border-right: 1px solid var(--border);
            display: flex; flex-direction: column; gap: 2px;
        }
        .side-tab {
            background: none; border: none; color: var(--text-dim);
            text-align: left; padding: 8px 10px; border-radius: 6px;
            cursor: pointer; font-size: 12px; font-family: inherit;
        }
        .side-tab.active { background: var(--accent-subtle); color: var(--text-primary); }
        .side-tab:hover:not(.active) { background: rgba(255,255,255,0.05); }
        .panel { flex: 1; padding: 20px; overflow-y: auto; }
        .field {
            display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px;
        }
        .field.row { flex-direction: row; align-items: center; justify-content: space-between; }
        label { font-size: 11px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.5px; }
        input[type="text"],
        input[type="number"],
        input[type="password"],
        select {
            background: rgba(255,255,255,0.05);
            border: 1px solid var(--border);
            color: var(--text-primary);
            padding: 8px 10px;
            border-radius: 6px;
            font-size: 13px;
            font-family: inherit;
            outline: none;
            width: 100%;
            box-sizing: border-box;
        }
        input:focus, select:focus { border-color: var(--accent); }
        input[type="checkbox"] { width: auto; cursor: pointer; accent-color: var(--accent); }
        select { cursor: pointer; }
        .input-row { display: flex; gap: 6px; }
        .input-row input { flex: 1; }
        .btn-eye {
            background: rgba(255,255,255,0.07); border: 1px solid var(--border);
            border-radius: 6px; cursor: pointer; padding: 0 10px; font-size: 14px;
            flex-shrink: 0;
        }
        .verify-row {
            display: flex; align-items: center; gap: 10px; margin-bottom: 16px;
        }
        .btn-verify {
            background: rgba(124,58,237,0.15); border: 1px solid var(--accent);
            color: var(--accent); padding: 8px 14px; border-radius: 6px;
            cursor: pointer; font-size: 12px; font-family: inherit;
            white-space: nowrap; flex-shrink: 0;
        }
        .btn-verify:disabled { opacity: 0.5; cursor: default; }
        .btn-verify:not(:disabled):hover { background: rgba(124,58,237,0.25); }
        .verify-status { font-size: 12px; }
        .field-hint { font-size: 11px; color: var(--text-dim); margin: -8px 0 12px; }
        .verify-status.ok { color: #34D399; }
        .verify-status.err { color: #F87171; }
        .modal-footer {
            padding: 12px 20px; border-top: 1px solid var(--border);
            display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0;
        }
        .btn-cancel {
            background: none; border: 1px solid var(--border);
            color: var(--text-dim); padding: 8px 16px; border-radius: 6px;
            cursor: pointer; font-family: inherit; font-size: 13px;
        }
        .btn-cancel:hover { border-color: rgba(255,255,255,0.2); color: var(--text-primary); }
        .btn-save {
            background: var(--accent); border: none;
            color: #fff; padding: 8px 18px; border-radius: 6px;
            cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 500;
        }
        .btn-save:hover { background: var(--accent-hover); }

        /* Recursos locales */
        .resource-row {
            display: flex; align-items: flex-start; gap: 10px;
            padding: 10px 12px; border: 1px solid var(--border);
            border-radius: 8px; margin-bottom: 8px;
        }
        .resource-icon {
            font-size: 13px; font-weight: 600; flex-shrink: 0;
            width: 16px; text-align: center; color: #F87171; padding-top: 1px;
        }
        .resource-icon.ok { color: #34D399; }
        .resource-info { display: flex; flex-direction: column; gap: 2px; }
        .resource-name { font-size: 13px; color: var(--text-primary); font-weight: 500; font-family: monospace; }
        .resource-desc { font-size: 11px; color: var(--text-dim); }

        /* Diagnóstico */
        .diag-section { margin-top: 16px; border-top: 1px solid var(--border); padding-top: 12px; display: flex; flex-direction: column; gap: 8px; }
        .diag-header { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.05em; }
        .btn-diag-refresh { background: none; border: 1px solid var(--border); color: var(--text-dim); border-radius: 4px; padding: 2px 7px; font-size: 13px; cursor: pointer; &:hover { color: var(--text-primary); } }
        .diag-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
        .diag-label { color: var(--text-dim); flex-shrink: 0; width: 90px; }
        .diag-pill { padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
        .pill-off      { background: rgba(255,255,255,0.06); color: #9CA3AF; }
        .pill-starting { background: rgba(251,191,36,0.15);  color: #FBB024; }
        .pill-ready    { background: rgba(52,211,153,0.15);  color: #34D399; }
        .pill-error    { background: rgba(248,113,113,0.15); color: #F87171; }
        .diag-err { font-size: 10px; color: #F87171; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .btn-diag-action { background: rgba(255,255,255,0.07); border: 1px solid var(--border); color: var(--text-primary); border-radius: 4px; padding: 3px 10px; font-size: 11px; cursor: pointer; flex-shrink: 0; &:hover { background: rgba(255,255,255,0.12); } &:disabled { opacity: 0.4; cursor: default; } }
        .diag-test { display: flex; flex-direction: column; gap: 5px; }
        .diag-test-label { font-size: 11px; color: var(--text-dim); }
        .diag-test-row { display: flex; gap: 6px; }
        .diag-input { flex: 1; background: rgba(255,255,255,0.05); border: 1px solid var(--border); border-radius: 5px; color: var(--text-primary); padding: 5px 8px; font-size: 12px; outline: none; &:focus { border-color: var(--accent); } }
        .diag-result { font-size: 11px; padding: 6px 8px; border-radius: 5px; font-family: monospace; word-break: break-all; }
        .diag-ok   { background: rgba(52,211,153,0.08); color: #34D399; }
        .diag-fail { background: rgba(248,113,113,0.08); color: #F87171; }
        .diag-ms { opacity: 0.6; margin-left: 6px; font-size: 10px; }
        .diag-logs-wrap { display: flex; flex-direction: column; gap: 4px; }
        .diag-logs-title { font-size: 10px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.05em; }
        .diag-logs { background: rgba(0,0,0,0.3); border: 1px solid var(--border); border-radius: 4px; padding: 8px; font-size: 10px; color: #9CA3AF; max-height: 140px; overflow-y: auto; white-space: pre-wrap; word-break: break-all; margin: 0; }
        .btn-diag-toggle-logs { align-self: flex-start; background: none; border: none; color: var(--accent); font-size: 11px; cursor: pointer; padding: 0; &:hover { text-decoration: underline; } }
    `],
})
export class SettingsModalComponent implements OnInit, OnDestroy {
    @Output() close = new EventEmitter<void>()

    activeTab: SettingsTab = 'apariencia'
    draft: Partial<LunaConfig> = {}
    apiKey = ''
    showKey = false
    verifying = false
    testResult: 'ok' | 'err' | null = null
    testError = ''
    availableModels: ModelOption[] = []

    recursosItems: { name: string; desc: string; ok: boolean }[] = []

    daemonStatus = { llama: 'off', llamaError: '', llamaLogs: '' }
    diagLoading = false
    private pollTimer: ReturnType<typeof setInterval> | null = null
    showLogs = false
    testTranslateInput = 'Hola mundo'
    testTranslateResult: { ok: boolean; result?: string; error?: string; ms: number } | null = null
    testLlamaInput = 'list files in current directory'
    testLlamaResult: { ok: boolean; result?: string; error?: string; ms: number } | null = null

    settingsTabs = [
        { id: 'apariencia' as SettingsTab, label: 'Apariencia' },
        { id: 'ia'         as SettingsTab, label: 'IA'         },
        { id: 'terminal'   as SettingsTab, label: 'Terminal'   },
        { id: 'recursos'   as SettingsTab, label: 'Recursos'   },
    ]

    constructor (
        private config: ConfigService,
        private secrets: SecretsService,
        private cdr: ChangeDetectorRef,
    ) {}

    async ngOnInit (): Promise<void> {
        const cfg = this.config.config
        this.draft = {
            appearance: { ...cfg.appearance },
            terminal:   { ...cfg.terminal },
            ai:         { ...cfg.ai },
        }
        const provider = cfg.ai.provider
        this.apiKey = (await this.secrets.get(`luna-ai-key-${provider}`)) ?? ''
        const rs = await window.luna.ai.recursosStatus()
        this.recursosItems = [
            { name: 'llama-server',    desc: 'Servidor de inferencia LLM (ARM64)',        ok: rs.llamaBin   },
            { name: 'Qwen 2.5-Coder', desc: 'Modelo GGUF — traducción y comandos Shell', ok: rs.qwenModel  },
        ]
        this.refreshDaemonStatus()
        this.pollTimer = setInterval(() => this.refreshDaemonStatus(), 2000)
    }

    ngOnDestroy (): void {
        if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null }
    }

    async refreshDaemonStatus (): Promise<void> {
        this.daemonStatus = await window.luna.daemon.status()
        this.cdr.detectChanges()
    }

    async runTestTranslate (): Promise<void> {
        if (this.diagLoading || !this.testTranslateInput.trim()) return
        this.diagLoading = true
        this.testTranslateResult = null
        this.cdr.detectChanges()
        this.testTranslateResult = await window.luna.daemon.testTranslate(this.testTranslateInput.trim())
        await this.refreshDaemonStatus()
        this.diagLoading = false
        this.cdr.detectChanges()
    }

    async runTestLlama (): Promise<void> {
        if (this.diagLoading || !this.testLlamaInput.trim()) return
        this.diagLoading = true
        this.testLlamaResult = null
        this.cdr.detectChanges()
        this.testLlamaResult = await window.luna.daemon.testLlama(this.testLlamaInput.trim())
        await this.refreshDaemonStatus()
        this.diagLoading = false
        this.cdr.detectChanges()
    }

    async restartLlama (): Promise<void> {
        await window.luna.daemon.restartLlama()
        setTimeout(() => this.refreshDaemonStatus(), 2000)
    }

    onProviderChange (provider: AiProvider): void {
        this.testResult = null
        this.availableModels = []
        this.draft.ai!.model = FALLBACK_MODELS[provider]?.[0]?.id ?? ''
        this.secrets.get(`luna-ai-key-${provider}`).then(k => { this.apiKey = k ?? '' })
    }

    async verifyAndLoadModels (): Promise<void> {
        this.verifying = true
        this.testResult = null
        this.availableModels = []
        try {
            const provider = this.draft.ai!.provider as AiProvider
            const key = this.apiKey.trim()

            if (provider !== 'ollama' && key) {
                await this.secrets.set(`luna-ai-key-${provider}`, key)
            }

            this.availableModels = await this.fetchModels(provider, key)
            this.testResult = 'ok'

            // si el modelo actual no está en la lista, selecciona el primero
            if (this.availableModels.length > 0 && !this.availableModels.find(m => m.id === this.draft.ai!.model)) {
                this.draft.ai!.model = this.availableModels[0].id
            }
        } catch (err: any) {
            this.testResult = 'err'
            this.testError = err.message ?? String(err)
            this.availableModels = FALLBACK_MODELS[this.draft.ai!.provider as AiProvider] ?? []
        } finally {
            this.verifying = false
        }
    }

    private async fetchModels (provider: AiProvider, key: string): Promise<ModelOption[]> {
        if (provider === 'anthropic') {
            if (!key) throw new Error('API key vacía')
            const res = await fetch('https://api.anthropic.com/v1/models', {
                headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            })
            if (!res.ok) throw new Error(`Anthropic: ${res.status} ${res.statusText}`)
            const data = await res.json()
            return (data.data ?? []).map((m: any) => ({ id: m.id, label: m.display_name ?? m.id }))
        }

        if (provider === 'openai') {
            if (!key) throw new Error('API key vacía')
            const res = await fetch('https://api.openai.com/v1/models', {
                headers: { authorization: `Bearer ${key}` },
            })
            if (!res.ok) throw new Error(`OpenAI: ${res.status} ${res.statusText}`)
            const data = await res.json()
            const chat = (data.data ?? []).filter((m: any) => m.id.startsWith('gpt-'))
            return chat.map((m: any) => ({ id: m.id, label: m.id }))
        }

        if (provider === 'deepseek') {
            if (!key) throw new Error('API key vacía')
            const res = await fetch('https://api.deepseek.com/v1/models', {
                headers: { authorization: `Bearer ${key}` },
            })
            if (!res.ok) throw new Error(`DeepSeek: ${res.status} ${res.statusText}`)
            const data = await res.json()
            return (data.data ?? []).map((m: any) => ({ id: m.id, label: m.id }))
        }

        if (provider === 'ollama') {
            const url = this.draft.ai!.ollamaUrl ?? 'http://localhost:11434'
            const res = await fetch(`${url}/api/tags`)
            if (!res.ok) throw new Error(`Ollama: ${res.status} ${res.statusText}`)
            const data = await res.json()
            return (data.models ?? []).map((m: any) => ({ id: m.name, label: m.name }))
        }

        return FALLBACK_MODELS[provider] ?? []
    }

    async save (): Promise<void> {
        this.config.save(this.draft)
        const provider = this.draft.ai?.provider ?? this.config.config.ai.provider
        if (this.apiKey.trim() && provider !== 'ollama') {
            await this.secrets.set(`luna-ai-key-${provider}`, this.apiKey.trim())
        }
        this.close.emit()
    }
}
