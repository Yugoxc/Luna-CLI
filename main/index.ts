import { app, BrowserWindow, ipcMain } from 'electron'
import * as path from 'path'
import { register as registerIpc, destroyDaemons } from './ipc'
import { destroyAll } from './pty'

let mainWindow: BrowserWindow | null = null
const isDev = process.env.LUNA_DEV === '1'

function createWindow (): void {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 600,
        minHeight: 400,
        frame: false,
        transparent: false,
        titleBarStyle: 'hiddenInset',
        trafficLightPosition: { x: 14, y: 12 },
        backgroundColor: '#0B0B0F',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    })

    // Vibrancy (macOS)
    if (process.platform === 'darwin') {
        mainWindow.setVibrancy('under-window')
    }

    const rendererPath = isDev
        ? path.join(__dirname, '../../dist/renderer/index.html')
        : path.join(__dirname, '../renderer/index.html')

    mainWindow.loadFile(rendererPath)

    if (isDev) {
        mainWindow.webContents.openDevTools({ mode: 'detach' })
    }

    mainWindow.webContents.on('console-message', (_e, level, msg) => {
        console.log(`[renderer:${level}] ${msg}`)
    })

    mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
        console.error(`[renderer] did-fail-load: ${code} ${desc}`)
    })

    registerIpc(() => mainWindow!.webContents)

    mainWindow.on('closed', () => {
        mainWindow = null
    })

    ipcMain.on('app:start-drag', (e) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.startDrag({ file: '', icon: path.join(__dirname) })
        }
    })
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
    destroyAll()
    if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
    if (mainWindow === null) createWindow()
})

app.on('before-quit', () => { destroyDaemons(); destroyAll() })
