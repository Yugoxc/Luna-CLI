import path from 'path'
import { fileURLToPath } from 'url'
import HtmlWebpackPlugin from 'html-webpack-plugin'
import { AngularWebpackPlugin } from '@ngtools/webpack'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const root = path.resolve(__dirname, '..')

export default {
    target: 'web',
    mode: 'development',
    devtool: 'source-map',
    entry: path.join(root, 'src/main.ts'),
    output: {
        path: path.join(root, 'dist/renderer'),
        filename: 'bundle.js',
        publicPath: './',
    },
    resolve: {
        extensions: ['.ts', '.js', '.mjs'],
        fullySpecified: false,
    },
    module: {
        rules: [
            {
                test: /\.[cm]?[jt]sx?$/,
                use: [
                    { loader: '@ngtools/webpack' },
                ],
                exclude: /node_modules/,
            },
            {
                // Angular component styleUrls → necesita string, no módulo de DOM
                test: /\.component\.scss$/,
                use: [
                    { loader: 'css-loader', options: { exportType: 'string' } },
                    'sass-loader',
                ],
            },
            {
                // Estilos globales → inyectados en <head>
                test: /\.scss$/,
                exclude: /\.component\.scss$/,
                use: ['style-loader', 'css-loader', 'sass-loader'],
            },
            {
                test: /\.css$/,
                use: ['style-loader', 'css-loader'],
            },
            {
                test: /\.html$/,
                type: 'asset/source',
                exclude: /index\.html$/,
            },
            {
                test: /\.(png|svg|jpg|gif|ico|icns|woff|woff2|ttf|eot)$/,
                type: 'asset/resource',
            },
        ],
    },
    plugins: [
        new AngularWebpackPlugin({
            tsConfigPath: path.join(root, 'tsconfig.json'),
            jitMode: true,
        }),
        new HtmlWebpackPlugin({
            template: path.join(root, 'src/index.html'),
            filename: 'index.html',
        }),
    ],
    externals: {
        electron: 'commonjs2 electron',
    },
}
