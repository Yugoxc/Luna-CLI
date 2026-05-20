import 'zone.js'
import './styles/global.scss'
import '@xterm/xterm/css/xterm.css'

import { platformBrowserDynamic } from '@angular/platform-browser-dynamic'
import { AppModule } from './app/app.module'

console.log('[Luna] main.ts loaded — bootstrapping Angular...')

platformBrowserDynamic()
    .bootstrapModule(AppModule)
    .then(() => console.log('[Luna] Angular bootstrap OK'))
    .catch(err => {
        console.error('[Luna] Bootstrap ERROR:', err)
        document.body.innerHTML = `<pre style="color:red;padding:20px;background:#1a1a1a;margin:0;height:100vh">[Luna] Bootstrap error:\n${err?.message ?? err}</pre>`
    })
