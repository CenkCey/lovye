import { statfs } from 'node:fs/promises'
import { cpus, freemem, homedir, totalmem, uptime } from 'node:os'
import { parse } from 'node:path'
import { HISTORY_LENGTH, METRICS, type Metric, type SystemStats } from '@lovye/shared'
import type { Desk } from './desk.ts'

const EVERY = 1000
const IDLE_LIMIT = 20_000

function processorTimes() {
  let idle = 0
  let total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.idle + times.user + times.sys + times.nice + times.irq
  }
  return { idle, total }
}

export class Sampler {
  private desk: Desk
  private history = Object.fromEntries(METRICS.map((m) => [m, []])) as unknown as Record<Metric, number[]>
  private times = processorTimes()
  private traffic: { at: number; received: number; sent: number } | null = null
  private hasGpu = false
  private timer?: ReturnType<typeof setInterval>
  private asked = 0

  constructor(desk: Desk) {
    this.desk = desk
  }

  async read(): Promise<SystemStats> {
    this.asked = Date.now()
    if (!this.timer) {
      this.sample()
      this.timer = setInterval(() => this.sample(), EVERY)
    }
    const disk = await statfs(parse(homedir()).root)
    const memoryTotal = totalmem()
    const { level, charging } = this.desk.battery()
    const last = (m: Metric) => this.history[m].at(-1) ?? 0
    return {
      cpu: last('cpu'),
      gpu: this.hasGpu ? last('gpu') : null,
      memory: last('memory'),
      memoryUsed: last('memory') * memoryTotal,
      memoryTotal,
      down: last('down'),
      up: last('up'),
      disk: 1 - disk.bavail / disk.blocks,
      diskFree: disk.bavail * disk.bsize,
      battery: level,
      charging,
      uptime: uptime(),
      history: this.history,
    }
  }

  private sample() {
    if (Date.now() - this.asked > IDLE_LIMIT) {
      clearInterval(this.timer)
      this.timer = undefined
      this.traffic = null
      for (const metric of METRICS) this.history[metric] = []
      return
    }
    const now = processorTimes()
    const total = now.total - this.times.total
    this.push('cpu', total > 0 ? 1 - (now.idle - this.times.idle) / total : 0)
    this.times = now
    this.push('memory', 1 - freemem() / totalmem())
    const gpu = this.desk.graphicsLoad()
    this.hasGpu = gpu !== null
    if (gpu !== null) this.push('gpu', gpu)
    const { received, sent } = this.desk.traffic()
    const at = Date.now()
    if (this.traffic) {
      const seconds = Math.max(0.2, (at - this.traffic.at) / 1000)
      this.push('down', Math.max(0, received - this.traffic.received) / seconds)
      this.push('up', Math.max(0, sent - this.traffic.sent) / seconds)
    }
    this.traffic = { at, received, sent }
  }

  private push(metric: Metric, value: number) {
    const rounded = value <= 1 ? Math.round(value * 1000) / 1000 : Math.round(value)
    this.history[metric] = [...this.history[metric], rounded].slice(-HISTORY_LENGTH)
  }
}
