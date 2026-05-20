import { Component, Input, HostBinding, HostListener, ElementRef, ViewChild, OnInit, OnDestroy, OnChanges, SimpleChanges, NgZone } from '@angular/core'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Subscription } from 'rxjs'
import { PtyService } from '../services/pty.service'
import { TabService } from '../services/tab.service'
import { ConfigService } from '../services/config.service'

declare global {
    interface Window {
        luna: {
            pty: {
                create(opts: { id: string; cols: number; rows: number; cwd?: string }): Promise<string>
                write(id: string, data: string): void
                resize(id: string, cols: number, rows: number): void
                destroy(id: string): void
                onData(cb: (id: string, data: string) => void): void
                onExit(cb: (id: string) => void): void
            }
            secrets: {
                get(key: string): Promise<string | null>
                set(key: string, value: string): Promise<boolean>
                del(key: string): Promise<boolean>
            }
            app: {
                version(): Promise<string>
                openDevTools(): void
            }
            fs: {
                readdir(dir: string): Promise<{ name: string; isFile: boolean }[]>
                readfile(file: string): Promise<string | null>
            }
            shell: {
                reveal(filePath: string): void
            }
            ai: {
                generarComandoVPS(prompt: string, cwd?: string, fileList?: string): Promise<{ type: 'cmd' | 'msg'; content: string }>
                traducir(text: string): Promise<string>
                recursosStatus(): Promise<{ llamaBin: boolean; qwenModel: boolean }>
            }
            daemon: {
                status(): Promise<{ llama: string; llamaError: string; llamaLogs: string }>
                testTranslate(text: string): Promise<{ ok: boolean; result?: string; error?: string; ms: number }>
                testLlama(text: string): Promise<{ ok: boolean; result?: string; error?: string; ms: number }>
                restartLlama(): Promise<boolean>
            }
        }
    }
}

const LUNA_THEME = {
    background:          '#0B0B0F',
    foreground:          '#E5E7EB',
    cursor:              '#7C3AED',
    cursorAccent:        '#0B0B0F',
    selectionBackground: 'rgba(124,58,237,0.3)',
    black:               '#1F2937',
    brightBlack:         '#374151',
    red:                 '#F87171',
    brightRed:           '#FCA5A5',
    green:               '#34D399',
    brightGreen:         '#6EE7B7',
    yellow:              '#FBBF24',
    brightYellow:        '#FCD34D',
    blue:                '#60A5FA',
    brightBlue:          '#93C5FD',
    magenta:             '#A78BFA',
    brightMagenta:       '#C4B5FD',
    cyan:                '#22D3EE',
    brightCyan:          '#67E8F9',
    white:               '#D1D5DB',
    brightWhite:         '#F9FAFB',
}

@Component({
    selector: 'app-terminal',
    template: `
        <div class="terminal-outer">
            <div #host class="xterm-host"></div>
        </div>

        <div *ngIf="ctxMenu.visible" class="ctx-menu"
             [style.left.px]="ctxMenu.x" [style.top.px]="ctxMenu.y">
            <button class="ctx-item" (click)="ctxCopy()">
                <span class="ctx-icon">⎘</span> Copiar <span class="ctx-key">⌘C</span>
            </button>
            <button class="ctx-item" (click)="ctxPaste()">
                <span class="ctx-icon">⎙</span> Pegar <span class="ctx-key">⌘V</span>
            </button>
            <button class="ctx-item" (click)="ctxSelectAll()">
                <span class="ctx-icon">▤</span> Seleccionar todo <span class="ctx-key">⌘A</span>
            </button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" (click)="ctxCopyPath()">
                <span class="ctx-icon">📋</span> Copiar ruta
            </button>
            <button class="ctx-item" (click)="ctxOpenFinder()">
                <span class="ctx-icon">🗂</span> Abrir en Finder
            </button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" (click)="ctxSplit('v')">
                <span class="ctx-icon">⬓</span> Split vertical <span class="ctx-key">⌘D</span>
            </button>
            <button class="ctx-item" (click)="ctxSplit('h')">
                <span class="ctx-icon">⬒</span> Split horizontal <span class="ctx-key">⌘⇧D</span>
            </button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" (click)="ctxOpenPalette()">
                <span class="ctx-icon">⌘</span> Command Palette <span class="ctx-key">⌘P</span>
            </button>
            <button class="ctx-item" (click)="ctxClear()">
                <span class="ctx-icon">✕</span> Limpiar terminal
            </button>
        </div>
    `,
    styles: [`
        :host {
            width: 100%;
            height: 100%;
            overflow: hidden;
            background: #0B0B0F;
            position: relative;
        }
        .terminal-outer {
            width: 100%;
            height: 100%;
            padding: 8px;
            box-sizing: border-box;
            overflow: hidden;
        }
        .xterm-host { width: 100%; height: 100%; }

        .ctx-menu {
            position: fixed;
            background: #1A1A24;
            border: 1px solid rgba(124,58,237,0.3);
            border-radius: 8px;
            padding: 4px;
            min-width: 210px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
            z-index: 9999;
            animation: ctxIn 0.08s ease;
        }
        @keyframes ctxIn {
            from { opacity: 0; transform: scale(0.95); }
            to   { opacity: 1; transform: scale(1); }
        }
        .ctx-item {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            background: none;
            border: none;
            color: #E5E7EB;
            font-size: 12px;
            padding: 6px 10px;
            border-radius: 5px;
            cursor: pointer;
            text-align: left;
            transition: background 0.08s;
            &:hover { background: rgba(124,58,237,0.2); }
        }
        .ctx-icon { color: #A78BFA; width: 16px; text-align: center; flex-shrink: 0; }
        .ctx-key { margin-left: auto; color: #6B7280; font-size: 10px; white-space: nowrap; }
        .ctx-sep { height: 1px; background: rgba(255,255,255,0.07); margin: 3px 4px; }
    `],
})
export class TerminalComponent implements OnInit, OnDestroy, OnChanges {
    @Input() sessionId!: string
    @Input() active = false

    @HostBinding('style.display')
    get displayStyle (): string { return this.active ? 'block' : 'none' }

    @ViewChild('host', { static: true }) hostRef!: ElementRef<HTMLDivElement>

    ctxMenu = { visible: false, x: 0, y: 0 }

    private xterm!: Terminal
    private fitAddon!: FitAddon
    private resizeObserver?: ResizeObserver
    private dataSub?: Subscription

    constructor (
        private pty: PtyService,
        private tabs: TabService,
        private config: ConfigService,
        private zone: NgZone,
    ) {}

    ngOnInit (): void {
        const cfg = this.config.config

        this.xterm = new Terminal({
            theme:            LUNA_THEME,
            fontFamily:       cfg.appearance.fontFamily,
            fontSize:         cfg.appearance.fontSize,
            cursorStyle:      cfg.terminal.cursorStyle,
            cursorBlink:      cfg.terminal.cursorBlink,
            allowProposedApi: true,
            scrollback:       5000,
            allowTransparency: false,
        })

        this.fitAddon = new FitAddon()
        this.xterm.loadAddon(this.fitAddon)

        this.dataSub = this.pty.data$(this.sessionId).subscribe(data => {
            this.xterm?.write(data)
        })

        this.xterm.onData(data => { this.pty.write(this.sessionId, data) })

        this.xterm.onTitleChange(title => {
            if (title?.trim())
                this.tabs.updateTabByPaneId(this.sessionId, { title: title.trim().substring(0, 40) })
        })

        this.xterm.parser.registerOscHandler(7, (data: string) => {
            try {
                const url = new URL(data)
                const cwd = decodeURIComponent(url.pathname)
                this.zone.run(() => this.tabs.updatePaneCwd(this.sessionId, cwd))
            } catch {}
            return true
        })

        this.zone.runOutsideAngular(() => this.waitForDimensions())
    }

    private waitForDimensions (): void {
        const el = this.hostRef?.nativeElement
        if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
            this.xterm.open(el)
            this.setupMouseHandlers(el)
            this.resizeObserver = new ResizeObserver(() => this.fit())
            this.resizeObserver.observe(el)
            requestAnimationFrame(() => this.fit())
        } else {
            requestAnimationFrame(() => this.waitForDimensions())
        }
    }

    private setupMouseHandlers (el: HTMLElement): void {
        el.addEventListener('mousedown', (e: MouseEvent) => {
            if (e.button !== 0 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
            this.zone.run(() => this.ctxMenu.visible = false)
            this.handleCursorClick(e, el)
        })

        el.addEventListener('contextmenu', (e: MouseEvent) => {
            e.preventDefault()
            const x = Math.min(e.clientX, window.innerWidth - 220)
            const y = Math.min(e.clientY, window.innerHeight - 310)
            this.zone.run(() => { this.ctxMenu = { visible: true, x, y } })
        })
    }

    private handleCursorClick (e: MouseEvent, el: HTMLElement): void {
        const core = (this.xterm as any)._core
        const cell = core?._renderService?.dimensions?.css?.cell
        if (!cell?.width || !cell?.height) return

        const rect = el.getBoundingClientRect()
        const clickCol = Math.floor((e.clientX - rect.left) / cell.width)
        const clickRow = Math.floor((e.clientY - rect.top) / cell.height)

        const buf = this.xterm.buffer.active
        if (clickRow !== buf.cursorY) return

        const diff = clickCol - buf.cursorX
        if (diff === 0) return

        e.preventDefault()
        e.stopPropagation()
        const seq = diff > 0 ? '\x1b[C' : '\x1b[D'
        this.pty.write(this.sessionId, seq.repeat(Math.abs(diff)))
    }

    // ── Menú contextual ──────────────────────────────────────────────────

    ctxCopy (): void {
        const sel = this.xterm.getSelection()
        if (sel) navigator.clipboard.writeText(sel)
        this.ctxMenu.visible = false
    }

    async ctxPaste (): Promise<void> {
        try {
            const text = await navigator.clipboard.readText()
            if (text) this.pty.write(this.sessionId, text)
        } catch {}
        this.ctxMenu.visible = false
    }

    ctxSelectAll (): void {
        this.xterm.selectAll()
        this.ctxMenu.visible = false
    }

    ctxCopyPath (): void {
        const cwd = this.getCurrentCwd()
        if (cwd) navigator.clipboard.writeText(cwd)
        this.ctxMenu.visible = false
    }

    ctxOpenFinder (): void {
        const cwd = this.getCurrentCwd()
        if (cwd) window.luna.shell.reveal(cwd)
        this.ctxMenu.visible = false
    }

    ctxSplit (dir: 'v' | 'h'): void {
        this.tabs.splitPane(dir)
        this.ctxMenu.visible = false
    }

    ctxOpenPalette (): void {
        // Emitir evento global que app-root escucha
        document.dispatchEvent(new CustomEvent('luna:open-palette'))
        this.ctxMenu.visible = false
    }

    ctxClear (): void {
        this.xterm.clear()
        this.ctxMenu.visible = false
    }

    @HostListener('document:mousedown', ['$event'])
    onDocClick (e: MouseEvent): void {
        if (this.ctxMenu.visible) {
            const target = e.target as HTMLElement
            if (!target.closest('.ctx-menu')) this.ctxMenu.visible = false
        }
    }

    // ─────────────────────────────────────────────────────────────────────

    private getCurrentCwd (): string | undefined {
        const tab = this.tabs.getTabByPaneId(this.sessionId)
        return tab?.panes.find(p => p.id === this.sessionId)?.cwd ?? tab?.cwd
    }

    ngOnChanges (changes: SimpleChanges): void {
        if (changes['active'] && this.active && this.fitAddon) {
            requestAnimationFrame(() => this.fit())
        }
    }

    ngOnDestroy (): void {
        this.dataSub?.unsubscribe()
        this.resizeObserver?.disconnect()
        this.xterm?.dispose()
    }

    private fit (): void {
        if (!this.active || !this.xterm || !this.fitAddon) return
        const el = this.hostRef?.nativeElement
        if (!el || el.offsetWidth === 0 || el.offsetHeight === 0) {
            requestAnimationFrame(() => this.fit())
            return
        }
        const core = (this.xterm as any)._core
        if (!core?._renderService?.dimensions?.css?.cell?.width) {
            requestAnimationFrame(() => this.fit())
            return
        }
        try {
            this.fitAddon.fit()
            this.pty.resize(this.sessionId, this.xterm.cols, this.xterm.rows)
        } catch {}
    }
}
