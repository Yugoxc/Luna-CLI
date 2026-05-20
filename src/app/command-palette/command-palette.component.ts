import { Component, OnInit, Output, EventEmitter, HostListener } from '@angular/core'
import { TabService } from '../services/tab.service'
import { PtyService } from '../services/pty.service'

interface PaletteCmd {
    label: string
    cmd: string
    source: string
    icon: string
}

interface PaletteGroup {
    file: string
    icon: string
    commands: PaletteCmd[]
    open: boolean
}

@Component({
    selector: 'app-command-palette',
    template: `
        <div class="palette-sidebar">
            <div class="palette-header">
                <span class="palette-title">Command Palette</span>
                <button class="btn-close" (click)="close.emit()" title="Cerrar (⌘P)">×</button>
            </div>

            <div class="palette-search-wrap">
                <input
                    class="palette-search"
                    [(ngModel)]="query"
                    placeholder="Filtrar comandos…"
                    autofocus
                />
            </div>

            <div class="palette-body">
                <ng-container *ngIf="!loading">
                    <div class="palette-empty" *ngIf="filteredGroups.length === 0">
                        {{ groups.length === 0
                           ? 'No se encontraron archivos de configuración en esta carpeta'
                           : 'Sin resultados para "' + query + '"' }}
                    </div>

                    <div *ngFor="let group of filteredGroups" class="palette-group">
                        <!-- Cabecera acordeón -->
                        <button class="group-header" (click)="toggle(group)">
                            <span class="group-icon">{{ group.icon }}</span>
                            <span class="group-file">{{ group.file }}</span>
                            <span class="group-count">{{ group.commands.length }}</span>
                            <span class="group-chevron" [class.open]="group.open">›</span>
                        </button>

                        <!-- Contenido acordeón -->
                        <div class="group-body" [class.group-open]="group.open">
                            <button
                                *ngFor="let cmd of group.commands"
                                class="cmd-row"
                                (click)="run(cmd.cmd)"
                                [title]="cmd.cmd"
                            >
                                <div class="cmd-info">
                                    <span class="cmd-label">{{ cmd.label }}</span>
                                    <code class="cmd-text">{{ cmd.cmd }}</code>
                                </div>
                                <span class="cmd-run">▶</span>
                            </button>
                        </div>
                    </div>
                </ng-container>

                <div class="palette-loading" *ngIf="loading">
                    Leyendo archivos…
                </div>
            </div>

            <div class="palette-cwd" *ngIf="cwd" [title]="cwd">{{ cwd }}</div>
        </div>
    `,
    styles: [`
        :host {
            display: flex;
            flex-direction: column;
            width: 300px;
            flex-shrink: 0;
            border-left: 1px solid var(--border);
            background: var(--bg-secondary);
            overflow: hidden;
            animation: slideIn 0.15s ease;
        }
        @keyframes slideIn {
            from { transform: translateX(40px); opacity: 0; }
            to   { transform: translateX(0);    opacity: 1; }
        }

        .palette-header {
            display: flex;
            align-items: center;
            padding: 10px 12px 8px;
            border-bottom: 1px solid var(--border);
            flex-shrink: 0;
        }
        .palette-title {
            flex: 1;
            font-size: 12px;
            font-weight: 600;
            color: var(--text-primary);
            letter-spacing: 0.03em;
        }
        .btn-close {
            background: none; border: none; color: var(--text-dim);
            cursor: pointer; font-size: 16px; width: 20px; height: 20px;
            display: flex; align-items: center; justify-content: center;
            border-radius: 4px;
            &:hover { background: rgba(255,255,255,0.08); color: var(--text-primary); }
        }

        .palette-search-wrap {
            padding: 8px 10px;
            border-bottom: 1px solid var(--border);
            flex-shrink: 0;
        }
        .palette-search {
            width: 100%;
            background: rgba(255,255,255,0.05);
            border: 1px solid var(--border);
            border-radius: 6px;
            color: var(--text-primary);
            padding: 5px 9px;
            font-size: 12px;
            outline: none;
            box-sizing: border-box;
            &:focus { border-color: var(--accent); }
        }

        /* Cuerpo scrollable */
        .palette-body {
            flex: 1;
            overflow-y: auto;
            overflow-x: hidden;
            min-height: 0;
            scrollbar-width: thin;
            scrollbar-color: rgba(124,58,237,0.3) transparent;
            &::-webkit-scrollbar { width: 4px; }
            &::-webkit-scrollbar-thumb { background: rgba(124,58,237,0.3); border-radius: 2px; }
        }

        .palette-empty {
            padding: 24px 14px;
            font-size: 12px;
            color: var(--text-dim);
            text-align: center;
            line-height: 1.6;
        }
        .palette-loading {
            padding: 24px 14px;
            font-size: 12px;
            color: var(--text-dim);
            text-align: center;
        }

        /* Acordeón */
        .palette-group {
            border-bottom: 1px solid rgba(255,255,255,0.04);
        }
        .group-header {
            display: flex;
            align-items: center;
            gap: 7px;
            width: 100%;
            padding: 8px 12px;
            background: none;
            border: none;
            cursor: pointer;
            text-align: left;
            transition: background 0.08s;
            &:hover { background: rgba(255,255,255,0.04); }
        }
        .group-icon { font-size: 13px; flex-shrink: 0; }
        .group-file {
            flex: 1;
            font-size: 11px;
            font-weight: 600;
            color: var(--text-primary);
            letter-spacing: 0.02em;
        }
        .group-count {
            font-size: 10px;
            color: var(--text-dim);
            background: rgba(255,255,255,0.07);
            padding: 1px 5px;
            border-radius: 8px;
            flex-shrink: 0;
        }
        .group-chevron {
            font-size: 14px;
            color: var(--text-dim);
            flex-shrink: 0;
            transition: transform 0.15s;
            display: inline-block;
            transform: rotate(0deg);
            &.open { transform: rotate(90deg); }
        }

        /* Contenido del acordeón */
        .group-body {
            max-height: 0;
            overflow: hidden;
            transition: max-height 0.18s ease;
        }
        .group-body.group-open {
            max-height: 2000px;
        }

        /* Filas de comando */
        .cmd-row {
            display: flex;
            align-items: center;
            width: 100%;
            background: none;
            border: none;
            padding: 6px 12px 6px 28px;
            cursor: pointer;
            text-align: left;
            gap: 8px;
            transition: background 0.07s;
            &:hover { background: rgba(124,58,237,0.1); }
            &:hover .cmd-run { opacity: 1; }
        }
        .cmd-info {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 1px;
        }
        .cmd-label {
            font-size: 12px;
            color: var(--text-primary);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .cmd-text {
            font-size: 10px;
            color: var(--text-dim);
            font-family: monospace;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .cmd-run {
            color: var(--accent);
            font-size: 10px;
            opacity: 0;
            flex-shrink: 0;
            transition: opacity 0.1s;
        }

        .palette-cwd {
            padding: 6px 12px;
            border-top: 1px solid var(--border);
            font-size: 10px;
            color: var(--text-dim);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            flex-shrink: 0;
        }
    `],
})
export class CommandPaletteComponent implements OnInit {
    @Output() close = new EventEmitter<void>()
    @Output() execute = new EventEmitter<string>()

    loading = true
    query = ''
    cwd = ''
    groups: PaletteGroup[] = []

    constructor (
        private tabs: TabService,
        private pty: PtyService,
    ) {}

    get filteredGroups (): PaletteGroup[] {
        if (!this.query.trim()) return this.groups
        const q = this.query.toLowerCase()
        return this.groups
            .map(g => ({
                ...g,
                open: true,
                commands: g.commands.filter(c =>
                    c.label.toLowerCase().includes(q) || c.cmd.toLowerCase().includes(q)
                ),
            }))
            .filter(g => g.commands.length > 0)
    }

    async ngOnInit (): Promise<void> {
        const active = this.tabs.activeTab$.value
        const pane = active?.panes.find(p => p.id === active.activePaneId)
        this.cwd = pane?.cwd ?? active?.cwd ?? ''
        if (this.cwd) await this.loadCommands(this.cwd)
        this.loading = false
    }

    toggle (group: PaletteGroup): void {
        group.open = !group.open
    }

    run (cmd: string): void {
        const active = this.tabs.activeTab$.value
        if (!active) return
        this.pty.write(active.activePaneId, cmd + '\r')
        this.execute.emit(cmd)
    }

    @HostListener('document:keydown', ['$event'])
    onKey (e: KeyboardEvent): void {
        if (e.key === 'Escape' || (e.metaKey && e.key === 'p')) {
            e.preventDefault()
            this.close.emit()
        }
    }

    private async loadCommands (cwd: string): Promise<void> {
        let files: { name: string; isFile: boolean }[] = []
        try { files = await window.luna.fs.readdir(cwd) } catch { return }

        const groups: PaletteGroup[] = []

        for (const f of files) {
            if (!f.isFile) continue
            const fullPath = `${cwd}/${f.name}`

            if (f.name === 'package.json') {
                const g = await this.parsePackageJson(fullPath)
                if (g) groups.push(g)
            } else if (f.name === 'docker-compose.yml' || f.name === 'docker-compose.yaml') {
                const g = await this.parseDockerCompose(fullPath, f.name)
                if (g) groups.push(g)
            } else if (f.name === 'Makefile' || f.name === 'makefile') {
                const g = await this.parseMakefile(fullPath)
                if (g) groups.push(g)
            } else if (f.name.endsWith('.sh')) {
                groups.push({
                    file: f.name, icon: '🔧', open: true,
                    commands: [{ label: f.name, cmd: `bash ${f.name}`, source: f.name, icon: '🔧' }],
                })
            }
        }

        this.groups = groups
    }

    private async parsePackageJson (path: string): Promise<PaletteGroup | null> {
        const content = await window.luna.fs.readfile(path)
        if (!content) return null
        try {
            const pkg = JSON.parse(content)
            const scripts = pkg.scripts as Record<string, string> | undefined
            if (!scripts || Object.keys(scripts).length === 0) return null
            return {
                file: 'package.json', icon: '📦', open: true,
                commands: Object.entries(scripts).map(([name]) => ({
                    label: name, cmd: `npm run ${name}`, source: 'package.json', icon: '📦',
                })),
            }
        } catch { return null }
    }

    private async parseDockerCompose (path: string, filename: string): Promise<PaletteGroup | null> {
        const content = await window.luna.fs.readfile(path)
        if (!content) return null

        const services: string[] = []
        const re = /^  ([a-zA-Z0-9_-]+):\s*$/gm
        let m: RegExpExecArray | null
        while ((m = re.exec(content)) !== null) services.push(m[1])

        const commands: PaletteCmd[] = [
            { label: 'up -d',  cmd: 'docker-compose up -d',   source: filename, icon: '🐳' },
            { label: 'down',   cmd: 'docker-compose down',     source: filename, icon: '🐳' },
            { label: 'logs -f',cmd: 'docker-compose logs -f',  source: filename, icon: '🐳' },
            { label: 'ps',     cmd: 'docker-compose ps',       source: filename, icon: '🐳' },
        ]
        services.forEach(s =>
            commands.push({ label: `up ${s}`, cmd: `docker-compose up -d ${s}`, source: filename, icon: '🐳' })
        )

        return { file: filename, icon: '🐳', open: true, commands }
    }

    private async parseMakefile (path: string): Promise<PaletteGroup | null> {
        const content = await window.luna.fs.readfile(path)
        if (!content) return null

        const targets: string[] = []
        const re = /^([a-zA-Z0-9_-]+)\s*:/gm
        let m: RegExpExecArray | null
        while ((m = re.exec(content)) !== null) {
            if (!m[1].startsWith('.')) targets.push(m[1])
        }
        if (targets.length === 0) return null

        return {
            file: 'Makefile', icon: '⚙', open: true,
            commands: targets.map(t => ({ label: t, cmd: `make ${t}`, source: 'Makefile', icon: '⚙' })),
        }
    }
}
