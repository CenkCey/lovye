import { chmodSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const helper = join(import.meta.dirname, '..', 'node_modules', 'node-pty', 'prebuilds', `darwin-${process.arch}`, 'spawn-helper')
if (process.platform === 'darwin' && existsSync(helper)) chmodSync(helper, 0o755)
