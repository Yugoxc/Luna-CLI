import { Injectable } from '@angular/core'

@Injectable({ providedIn: 'root' })
export class SecretsService {
    get (key: string): Promise<string | null> {
        return window.luna.secrets.get(key)
    }

    set (key: string, value: string): Promise<boolean> {
        return window.luna.secrets.set(key, value)
    }

    del (key: string): Promise<boolean> {
        return window.luna.secrets.del(key)
    }
}
