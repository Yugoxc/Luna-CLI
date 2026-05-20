import { Component } from '@angular/core'
import { TabService, Tab } from '../services/tab.service'

@Component({
    selector: 'app-tab-bar',
    template: `
        <div class="tab-list">
            <div
                *ngFor="let tab of tabs.tabs$ | async; trackBy: trackByTabId"
                class="tab"
                [class.active]="tab.id === (tabs.activeTab$ | async)?.id"
                (click)="tabs.selectTab(tab.id)"
            >
                <ng-container *ngIf="editingTabId !== tab.id; else editMode">
                    <span
                        class="tab-title"
                        [title]="tab.cwd || tab.title"
                        (dblclick)="startEdit($event, tab)"
                    >{{ tabs.getDisplayTitle(tab) }}</span>
                </ng-container>
                <ng-template #editMode>
                    <input
                        class="tab-rename-input"
                        [value]="editValue"
                        (input)="editValue = $any($event.target).value"
                        (keydown.enter)="commitEdit(tab)"
                        (keydown.escape)="cancelEdit()"
                        (blur)="commitEdit(tab)"
                        (click)="$event.stopPropagation()"
                        #renameInput
                    />
                </ng-template>
                <button
                    class="tab-close no-drag"
                    (click)="onClose($event, tab)"
                    title="Cerrar"
                >×</button>
            </div>
        </div>
        <button class="btn-new-tab no-drag" (click)="tabs.newTab()" title="Nueva pestaña (⌘T)">+</button>
    `,
    styles: [`
        :host {
            display: flex;
            align-items: center;
            flex: 1;
            min-width: 0;
            overflow: hidden;
        }
        .tab-list {
            display: flex;
            align-items: center;
            flex: 1;
            min-width: 0;
            overflow-x: auto;
            overflow-y: hidden;
            scrollbar-width: none;
            &::-webkit-scrollbar { display: none; }
        }
        .tab {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 0 12px 0 14px;
            height: var(--tabs-height);
            min-width: 100px;
            max-width: 200px;
            cursor: pointer;
            border-right: 1px solid var(--border);
            flex-shrink: 0;
            transition: background 0.1s;
            &:hover { background: rgba(255,255,255,0.04); }
            &.active {
                background: rgba(124,58,237,0.12);
                box-shadow: inset 0 -2px 0 var(--accent);
            }
        }
        .tab-title {
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 12px;
            color: var(--text-primary);
            user-select: none;
        }
        .tab-rename-input {
            flex: 1;
            min-width: 0;
            background: rgba(255,255,255,0.1);
            border: 1px solid var(--accent);
            border-radius: 3px;
            color: var(--text-primary);
            font-size: 12px;
            padding: 1px 5px;
            outline: none;
            height: 20px;
        }
        .tab-close {
            background: none;
            border: none;
            color: var(--text-dim);
            cursor: pointer;
            width: 16px;
            height: 16px;
            border-radius: 3px;
            font-size: 14px;
            line-height: 1;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            opacity: 0;
            transition: opacity 0.1s, background 0.1s;
        }
        .tab:hover .tab-close { opacity: 1; }
        .tab-close:hover { background: rgba(255,255,255,0.1); color: var(--text-primary); }
        .btn-new-tab {
            background: none;
            border: none;
            color: var(--text-dim);
            cursor: pointer;
            width: 32px;
            height: var(--tabs-height);
            font-size: 18px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: color 0.1s;
            &:hover { color: var(--text-primary); }
        }
    `],
})
export class TabBarComponent {
    editingTabId: string | null = null
    editValue = ''

    constructor (public tabs: TabService) {}

    trackByTabId (_: number, tab: Tab): string {
        return tab.id
    }

    onClose (e: MouseEvent, tab: Tab): void {
        e.stopPropagation()
        this.tabs.closeTab(tab.id)
    }

    startEdit (e: MouseEvent, tab: Tab): void {
        e.stopPropagation()
        this.editingTabId = tab.id
        this.editValue = tab.customTitle ?? this.tabs.getDisplayTitle(tab)
        setTimeout(() => {
            const input = document.querySelector('.tab-rename-input') as HTMLInputElement
            input?.focus()
            input?.select()
        })
    }

    commitEdit (tab: Tab): void {
        if (this.editingTabId === tab.id) {
            this.tabs.setCustomTitle(tab.id, this.editValue)
        }
        this.editingTabId = null
    }

    cancelEdit (): void {
        this.editingTabId = null
    }
}
