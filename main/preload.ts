import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('luna', {
    pty: {
        create: (opts: { id: string; cols: number; rows: number; cwd?: string }) =>
            ipcRenderer.invoke('pty:create', opts),
        write: (id: string, data: string) =>
            ipcRenderer.send('pty:write', { id, data }),
        resize: (id: string, cols: number, rows: number) =>
            ipcRenderer.send('pty:resize', { id, cols, rows }),
        destroy: (id: string) =>
            ipcRenderer.send('pty:destroy', id),
        onData: (cb: (id: string, data: string) => void) =>
            ipcRenderer.on('pty:data', (_e, id, data) => cb(id, data)),
        onExit: (cb: (id: string) => void) =>
            ipcRenderer.on('pty:exit', (_e, id) => cb(id)),
    },
    secrets: {
        get: (key: string) => ipcRenderer.invoke('secret:get', key),
        set: (key: string, value: string) => ipcRenderer.invoke('secret:set', key, value),
        del: (key: string) => ipcRenderer.invoke('secret:del', key),
    },
    app: {
        version: () => ipcRenderer.invoke('app:version'),
        openDevTools: () => ipcRenderer.send('app:devtools'),
    },
    fs: {
        readdir: (dir: string): Promise<{ name: string; isFile: boolean }[]> =>
            ipcRenderer.invoke('fs:readdir', dir),
        readfile: (file: string): Promise<string | null> =>
            ipcRenderer.invoke('fs:readfile', file),
    },
    shell: {
        reveal: (filePath: string): void =>
            ipcRenderer.send('shell:reveal', filePath),
    },
    ai: {
        generarComandoVPS: (prompt: string, cwd?: string, fileList?: string): Promise<{ type: 'cmd' | 'msg'; content: string }> =>
            ipcRenderer.invoke('ai:generar-vps', { prompt, cwd, fileList }),
        traducir: (text: string): Promise<string> =>
            ipcRenderer.invoke('ai:traducir', text),
        recursosStatus: (): Promise<{ llamaBin: boolean; qwenModel: boolean }> =>
            ipcRenderer.invoke('ai:recursos-status'),
    },
    daemon: {
        status: () => ipcRenderer.invoke('daemon:status'),
        testTranslate: (text: string) => ipcRenderer.invoke('daemon:test-translate', text),
        testLlama: (text: string) => ipcRenderer.invoke('daemon:test-llama', text),
        restartLlama: () => ipcRenderer.invoke('daemon:restart-llama'),
    },
})
