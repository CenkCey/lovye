import { clipboard } from 'electron'
import { randomId, type Clip } from '@lovye/shared'

const LIMIT = 20
const EVERY = 1500
const MAX_LENGTH = 10_000

export class Clipboard {
  private clips: Clip[] = []
  private isPrivate: () => boolean
  private timer?: ReturnType<typeof setInterval>

  constructor(isPrivate: () => boolean) {
    this.isPrivate = isPrivate
  }

  watch(on: boolean) {
    if (on && !this.timer) this.timer = setInterval(() => void this.remember(), EVERY)
    if (!on) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }

  read(): Promise<string> {
    return clipboard.readText()
  }

  async write(text: string): Promise<void> {
    await clipboard.writeText(text)
    await this.remember()
  }

  async history(): Promise<Clip[]> {
    await this.remember()
    return this.clips
  }

  private async remember(): Promise<void> {
    if (this.isPrivate()) return
    const text = await clipboard.readText().catch(() => '')
    if (!text.trim() || text.length > MAX_LENGTH || this.clips[0]?.text === text) return
    this.clips = [{ id: randomId(6), text }, ...this.clips.filter((c) => c.text !== text)].slice(0, LIMIT)
  }
}
