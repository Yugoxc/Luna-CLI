import { NgModule } from '@angular/core'
import { BrowserModule } from '@angular/platform-browser'
import { FormsModule } from '@angular/forms'
import { CommonModule } from '@angular/common'

import { AppRootComponent }          from './app-root/app-root.component'
import { TabBarComponent }            from './tab-bar/tab-bar.component'
import { TerminalComponent }          from './terminal/terminal.component'
import { BridgePanelComponent }       from './bridge-panel/bridge-panel.component'
import { StartPageComponent }         from './start-page/start-page.component'
import { SettingsModalComponent }     from './settings/settings-modal.component'
import { CommandPaletteComponent }    from './command-palette/command-palette.component'

@NgModule({
    declarations: [
        AppRootComponent,
        TabBarComponent,
        TerminalComponent,
        BridgePanelComponent,
        StartPageComponent,
        SettingsModalComponent,
        CommandPaletteComponent,
    ],
    imports: [
        BrowserModule,
        CommonModule,
        FormsModule,
    ],
    bootstrap: [AppRootComponent],
})
export class AppModule {}
