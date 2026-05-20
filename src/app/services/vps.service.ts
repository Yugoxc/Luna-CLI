import { Injectable } from '@angular/core'

@Injectable({ providedIn: 'root' })
export class VpsService {
    generarComando (prompt: string, cwd?: string, fileList?: string): Promise<{ type: 'cmd' | 'msg'; content: string }> {
        return window.luna.ai.generarComandoVPS(prompt, cwd, fileList)
    }

    recursosStatus () {
        return window.luna.ai.recursosStatus()
    }
}
