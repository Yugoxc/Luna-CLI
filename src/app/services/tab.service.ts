import { Injectable } from '@angular/core'
import { BehaviorSubject } from 'rxjs'
import { PtyService } from './pty.service'

export interface Pane {
    id: string
    cwd?: string
}

export interface Tab {
    id: string
    title: string
    customTitle?: string
    isLoading: boolean
    cwd?: string
    panes: Pane[]
    splitDir: 'v' | 'h' | null
    activePaneId: string
}

@Injectable({ providedIn: 'root' })
export class TabService {
    tabs$ = new BehaviorSubject<Tab[]>([])
    activeTab$ = new BehaviorSubject<Tab | null>(null)

    private counter = 0

    constructor (private pty: PtyService) {}

    async newTab (cwd?: string): Promise<void> {
        const tabId = `tab-${++this.counter}-${Date.now()}`
        const paneId = `pane-${Date.now()}`

        const tab: Tab = {
            id: tabId,
            title: 'Terminal',
            isLoading: true,
            cwd,
            panes: [{ id: paneId, cwd }],
            splitDir: null,
            activePaneId: paneId,
        }

        this.tabs$.next([...this.tabs$.value, tab])
        this.activeTab$.next(tab)

        await this.pty.create(paneId, 80, 24, cwd)
        this.updateTab(tabId, { isLoading: false })
        this.pty.exit$(paneId).subscribe(() => this.closePane(tabId, paneId))
    }

    async splitPane (dir: 'v' | 'h'): Promise<void> {
        const active = this.activeTab$.value
        if (!active || active.panes.length >= 2) return

        const paneId = `pane-${Date.now()}`
        const cwd = active.cwd
        const updated: Tab = {
            ...active,
            panes: [...active.panes, { id: paneId, cwd }],
            splitDir: dir,
            activePaneId: paneId,
        }

        const tabs = this.tabs$.value.map(t => t.id === active.id ? updated : t)
        this.tabs$.next(tabs)
        this.activeTab$.next(updated)

        await this.pty.create(paneId, 80, 24, cwd)
        this.pty.exit$(paneId).subscribe(() => this.closePane(active.id, paneId))
    }

    closePane (tabId: string, paneId: string): void {
        const tab = this.tabs$.value.find(t => t.id === tabId)
        if (!tab) return
        this.pty.destroy(paneId)

        if (tab.panes.length <= 1) { this.closeTab(tabId); return }

        const panes = tab.panes.filter(p => p.id !== paneId)
        const activePaneId = panes.some(p => p.id === tab.activePaneId)
            ? tab.activePaneId : panes[0].id

        const updated: Tab = { ...tab, panes, splitDir: null, activePaneId }
        const tabs = this.tabs$.value.map(t => t.id === tabId ? updated : t)
        this.tabs$.next(tabs)
        if (this.activeTab$.value?.id === tabId) this.activeTab$.next(updated)
    }

    closeTab (id: string): void {
        const tab = this.tabs$.value.find(t => t.id === id)
        tab?.panes.forEach(p => this.pty.destroy(p.id))
        const tabs = this.tabs$.value.filter(t => t.id !== id)
        this.tabs$.next(tabs)
        if (this.activeTab$.value?.id === id)
            this.activeTab$.next(tabs.length > 0 ? tabs[tabs.length - 1] : null)
    }

    selectTab (id: string): void {
        const tab = this.tabs$.value.find(t => t.id === id)
        if (tab) this.activeTab$.next(tab)
    }

    setActivePaneId (tabId: string, paneId: string): void {
        const tab = this.tabs$.value.find(t => t.id === tabId)
        if (!tab) return
        const updated = { ...tab, activePaneId: paneId }
        this.tabs$.next(this.tabs$.value.map(t => t.id === tabId ? updated : t))
        if (this.activeTab$.value?.id === tabId) this.activeTab$.next(updated)
    }

    updateTab (id: string, partial: Partial<Tab>): void {
        const tabs = this.tabs$.value.map(t => t.id === id ? { ...t, ...partial } : t)
        this.tabs$.next(tabs)
        if (this.activeTab$.value?.id === id)
            this.activeTab$.next({ ...this.activeTab$.value, ...partial })
    }

    updateTabByPaneId (paneId: string, partial: Partial<Tab>): void {
        const tab = this.tabs$.value.find(t => t.panes.some(p => p.id === paneId))
        if (tab) this.updateTab(tab.id, partial)
    }

    updatePaneCwd (paneId: string, cwd: string): void {
        const tab = this.tabs$.value.find(t => t.panes.some(p => p.id === paneId))
        if (!tab) return
        const panes = tab.panes.map(p => p.id === paneId ? { ...p, cwd } : p)
        const partial: Partial<Tab> = { panes }
        if (tab.activePaneId === paneId) partial.cwd = cwd
        this.updateTab(tab.id, partial)
    }

    setCustomTitle (id: string, title: string): void {
        this.updateTab(id, { customTitle: title.trim() || undefined })
    }

    getTabByPaneId (paneId: string): Tab | undefined {
        return this.tabs$.value.find(t => t.panes.some(p => p.id === paneId))
    }

    getDisplayTitle (tab: Tab): string {
        if (tab.customTitle) return tab.customTitle
        const activePane = tab.panes.find(p => p.id === tab.activePaneId)
        const cwd = activePane?.cwd || tab.cwd
        if (cwd) {
            const parts = cwd.replace(/\/$/, '').split('/')
            return parts[parts.length - 1] || cwd
        }
        return tab.title
    }
}
