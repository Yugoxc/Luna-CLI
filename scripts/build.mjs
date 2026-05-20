#!/usr/bin/env node
import webpack from 'webpack'
import { promisify } from 'util'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const args = process.argv.slice(2)
const mainOnly = args.includes('--main-only')
const rendererOnly = args.includes('--renderer-only')

const run = promisify(webpack)

async function build (configPath, label) {
    console.log(`\n▶ Building ${label}...`)
    const configModule = await import(configPath)
    const config = configModule.default
    const stats = await run(config)
    const info = stats.toString({ colors: true, chunks: false, modules: false })
    console.log(info)
    if (stats.hasErrors()) {
        console.error(`✗ ${label} build failed`)
        process.exit(1)
    }
    console.log(`✓ ${label} built successfully`)
}

(async () => {
    try {
        if (!rendererOnly) {
            await build(new URL('../webpack/webpack.main.mjs', import.meta.url).href, 'Main process')
        }
        if (!mainOnly) {
            await build(new URL('../webpack/webpack.renderer.mjs', import.meta.url).href, 'Renderer')
        }
        console.log('\n✅ Build complete')
    } catch (err) {
        console.error(err)
        process.exit(1)
    }
})()
