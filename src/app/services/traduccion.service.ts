import { Injectable } from '@angular/core'

@Injectable({ providedIn: 'root' })
export class TraduccionService {
    traducir (texto: string): Promise<string> {
        return window.luna.ai.traducir(texto)
    }
}
