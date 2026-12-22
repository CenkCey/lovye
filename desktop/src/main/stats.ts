import { statfs } from 'node:fs/promises'
import { cpus, freemem, homedir, totalmem, uptime } from 'node:os'
import { parse } from 'node:path'
import type { SystemStats } from '@lovye/shared'
import type { Desk } from './desk.ts'

let last = sample()

function sample() {
  let idle = 0
  let total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.idle + times.user + times.sys + times.nice + times.irq
  }
  return { idle, total }
}

export async function readStats(desk: Desk): Promise<SystemStats> {
  const now = sample()
  const total = now.total - last.total
  const cpu = total > 0 ? 1 - (now.idle - last.idle) / total : 0
  last = now
  const disk = await statfs(parse(homedir()).root)
  const memoryTotal = totalmem()
  const memoryUsed = memoryTotal - freemem()
  const { level, charging } = desk.battery()
  return {
    cpu,
    memory: memoryUsed / memoryTotal,
    memoryUsed,
    memoryTotal,
    disk: 1 - disk.bavail / disk.blocks,
    diskFree: disk.bavail * disk.bsize,
    battery: level,
    charging,
    uptime: uptime(),
  }
}
