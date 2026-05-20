# Luna CLI

Terminal moderna con **asistente de IA local** que traduce lenguaje natural a comandos de shell sin enviar tus datos a la nube. Soporta tambien proveedores en la nube (Anthropic Claude, OpenAI, DeepSeek) cuando los necesites.

> **Construida sobre Electron + Angular**, con `node-pty` para terminal real y `xterm.js` para el renderer. El motor de IA local usa **Qwen 2.5-Coder 1.5B** corriendo via `llama.cpp` (sin Python, sin servidor, sin conexion).

---

## Tabla de contenidos

- [Caracteristicas](#caracteristicas)
- [Arquitectura](#arquitectura)
- [Requisitos](#requisitos)
- [Instalacion paso a paso](#instalacion-paso-a-paso)
- [Configurar proveedores de IA](#configurar-proveedores-de-ia)
- [Uso del modo Bridge](#uso-del-modo-bridge)
- [Empaquetar como app](#empaquetar-como-app)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Solucion de problemas](#solucion-de-problemas)
- [Licencia](#licencia)

---

## Caracteristicas

- **Terminal real** con `node-pty` (no es un emulador limitado) — soporta vim, htop, tmux, programas interactivos, colores 256, etc.
- **Asistente IA local** con Qwen 2.5-Coder 1.5B — traduce frases tipo *"lista los archivos del mes pasado ordenados por tamano"* a comandos shell sin conexion.
- **Modo Bridge de 3 estados**:
  - `off` — terminal puro, IA desactivada.
  - `shell` — todo lo que escribes en lenguaje natural se traduce a comando shell (local con Qwen).
  - `chat` — conversacion libre con el proveedor IA elegido (Anthropic/OpenAI/DeepSeek), traduciendo tu input al ingles antes de enviar.
- **Multi-proveedor** — Claude (Haiku/Sonnet/Opus 4.5), GPT, DeepSeek Chat/Coder. API keys guardadas en `userData` (nunca commit, nunca a la nube).
- **Tabs y panel de comandos** (Cmd+K), atajos de teclado, vibrancy nativo en macOS, drag region custom.
- **Privacidad por defecto** — modo `shell` 100% local; solo `chat` envia datos al proveedor configurado.

---

## Arquitectura

```
+--------------------------------------------------------+
|                    Luna CLI (Electron)                 |
+--------------------------------------------------------+
|                                                        |
|  +------------------+      +-------------------------+ |
|  |  Main process    | IPC  |  Renderer (Angular)     | |
|  |  - node-pty      |<---->|  - xterm.js             | |
|  |  - llama.cpp     |      |  - bridge-panel         | |
|  |  - secrets store |      |  - settings modal       | |
|  +--------+---------+      +-------------------------+ |
|           |                                            |
|           v                                            |
|  +------------------+                                  |
|  | resources/       |                                  |
|  |  models/qwen.gguf|  (local, gitignored)             |
|  |  lib/llama.so    |                                  |
|  |  bin/traductor   |                                  |
|  +------------------+                                  |
|                                                        |
+--------------------------------------------------------+
```

---

## Requisitos

| Software | Version minima | Notas |
|----------|----------------|-------|
| Node.js  | 20.x LTS       | Recomendado 20.x o 22.x |
| npm      | 10.x           | (o pnpm/yarn, equivalente) |
| Python   | 3.10+          | Solo para compilar `node-pty` en algunos OS |
| Sistema  | macOS 12+ / Win 10+ / Linux con glibc 2.31+ | |
| Disco    | ~3 GB          | 1.5 GB para deps + 1 GB para modelo Qwen |

**macOS arm64 (M1/M2/M3/M4)**: incluye binarios optimizados de `llama.cpp` para Metal y CPU Apple Silicon.

---

## Instalacion paso a paso

### 1. Clona el repositorio

```bash
git clone https://github.com/yugoxc/Luna-CLI.git
cd Luna-CLI
```

### 2. Instala dependencias

```bash
npm install
```

Esto compila `node-pty` (puede pedir herramientas de build de tu sistema). Si falla en macOS, instala Xcode Command Line Tools:

```bash
xcode-select --install
```

### 3. Descarga el modelo Qwen local

El modelo no se incluye en el repo (pesa ~1 GB). Bajalo desde la pagina de releases:

```bash
mkdir -p resources/models
curl -L -o resources/models/qwen2.5-coder-1.5b-q4_k_m.gguf \
  https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf
```

> Tambien puedes usar el modelo Qwen que prefieras (3B, 7B, etc.) — solo renombralo a `qwen2.5-coder-1.5b-q4_k_m.gguf` o ajusta el path en `main/ipc.ts:55`.

### 4. (Opcional) Descarga binarios de llama.cpp

Si quieres usar el binario `traductor_local` precompilado (mas rapido que cargar el .gguf cada vez), bajalo de la seccion de Releases del repo y colocalo en `resources/bin/`. En su defecto, Luna usara el modelo via la API JS de llama.cpp.

### 5. Construye

```bash
npm run build
```

Esto genera `dist/main/` (proceso main de Electron) y `dist/renderer/` (la app Angular bundleada).

### 6. Ejecuta

```bash
npm start
```

Deberias ver la ventana de Luna CLI abrirse con una terminal lista para usar.

### 7. (Opcional) Modo desarrollo con hot DevTools

```bash
npm run dev
```

Abre la app con DevTools desacoplados.

---

## Configurar proveedores de IA

1. Abre Luna CLI.
2. Click en el icono de **engranaje** (settings) en la barra inferior.
3. Selecciona el proveedor (Anthropic / OpenAI / DeepSeek).
4. Pega tu API key y click en **Guardar**.

Las keys se guardan en:

- macOS: `~/Library/Application Support/Luna CLI/luna-secrets.json`
- Linux: `~/.config/Luna CLI/luna-secrets.json`
- Windows: `%APPDATA%\Luna CLI\luna-secrets.json`

Nunca se envian fuera de tu maquina excepto al proveedor que elijas en modo `chat`.

---

## Uso del modo Bridge

El bridge esta en la barra superior con 3 estados:

- **`off`** — terminal puro. Todo lo que escribes se ejecuta directo en el shell.
- **`shell`** — escribe en espanol/ingles, Luna traduce a comando shell con Qwen local.
  - Ejemplo: escribes `lista los archivos del mes pasado por tamano` → Luna ejecuta `find . -mtime -30 -type f | xargs ls -laSh`.
- **`chat`** — conversacion con el modelo cloud configurado. Util para explicaciones, debugging, "como hago X".
  - Tu input se traduce al ingles primero (con Qwen local) para reducir tokens enviados.

Cambia entre estados con click en el indicador o el atajo `Cmd+B`.

---

## Empaquetar como app

```bash
# macOS (.dmg para arm64 y x64)
npm run dist:mac

# Windows (.exe instalador NSIS)
npm run dist:win

# Linux (.AppImage portable)
npm run dist:linux
```

El resultado queda en `release/`.

> **Nota**: los modelos y libs de `resources/` se empaquetan como `extraResources`. Asegurate de tener el `.gguf` descargado antes de hacer dist.

---

## Estructura del proyecto

```
luna-cli/
|-- main/                  # Proceso main de Electron (Node)
|   |-- index.ts           # Entry point, crea BrowserWindow
|   |-- ipc.ts             # Handlers IPC (terminal, IA, secrets, daemons)
|   |-- preload.ts         # Bridge contextIsolated entre main y renderer
|   |-- pty.ts             # Spawning de node-pty
|   `-- secrets.ts         # Almacen de API keys en userData
|
|-- src/                   # Renderer Angular (corre en el BrowserWindow)
|   |-- main.ts            # Bootstrap Angular
|   |-- index.html         # Shell HTML
|   |-- styles/global.scss # Estilos globales
|   `-- app/
|       |-- app.module.ts
|       |-- app-root/      # Componente raiz
|       |-- terminal/      # Wrapper de xterm.js
|       |-- bridge-panel/  # UI del bridge IA
|       |-- command-palette/  # Cmd+K
|       |-- tab-bar/       # Tabs de terminal
|       |-- settings/      # Modal de configuracion
|       |-- start-page/    # Pantalla inicial
|       `-- services/      # Servicios Angular (pty, secrets, traduccion, etc.)
|
|-- resources/             # Recursos de runtime (gitignored)
|   |-- models/            # Modelos GGUF (Qwen, Helsinki opus-mt)
|   |-- lib/               # Binarios llama.cpp (.so/.dylib)
|   `-- bin/               # Binarios CLI auxiliares
|
|-- webpack/
|   |-- webpack.main.mjs       # Config para proceso main
|   `-- webpack.renderer.mjs   # Config para renderer Angular
|
|-- scripts/
|   `-- build.mjs          # Orquesta los dos builds
|
|-- package.json           # Deps + scripts + config electron-builder
|-- tsconfig.json          # TS config compartido main+renderer
|-- .gitignore
|-- LICENSE                # MIT + Commons Clause
`-- README.md              # Este archivo
```

---

## Solucion de problemas

**`node-pty` no compila en mac**: instala Xcode Command Line Tools (`xcode-select --install`) y vuelve a correr `npm install`.

**`Electron failed to load`**: probablemente `dist/main/index.js` no existe. Corre `npm run build` antes de `npm start`.

**El modo `shell` no traduce / cuelga**: verifica que `resources/models/qwen2.5-coder-1.5b-q4_k_m.gguf` existe. Sin el archivo, el bridge cae a "off" silenciosamente.

**Error `xterm.css not found`**: corre `npm install` de nuevo — el paquete `@xterm/xterm` trae el CSS embebido pero algunos installs lo dejan fuera del bundle.

**API key de Anthropic invalida**: las keys de Claude tienen prefijo `sk-ant-...`. Si pegaste otra cosa, settings te avisa al guardar.

---

## Licencia

Luna CLI esta bajo **MIT + Commons Clause** — ver [LICENSE](./LICENSE).

**TL;DR**: uso libre, modificacion libre, redistribucion libre. **Lo que NO puedes hacer es vender Luna CLI** ni cobrar por servicios cuyo valor sustancial venga del software (hosting comercial, consultoria, SaaS encima). Para uso comercial, contacta al autor.

---

## Creditos

- [Eugeny/tabby](https://github.com/Eugeny/tabby) — inspiracion para la arquitectura modular original.
- [Qwen 2.5-Coder](https://huggingface.co/Qwen) — modelo IA local.
- [ggerganov/llama.cpp](https://github.com/ggerganov/llama.cpp) — inferencia del .gguf.
- [xterm.js](https://xtermjs.org/) — emulador de terminal en el renderer.
- [microsoft/node-pty](https://github.com/microsoft/node-pty) — PTY real en Node.
