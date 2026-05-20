import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const root = path.resolve(__dirname, '..')

export default {
    target: 'electron-main',
    mode: 'development',
    devtool: 'source-map',
    entry: {
        index: path.join(root, 'main/index.ts'),
        preload: path.join(root, 'main/preload.ts'),
    },
    output: {
        path: path.join(root, 'dist/main'),
        filename: '[name].js',
    },
    resolve: {
        extensions: ['.ts', '.js'],
    },
    module: {
        rules: [{
            test: /\.ts$/,
            use: [{
                loader: 'ts-loader',
                options: { configFile: path.join(root, 'tsconfig.json') },
            }],
            exclude: /node_modules/,
        }],
    },
    externals: {
        electron: 'commonjs electron',
        'node-pty': 'commonjs node-pty',
        fs: 'commonjs fs',
        path: 'commonjs path',
        os: 'commonjs os',
        child_process: 'commonjs child_process',
    },
    node: false,
}
