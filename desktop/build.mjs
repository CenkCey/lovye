import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { build } from 'esbuild'

process.chdir(import.meta.dirname)
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist', { recursive: true })

const shared = { absWorkingDir: import.meta.dirname, bundle: true, minify: true, legalComments: 'none', logLevel: 'warning' }
const node = { ...shared, platform: 'node', format: 'cjs', target: 'node24', external: ['electron', 'koffi', 'node-pty'] }
const web = { ...shared, platform: 'browser', format: 'iife', target: 'chrome140', loader: { '.woff2': 'dataurl', '.woff': 'empty' }, conditions: ['style'] }

await Promise.all([
  build({ ...node, entryPoints: ['src/main/index.ts'], outfile: 'dist/main.cjs' }),
  build({ ...node, entryPoints: ['src/engine/preload.ts'], outfile: 'dist/engine-preload.cjs' }),
  build({ ...node, entryPoints: ['src/panel/preload.ts'], outfile: 'dist/panel-preload.cjs' }),
  build({ ...web, entryPoints: ['src/engine/index.ts'], outfile: 'dist/engine.js' }),
  build({ ...web, entryPoints: ['src/panel/index.ts'], outfile: 'dist/panel.js' }),
  build({ ...web, entryPoints: ['src/panel/panel.css'], outfile: 'dist/panel.css' }),
])

copyFileSync('src/engine/engine.html', 'dist/engine.html')
copyFileSync('src/panel/panel.html', 'dist/panel.html')
copyFileSync('assets/icon.png', 'dist/icon.png')
copyFileSync('assets/tray.png', 'dist/tray.png')
