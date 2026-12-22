import type { MixerEntry, NowPlaying, ProcessInfo, SystemStats, Volume, WindowInfo } from '@lovye/shared'
import type { Source } from './actions.ts'

export interface Topics {
  clock: Date
  stats: SystemStats
  media: NowPlaying | null
  volume: Volume
  brightness: number | null
  mixer: MixerEntry[]
  processes: ProcessInfo[]
  windows: WindowInfo[]
}

type Name = keyof Topics
type Listener<K extends Name> = (value: Topics[K]) => void

const EVERY: Record<Name, number> = { clock: 1000, stats: 1000, media: 2000, volume: 2500, brightness: 8000, mixer: 2500, processes: 3000, windows: 3000 }

export class Feed {
  private source: Source
  private topics = new Map<Name, { listeners: Set<Listener<never>>; last: unknown; timer: ReturnType<typeof setInterval> }>()

  constructor(source: Source) {
    this.source = source
  }

  watch<K extends Name>(name: K, listener: Listener<K>): () => void {
    let topic = this.topics.get(name)
    if (!topic) {
      topic = { listeners: new Set(), last: undefined, timer: setInterval(() => void this.refresh(name), EVERY[name]) }
      this.topics.set(name, topic)
      void this.refresh(name)
    }
    topic.listeners.add(listener as Listener<never>)
    if (topic.last !== undefined) listener(topic.last as Topics[K])
    return () => {
      topic.listeners.delete(listener as Listener<never>)
      if (topic.listeners.size > 0 || this.topics.get(name) !== topic) return
      clearInterval(topic.timer)
      this.topics.delete(name)
    }
  }

  private read(name: Name): Promise<unknown> {
    const { call } = this.source
    if (name === 'clock') return Promise.resolve(new Date())
    if (name === 'stats') return call('system.stats')
    if (name === 'media') return call('media.get')
    if (name === 'volume') return call('volume.get')
    if (name === 'brightness') return call('brightness.get')
    if (name === 'mixer') return call('mixer.list')
    if (name === 'processes') return call('system.processes')
    return call('windows.list')
  }

  async refresh(name: Name) {
    try {
      const value = await this.read(name)
      const topic = this.topics.get(name)
      if (!topic) return
      topic.last = value
      for (const listener of topic.listeners) (listener as (value: unknown) => void)(value)
    } catch {
      return
    }
  }
}
