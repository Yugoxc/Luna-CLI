import { Component, OnInit, HostListener } from '@angular/core'
import { TabService, Tab, Pane } from '../services/tab.service'
import { ConfigService } from '../services/config.service'
import { PtyService } from '../services/pty.service'

@Component({
    selector: 'app-root',
    template: `
        <div class="app-root">
          <div class="titlebar drag">
            <div class="traffic-lights-spacer"></div>
            <app-tab-bar class="no-drag"></app-tab-bar>
            <button class="btn-icon no-drag" (click)="paletteOpen = !paletteOpen" title="Command Palette (⌘P)">⌘</button>
            <button class="btn-icon no-drag" (click)="openSettings()" title="Ajustes (⌘,)">⚙</button>
          </div>

          <div class="workspace">
            <div class="content">
              <app-start-page *ngIf="(tabs.tabs$ | async)?.length === 0"></app-start-page>

              <ng-container *ngFor="let tab of tabs.tabs$ | async; trackBy: trackByTabId">
                <div class="tab-frame"
                     [class.tab-active]="tab.id === (tabs.activeTab$ | async)?.id"
                     [class.split-v]="tab.splitDir === 'v'"
                     [class.split-h]="tab.splitDir === 'h'">

                  <div class="pane-wrap" *ngFor="let pane of tab.panes; trackBy: trackByPaneId"
                       [class.pane-focused]="pane.id === tab.activePaneId"
                       (mousedown)="tabs.setActivePaneId(tab.id, pane.id)">
                    <app-terminal
                      [sessionId]="pane.id"
                      [active]="tab.id === (tabs.activeTab$ | async)?.id"
                    ></app-terminal>
                    <button *ngIf="tab.panes.length > 1" class="pane-close"
                            (click)="$event.stopPropagation(); tabs.closePane(tab.id, pane.id)"
                            title="Cerrar panel">×</button>
                  </div>

                </div>
              </ng-container>
            </div>

            <!-- Command Palette sidebar -->
            <app-command-palette
              *ngIf="paletteOpen"
              (close)="paletteOpen = false"
              (execute)="onPaletteExecute($event)"
            ></app-command-palette>
          </div>

          <app-bridge-panel></app-bridge-panel>
          <app-settings-modal *ngIf="settingsOpen" (close)="closeSettings()"></app-settings-modal>
        </div>
    `,
    styles: [`
        .app-root {
            display: flex;
            flex-direction: column;
            height: 100vh;
            background: var(--bg-primary);
            overflow: hidden;
        }
        .titlebar {
            display: flex;
            align-items: center;
            height: var(--tabs-height);
            background: var(--bg-secondary);
            border-bottom: 1px solid var(--border);
            flex-shrink: 0;
            -webkit-app-region: drag;
        }
        .traffic-lights-spacer { width: 78px; flex-shrink: 0; }
        .btn-icon {
            background: none; border: none; color: var(--text-dim);
            cursor: pointer; width: 36px; height: var(--tabs-height);
            font-size: 14px; display: flex; align-items: center;
            justify-content: center; flex-shrink: 0;
            transition: color 0.1s; -webkit-app-region: no-drag;
            &:hover { color: var(--text-primary); }
        }

        .workspace {
            flex: 1;
            min-height: 0;
            display: flex;
            overflow: hidden;
        }
        .content {
            flex: 1;
            min-width: 0;
            min-height: 0;
            position: relative;
            overflow: hidden;
        }

        /* Tab frames */
        .tab-frame {
            display: none;
            width: 100%;
            height: 100%;
            &.tab-active { display: flex; }
            &.split-v { flex-direction: row; }
            &.split-h { flex-direction: column; }
        }
        .pane-wrap {
            flex: 1;
            min-width: 0;
            min-height: 0;
            position: relative;
            display: flex;
            &.split-v + .pane-wrap { border-left: 1px solid var(--border); }
            &.split-h + .pane-wrap { border-top: 1px solid var(--border); }
        }
        .pane-wrap app-terminal { flex: 1; min-width: 0; min-height: 0; }
        .pane-focused::after {
            content: '';
            position: absolute;
            inset: 0;
            pointer-events: none;
            border: 1px solid rgba(124,58,237,0.25);
        }
        .pane-close {
            position: absolute;
            top: 6px;
            right: 6px;
            z-index: 10;
            background: rgba(0,0,0,0.6);
            border: 1px solid var(--border);
            color: var(--text-dim);
            width: 18px;
            height: 18px;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            transition: opacity 0.1s;
        }
        .pane-wrap:hover .pane-close { opacity: 1; }
        .pane-close:hover { color: var(--text-primary); }
    `],
})
export class AppRootComponent implements OnInit {
    settingsOpen = false
    paletteOpen = false

    constructor (
        public tabs: TabService,
        private config: ConfigService,
        private pty: PtyService,
    ) {}

    async ngOnInit (): Promise<void> {
        await this.config.load()
        await this.tabs.newTab()
    }

    openSettings (): void { this.settingsOpen = true }
    closeSettings (): void { this.settingsOpen = false }

    onPaletteExecute (cmd: string): void {
        const active = this.tabs.activeTab$.value
        if (active) this.pty.write(active.activePaneId, cmd + '\r')
    }

    trackByTabId (_: number, tab: Tab): string { return tab.id }
    trackByPaneId (_: number, pane: Pane): string { return pane.id }

    @HostListener('window:keydown', ['$event'])
    onKeydown (e: KeyboardEvent): void {
        if (!e.metaKey) return
        if (e.key === 't') { e.preventDefault(); this.tabs.newTab() }
        if (e.key === 'w') { e.preventDefault(); const t = this.tabs.activeTab$.value; if (t) this.tabs.closeTab(t.id) }
        if (e.key === ',') { e.preventDefault(); this.settingsOpen = true }
        if (e.key === 'p') { e.preventDefault(); this.paletteOpen = !this.paletteOpen }
        if (e.key === 'd') { e.preventDefault(); this.tabs.splitPane('v') }
        if (e.key === 'D') { e.preventDefault(); this.tabs.splitPane('h') }
    }
}
