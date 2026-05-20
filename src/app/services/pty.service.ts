import { Injectable, NgZone } from '@angular/core'
import { Subject } from 'rxjs'

// window.luna types defined in terminal.component.ts

@Injectable({ providedIn: 'root' })
export class PtyService {
    private dataSubjects = new Map<string, Subject<string>>()
    private exitSubjects = new Map<string, Subject<void>>()

    constructor (private zone: NgZone) {
        window.luna.pty.onData((id, data) => {
            this.zone.run(() => {
                this.dataSubjects.get(id)?.next(data)
            })
        })
        window.luna.pty.onExit((id) => {
            this.zone.run(() => {
                this.exitSubjects.get(id)?.next()
                this.exitSubjects.get(id)?.complete()
                this.dataSubjects.get(id)?.complete()
                this.dataSubjects.delete(id)
                this.exitSubjects.delete(id)
            })
        })
    }

    async create (id: string, cols: number, rows: number, cwd?: string): Promise<void> {
        this.dataSubjects.set(id, new Subject<string>())
        this.exitSubjects.set(id, new Subject<void>())
        await window.luna.pty.create({ id, cols, rows, cwd })
    }

    write (id: string, data: string): void {
        window.luna.pty.write(id, data)
    }

    resize (id: string, cols: number, rows: number): void {
        window.luna.pty.resize(id, cols, rows)
    }

    destroy (id: string): void {
        window.luna.pty.destroy(id)
        this.dataSubjects.get(id)?.complete()
        this.exitSubjects.get(id)?.complete()
        this.dataSubjects.delete(id)
        this.exitSubjects.delete(id)
    }

    data$ (id: string): Subject<string> {
        if (!this.dataSubjects.has(id)) {
            this.dataSubjects.set(id, new Subject<string>())
        }
        return this.dataSubjects.get(id)!
    }

    exit$ (id: string): Subject<void> {
        if (!this.exitSubjects.has(id)) {
            this.exitSubjects.set(id, new Subject<void>())
        }
        return this.exitSubjects.get(id)!
    }
}
