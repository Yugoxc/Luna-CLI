import { Component } from '@angular/core'
import { TabService } from '../services/tab.service'

@Component({
    selector: 'app-start-page',
    template: `
        <div class="start-page">
            <div class="logo-area">
                <div class="logo-icon">◈</div>
                <h1 class="logo-title">Luna CLI</h1>
                <p class="logo-sub">by Euphony Software</p>
            </div>
            <div class="actions">
                <button class="btn-primary" (click)="tabs.newTab()">
                    Nueva terminal
                </button>
            </div>
            <div class="shortcuts">
                <div class="shortcut"><kbd>⌘T</kbd><span>Nueva pestaña</span></div>
                <div class="shortcut"><kbd>⌘B</kbd><span>Panel IA</span></div>
                <div class="shortcut"><kbd>⌘,</kbd><span>Ajustes</span></div>
            </div>
        </div>
    `,
    styles: [`
        .start-page {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100%;
            gap: 40px;
            color: var(--text-dim);
        }
        .logo-area { text-align: center; }
        .logo-icon {
            font-size: 56px;
            color: var(--accent);
            line-height: 1;
            margin-bottom: 12px;
            filter: drop-shadow(0 0 20px rgba(124,58,237,0.5));
        }
        .logo-title {
            margin: 0 0 4px;
            font-size: 28px;
            font-weight: 600;
            color: var(--text-primary);
            letter-spacing: -0.5px;
        }
        .logo-sub { margin: 0; font-size: 12px; opacity: 0.5; }
        .btn-primary {
            background: var(--accent);
            color: #fff;
            border: none;
            padding: 10px 28px;
            border-radius: 8px;
            font-size: 14px;
            cursor: pointer;
            transition: background 0.15s;
        }
        .btn-primary:hover { background: var(--accent-hover); }
        .shortcuts {
            display: flex;
            gap: 24px;
        }
        .shortcut {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
            font-size: 12px;
        }
        kbd {
            background: rgba(255,255,255,0.07);
            border: 1px solid var(--border);
            border-radius: 4px;
            padding: 3px 8px;
            font-family: inherit;
            font-size: 11px;
            color: var(--text-primary);
        }
    `],
})
export class StartPageComponent {
    constructor (public tabs: TabService) {}
}
