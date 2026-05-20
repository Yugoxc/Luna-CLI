import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked, ChangeDetectorRef, NgZone } from '@angular/core'
import { Subscription } from 'rxjs'
import { TabService } from '../services/tab.service'
import { SecretsService } from '../services/secrets.service'
import { ConfigService } from '../services/config.service'
import { PtyService } from '../services/pty.service'
import { TraduccionService } from '../services/traduccion.service'
import { VpsService } from '../services/vps.service'

type BridgeMode = 'off' | 'agent' | 'translate' | 'vps'

interface AgentStep {
    cmd: string
    desc: string
    status: 'pending' | 'running' | 'done' | 'error'
}

interface AgentPlan {
    goal: string
    steps: AgentStep[]
}

interface ChatMessage {
    role: 'user' | 'assistant'
    text: string
    plan?: AgentPlan
    steppingActive?: boolean
    currentStep?: number
}

interface HistoryEntry {
    input: string
    output: string
    mode: BridgeMode
    type?: 'cmd' | 'msg'
    ts: Date
    elapsed: number
}

@Component({
    selector: 'app-bridge-panel',
    template: `
        <div class="bridge-panel" [class.has-content]="hasContent">

            <!-- Acordeón: chat agent o historial shell/translate -->
            <div class="accordion" *ngIf="hasContent" #scrollArea>

                <!-- Mensajes del agente -->
                <ng-container *ngIf="mode === 'agent'">
                    <div
                        *ngFor="let msg of agentMessages; let i = index"
                        class="msg"
                        [class.msg-user]="msg.role === 'user'"
                        [class.msg-ai]="msg.role === 'assistant'"
                    >
                        <!-- Mensaje de texto -->
                        <span *ngIf="!msg.plan" class="msg-text">{{ msg.text }}</span>

                        <!-- Plan dentro del mensaje -->
                        <div *ngIf="msg.plan" class="plan-wrap">
                            <div class="plan-goal-label">{{ msg.plan.goal }}</div>
                            <div
                                class="step-row"
                                *ngFor="let step of msg.plan.steps; let si = index"
                                [class.step-current]="msg.steppingActive && si === msg.currentStep"
                                [class.step-done]="step.status === 'done'"
                                [class.step-error]="step.status === 'error'"
                            >
                                <span class="step-num">{{ si + 1 }}</span>
                                <div class="step-body">
                                    <span class="step-desc">{{ step.desc }}</span>
                                    <code class="step-cmd">{{ step.cmd }}</code>
                                </div>
                                <span class="step-status">
                                    <ng-container [ngSwitch]="step.status">
                                        <span *ngSwitchCase="'done'" style="color:#34D399">✓</span>
                                        <span *ngSwitchCase="'error'" style="color:#F87171">✗</span>
                                        <span *ngSwitchCase="'running'">⋯</span>
                                    </ng-container>
                                </span>
                            </div>

                            <!-- Acciones del plan -->
                            <div class="plan-actions" *ngIf="!msg.steppingActive">
                                <button class="btn-action btn-run-all" (click)="runAll(msg)">▶ Ejecutar todo</button>
                                <button class="btn-action btn-step" (click)="startStepping(msg)">↓ Paso a paso</button>
                            </div>

                            <!-- Control paso a paso -->
                            <div class="plan-actions" *ngIf="msg.steppingActive">
                                <span class="step-label">Paso {{ (msg.currentStep ?? 0) + 1 }} / {{ msg.plan.steps.length }}</span>
                                <button
                                    class="btn-action btn-run-step"
                                    (click)="runCurrentStep(msg)"
                                    [disabled]="msg.plan.steps[msg.currentStep ?? 0]?.status === 'done' || msg.plan.steps[msg.currentStep ?? 0]?.status === 'running'"
                                >▶ Ejecutar</button>
                                <button
                                    class="btn-action btn-next"
                                    (click)="nextStep(msg)"
                                    [disabled]="msg.plan.steps[msg.currentStep ?? 0]?.status !== 'done'"
                                >{{ (msg.currentStep ?? 0) >= msg.plan.steps.length - 1 ? 'Finalizar' : 'Siguiente →' }}</button>
                            </div>
                        </div>
                    </div>
                </ng-container>

                <!-- Historial shell / translate -->
                <ng-container *ngIf="mode !== 'agent'">
                    <div class="history-entry" *ngFor="let h of history | slice:-8" [class.h-msg]="h.type === 'msg'">
                        <span class="h-input">{{ h.input }}</span>
                        <span class="h-arrow">→</span>
                        <code class="h-output" *ngIf="h.type !== 'msg'">{{ h.output }}</code>
                        <span class="h-output h-output-msg" *ngIf="h.type === 'msg'">{{ h.output }}</span>
                        <span class="h-elapsed">{{ h.elapsed | number:'1.0-0' }}ms</span>
                        <button class="btn-send-term" *ngIf="h.type !== 'msg'" title="Enviar a terminal" (click)="sendToTerminal(h.output)">↵</button>
                    </div>
                </ng-container>
            </div>

            <!-- Barra principal siempre visible -->
            <div class="bridge-bar">
                <div class="mode-group">
                    <button
                        *ngFor="let m of modes"
                        class="mode-btn"
                        [class.active]="mode === m.value"
                        (mousedown)="$event.preventDefault(); setMode(m.value)"
                    >{{ m.label }}</button>
                </div>
                <input
                    class="bridge-input"
                    [(ngModel)]="inputText"
                    (keydown.enter)="send()"
                    [placeholder]="placeholder"
                    [disabled]="loading || mode === 'off'"
                />
                <button class="btn-send" [class.btn-loading]="loading" (click)="send()" [disabled]="loading || mode === 'off' || !inputText.trim()">
                    <span *ngIf="!loading">↵</span>
                    <span *ngIf="loading" class="dots"><span>.</span><span>.</span><span>.</span></span>
                </button>
                <button
                    class="btn-toggle"
                    *ngIf="hasData"
                    (click)="accordionOpen = !accordionOpen"
                    [title]="accordionOpen ? 'Ocultar' : 'Mostrar'"
                >{{ accordionOpen ? '▾' : '▴' }}</button>
            </div>
        </div>
    `,
    styles: [`
        .bridge-panel {
            flex-shrink: 0;
            background: var(--bg-secondary);
            border-top: 1px solid var(--border);
            display: flex;
            flex-direction: column;
        }
        .accordion {
            overflow-y: auto;
            max-height: 0;
            transition: max-height 0.2s ease;
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 0 10px;
        }
        .bridge-panel.has-content .accordion {
            max-height: 320px;
            padding: 8px 10px 6px;
        }

        /* Mensajes de chat */
        .msg {
            display: flex;
            max-width: 90%;
            animation: fadeIn 0.15s ease;
        }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; } }
        .msg-user {
            align-self: flex-end;
            margin-left: auto;
        }
        .msg-ai {
            align-self: flex-start;
        }
        .msg-text {
            font-size: 12px;
            padding: 6px 10px;
            border-radius: 8px;
            line-height: 1.4;
            word-break: break-word;
        }
        .msg-user .msg-text {
            background: var(--accent);
            color: #fff;
            border-bottom-right-radius: 3px;
        }
        .msg-ai .msg-text {
            background: rgba(255,255,255,0.07);
            color: var(--text-primary);
            border-bottom-left-radius: 3px;
        }

        /* Plan dentro de mensaje */
        .plan-wrap {
            background: rgba(255,255,255,0.04);
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 8px;
            display: flex;
            flex-direction: column;
            gap: 3px;
            min-width: 280px;
            max-width: 520px;
        }
        .plan-goal-label {
            font-size: 11px;
            color: var(--accent);
            font-weight: 600;
            margin-bottom: 2px;
        }
        .step-row {
            display: flex;
            align-items: flex-start;
            gap: 7px;
            padding: 4px 6px;
            border-radius: 4px;
            border: 1px solid transparent;
            transition: background 0.1s;
            &.step-current {
                background: rgba(124,58,237,0.1);
                border-color: var(--accent);
            }
            &.step-done { opacity: 0.5; }
            &.step-error {
                background: rgba(248,113,113,0.08);
                border-color: rgba(248,113,113,0.4);
            }
        }
        .step-num {
            font-size: 10px;
            color: var(--accent);
            font-weight: 600;
            width: 12px;
            flex-shrink: 0;
            padding-top: 2px;
        }
        .step-body {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 1px;
        }
        .step-desc { font-size: 10px; color: var(--text-dim); }
        .step-cmd {
            font-size: 11px;
            color: var(--text-primary);
            font-family: monospace;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .step-status { font-size: 12px; flex-shrink: 0; width: 14px; text-align: center; }

        .plan-actions {
            display: flex;
            align-items: center;
            gap: 5px;
            padding-top: 5px;
            border-top: 1px solid var(--border);
            margin-top: 2px;
        }
        .step-label { font-size: 10px; color: var(--text-dim); flex-shrink: 0; }
        .btn-action {
            border: none;
            border-radius: 4px;
            font-size: 11px;
            padding: 3px 10px;
            cursor: pointer;
            &:disabled { opacity: 0.35; cursor: default; }
        }
        .btn-run-all { background: var(--accent); color: #fff; &:not(:disabled):hover { opacity: 0.85; } }
        .btn-step { background: rgba(255,255,255,0.06); color: var(--text-primary); border: 1px solid var(--border); &:hover { background: rgba(255,255,255,0.1); } }
        .btn-run-step { background: var(--accent); color: #fff; &:not(:disabled):hover { opacity: 0.85; } }
        .btn-next { background: rgba(255,255,255,0.06); color: var(--text-primary); border: 1px solid var(--border); &:not(:disabled):hover { background: rgba(255,255,255,0.1); } }

        /* Historial */
        .history-entry {
            display: flex;
            gap: 8px;
            font-size: 11px;
            align-items: flex-start;
        }
        .h-input { color: var(--text-dim); flex-shrink: 0; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .h-arrow { color: var(--accent); flex-shrink: 0; }
        .h-output { color: var(--text-primary); word-break: break-word; flex: 1; font-family: monospace; font-size: 11px; }
        .h-output-msg { font-family: inherit; font-size: 12px; color: #C4B5FD; }
        .h-msg { background: rgba(167,139,250,0.05); border-radius: 5px; }
        .h-elapsed { color: var(--text-dim); font-size: 10px; flex-shrink: 0; opacity: 0.7; white-space: nowrap; }
        .btn-send-term {
            flex-shrink: 0;
            background: none;
            border: 1px solid var(--border);
            color: var(--accent);
            padding: 1px 5px;
            border-radius: 3px;
            font-size: 10px;
            cursor: pointer;
            line-height: 1.4;
            &:hover { background: var(--accent-subtle); }
        }

        /* Barra de input */
        .bridge-bar {
            display: flex;
            align-items: center;
            height: var(--bridge-height);
            padding: 0 8px;
            gap: 6px;
            flex-shrink: 0;
        }
        .mode-group { display: flex; gap: 2px; flex-shrink: 0; }
        .mode-btn {
            background: none;
            border: 1px solid var(--border);
            color: var(--text-dim);
            padding: 4px 10px;
            border-radius: 4px;
            font-size: 11px;
            cursor: pointer;
            transition: all 0.1s;
            &.active {
                background: var(--accent-subtle);
                border-color: var(--accent);
                color: var(--text-primary);
            }
        }
        .bridge-input {
            flex: 1;
            background: rgba(255,255,255,0.05);
            border: 1px solid var(--border);
            border-radius: 6px;
            color: var(--text-primary);
            padding: 6px 10px;
            font-size: 13px;
            outline: none;
            &:focus { border-color: var(--accent); }
            &:disabled { opacity: 0.4; }
        }
        .btn-send {
            background: var(--accent);
            border: none;
            color: #fff;
            width: 32px;
            height: 28px;
            border-radius: 6px;
            cursor: pointer;
            font-size: 14px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            &:disabled { opacity: 0.4; cursor: default; }
            &:not(:disabled):hover { background: var(--accent-hover); }
            &.btn-loading { background: var(--accent); opacity: 0.85; }
        }
        .dots {
            display: flex;
            gap: 2px;
            align-items: center;
            span {
                font-size: 16px;
                line-height: 1;
                animation: blink 1.2s infinite;
                &:nth-child(2) { animation-delay: 0.2s; }
                &:nth-child(3) { animation-delay: 0.4s; }
            }
        }
        @keyframes blink {
            0%, 80%, 100% { opacity: 0.2; }
            40% { opacity: 1; }
        }
        .btn-toggle {
            background: none;
            border: none;
            color: var(--text-dim);
            cursor: pointer;
            font-size: 14px;
            padding: 0 4px;
            flex-shrink: 0;
            &:hover { color: var(--text-primary); }
        }
    `],
})
export class BridgePanelComponent implements OnInit, OnDestroy, AfterViewChecked {
    @ViewChild('scrollArea') scrollAreaRef?: ElementRef<HTMLDivElement>

    mode: BridgeMode = 'agent'
    inputText = ''
    loading = false
    accordionOpen = true

    private tabSub?: Subscription
    private historyByTab    = new Map<string, HistoryEntry[]>()
    private agentMsgByTab   = new Map<string, ChatMessage[]>()
    private apiHistByTab    = new Map<string, { role: 'user' | 'assistant'; content: string }[]>()

    get history (): HistoryEntry[] {
        const id = this.tabs.activeTab$.value?.id
        return id ? (this.historyByTab.get(`${id}-${this.mode}`) ?? []) : []
    }

    get agentMessages (): ChatMessage[] {
        const id = this.tabs.activeTab$.value?.id
        return id ? (this.agentMsgByTab.get(id) ?? []) : []
    }

    private get apiHistory (): { role: 'user' | 'assistant'; content: string }[] {
        const id = this.tabs.activeTab$.value?.id
        return id ? (this.apiHistByTab.get(id) ?? []) : []
    }

    private pushHistory (entry: HistoryEntry): void {
        const id = this.tabs.activeTab$.value?.id
        if (!id) return
        const key = `${id}-${entry.mode}`
        const arr = this.historyByTab.get(key) ?? []
        arr.push(entry)
        this.historyByTab.set(key, arr)
    }

    private pushAgentMsg (msg: ChatMessage): void {
        const id = this.tabs.activeTab$.value?.id
        if (!id) return
        const arr = this.agentMsgByTab.get(id) ?? []
        arr.push(msg)
        this.agentMsgByTab.set(id, arr)
    }

    private pushApiHistory (entry: { role: 'user' | 'assistant'; content: string }): void {
        const id = this.tabs.activeTab$.value?.id
        if (!id) return
        const arr = this.apiHistByTab.get(id) ?? []
        arr.push(entry)
        this.apiHistByTab.set(id, arr)
    }

    modes: { value: BridgeMode; label: string }[] = [
        { value: 'off', label: 'Off' },
    ]

    get hasData (): boolean {
        if (this.mode === 'agent') return this.agentMessages.length > 0
        return this.history.length > 0
    }

    get hasContent (): boolean {
        return this.hasData && this.accordionOpen
    }

    get placeholder (): string {
        if (this.mode === 'off')       return 'Panel IA desactivado'
        if (this.mode === 'agent') {
            return this.agentMessages.length > 0 ? 'Responde o haz una pregunta…' : 'Describe la tarea a ejecutar…'
        }
        if (this.mode === 'translate') return 'Escribe en español o francés → traducción local offline…'
        if (this.mode === 'vps')       return 'Describe el problema del servidor en español…'
        return ''
    }

    constructor (
        private tabs: TabService,
        private secrets: SecretsService,
        private config: ConfigService,
        private pty: PtyService,
        private cdr: ChangeDetectorRef,
        private zone: NgZone,
        private traduccion: TraduccionService,
        private vps: VpsService,
    ) {}

    ngOnInit (): void {
        document.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.metaKey && e.key === 'b') {
                e.preventDefault()
                this.accordionOpen = !this.accordionOpen
            }
        })
        this.tabSub = this.tabs.activeTab$.subscribe(() => this.cdr.detectChanges())
        this.loadVisibleModes()
    }

    ngOnDestroy (): void {
        this.tabSub?.unsubscribe()
    }

    private async loadVisibleModes (): Promise<void> {
        const cfg = this.config.config.ai
        const hasApiKey = cfg.provider === 'ollama'
            || !!(await this.secrets.get(`luna-ai-key-${cfg.provider}`))
        const rs = await this.vps.recursosStatus()
        const hasLlm    = rs.llamaBin && rs.qwenModel
        const showAgent = cfg.enableAgent && hasApiKey

        this.modes = [
            { value: 'off',       label: 'Off'       },
            ...(showAgent ? [{ value: 'agent' as BridgeMode,     label: 'Agent'     }] : []),
            ...(hasLlm    ? [{ value: 'translate' as BridgeMode, label: 'Translate' }] : []),
            ...(hasLlm    ? [{ value: 'vps' as BridgeMode,       label: 'Shell'     }] : []),
        ]

        if (!this.modes.find(m => m.value === this.mode)) {
            this.mode = 'off'
        }
        this.cdr.detectChanges()
    }

    ngAfterViewChecked (): void {
        this.scrollToBottom()
    }

    private scrollToBottom (): void {
        const el = this.scrollAreaRef?.nativeElement
        if (el) el.scrollTop = el.scrollHeight
    }

    setMode (m: BridgeMode): void {
        this.mode = m
        this.cdr.detectChanges()
    }

    sendToTerminal (output: string): void {
        const activeTab = this.tabs.activeTab$.value
        if (activeTab) this.pty.write(activeTab.activePaneId, output)
    }

    send (): void {
        const text = this.inputText.trim()
        if (!text || this.loading || this.mode === 'off') return
        this.loading = true

        this.zone.run(async () => {
            const t0 = Date.now()
            try {
                if (this.mode === 'vps') {
                    const activeTab = this.tabs.activeTab$.value
                    const cwd = activeTab?.panes.find(p => p.id === activeTab.activePaneId)?.cwd ?? activeTab?.cwd
                    const files = cwd ? await window.luna.fs.readdir(cwd) : []
                    const fileList = files.slice(0, 40).map(f => f.isFile ? f.name : f.name + '/').join('\n')
                    const res = await this.vps.generarComando(text, cwd, fileList)
                    this.pushHistory({ input: text, output: res.content, mode: this.mode, type: res.type, ts: new Date(), elapsed: Date.now() - t0 })
                    this.accordionOpen = true
                    if (res.type === 'cmd' && activeTab) this.pty.write(activeTab.activePaneId, res.content)
                } else if (this.mode === 'translate') {
                    const result = await this.traduccion.traducir(text)
                    this.pushHistory({ input: text, output: result, mode: this.mode, ts: new Date(), elapsed: Date.now() - t0 })
                    this.accordionOpen = true
                    const activeTab = this.tabs.activeTab$.value
                    if (activeTab) this.pty.write(activeTab.activePaneId, result + '\r')
                } else if (this.mode === 'agent') {
                    await this.agentSend(text)
                }
                this.inputText = ''
            } catch (err: any) {
                if (this.mode === 'agent') {
                    this.pushAgentMsg({ role: 'assistant', text: `Error: ${err.message}` })
                } else {
                    this.pushHistory({ input: text, output: `Error: ${err.message}`, mode: this.mode, ts: new Date(), elapsed: Date.now() - t0 })
                }
            } finally {
                this.loading = false
                this.cdr.detectChanges()
            }
        })
    }

    private async agentSend (text: string): Promise<void> {
        this.pushAgentMsg({ role: 'user', text })
        this.pushApiHistory({ role: 'user', content: text })
        this.accordionOpen = true

        const raw = await this.callAi(text)
        this.pushApiHistory({ role: 'assistant', content: raw })

        // Intentar parsear como plan JSON
        const match = raw.match(/\{[\s\S]*\}/)
        if (match) {
            try {
                const parsed = JSON.parse(match[0]) as { goal?: string; steps?: { cmd: string; desc: string }[] }
                if (parsed.goal && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
                    const plan: AgentPlan = {
                        goal: parsed.goal,
                        steps: parsed.steps.map(s => ({ ...s, status: 'pending' as const })),
                    }
                    this.pushAgentMsg({ role: 'assistant', text: parsed.goal, plan })
                    return
                }
            } catch {}
        }

        // Respuesta de texto (pregunta o aclaración)
        this.pushAgentMsg({ role: 'assistant', text: raw })
    }

    runAll (msg: ChatMessage): void {
        if (!msg.plan) return
        const activeTab = this.tabs.activeTab$.value
        if (!activeTab) return

        // Enviar cada comando al PTY secuencialmente — se encolan en el buffer del shell
        for (const step of msg.plan.steps) {
            this.pty.write(activeTab.activePaneId, step.cmd + '\r')
            step.status = 'done'
        }
    }

    startStepping (msg: ChatMessage): void {
        if (!msg.plan) return
        msg.steppingActive = true
        msg.currentStep = 0
    }

    runCurrentStep (msg: ChatMessage): void {
        if (!msg.plan) return
        const step = msg.plan.steps[msg.currentStep ?? 0]
        if (!step || step.status === 'done') return
        const activeTab = this.tabs.activeTab$.value
        if (!activeTab) return

        step.status = 'running'
        this.pty.write(activeTab.activePaneId, step.cmd + '\r')
        setTimeout(() => { if (step.status === 'running') step.status = 'done' }, 400)
    }

    nextStep (msg: ChatMessage): void {
        if (!msg.plan) return
        const idx = msg.currentStep ?? 0
        if (idx >= msg.plan.steps.length - 1) {
            msg.steppingActive = false
        } else {
            msg.currentStep = idx + 1
        }
    }

    private async callAi (text: string): Promise<string> {
        const cfg = this.config.config.ai
        const apiKey = await this.secrets.get(`luna-ai-key-${cfg.provider}`)

        const systemPrompt = `You are a terminal automation agent. The user describes tasks to run in a Unix shell.

If you need clarification before generating a plan, ask a short and specific question in the same language the user used.

If you have enough information, respond ONLY with a JSON object (no markdown, no extra text):
{
  "goal": "brief one-line description",
  "steps": [
    { "cmd": "exact shell command", "desc": "what this step does" }
  ]
}

One command per step. No &&, no semicolons, no subshells.`

        const maxTokens = 1024

        // Para el modo agent, incluir historial conversacional
        const messages = this.mode === 'agent'
            ? this.apiHistory.slice(-10)
            : [{ role: 'user' as const, content: text }]

        if (cfg.provider === 'anthropic') {
            if (!apiKey) throw new Error('No hay API key de Anthropic configurada')
            const res = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    model: cfg.model,
                    max_tokens: maxTokens,
                    system: systemPrompt,
                    messages,
                }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error?.message ?? res.statusText)
            return data.content?.[0]?.text ?? ''
        }

        if (cfg.provider === 'openai' || cfg.provider === 'deepseek') {
            if (!apiKey) throw new Error(`No hay API key de ${cfg.provider} configurada`)
            const baseURL = cfg.provider === 'deepseek' ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1'
            const res = await fetch(`${baseURL}/chat/completions`, {
                method: 'POST',
                headers: { 'authorization': `Bearer ${apiKey}`, 'content-type': 'application/json' },
                body: JSON.stringify({
                    model: cfg.provider === 'deepseek' ? 'deepseek-chat' : cfg.model,
                    messages: [{ role: 'system', content: systemPrompt }, ...messages],
                    max_tokens: maxTokens,
                }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error?.message ?? res.statusText)
            return data.choices?.[0]?.message?.content ?? ''
        }

        if (cfg.provider === 'ollama') {
            const res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    model: cfg.model,
                    stream: false,
                    messages: [{ role: 'system', content: systemPrompt }, ...messages],
                }),
            })
            const data = await res.json()
            return data.message?.content ?? ''
        }

        throw new Error('Provider no soportado')
    }
}
