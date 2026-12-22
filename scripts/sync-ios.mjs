import { cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const source = join(root, 'mobile', 'dist')
const target = join(root, 'ios', 'Web')

if (!existsSync(source)) throw new Error('mobile/dist is missing. Run: npm run build -w mobile')
rmSync(target, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
console.log('ios/Web is up to date')
