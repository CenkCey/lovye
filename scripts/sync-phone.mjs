import { cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const targets = { ios: ['ios', 'Web'], android: ['android', 'app', 'src', 'main', 'assets', 'web'] }
const place = targets[process.argv[2]]
if (!place) throw new Error('Usage: node scripts/sync-phone.mjs <ios|android>')

const root = join(import.meta.dirname, '..')
const source = join(root, 'mobile', 'dist')
const target = join(root, ...place)

if (!existsSync(source)) throw new Error('mobile/dist is missing. Run: npm run build -w mobile')
rmSync(target, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
console.log(`${place.join('/')} is up to date`)
