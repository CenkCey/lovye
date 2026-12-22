import { randomId, sameText } from '@lovye/shared'

export const TICKET_LIFETIME = 3 * 60_000
const MAX_MISSES = 5

export class Pairing {
  private token = ''
  private expires = 0
  private misses = 0
  private now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  issue(): { token: string; expires: number } {
    this.token = randomId(18)
    this.expires = this.now() + TICKET_LIFETIME
    this.misses = 0
    return { token: this.token, expires: this.expires }
  }

  redeem(token: string): boolean {
    if (!this.token || this.now() > this.expires) return false
    if (!sameText(token, this.token)) {
      if (++this.misses >= MAX_MISSES) this.cancel()
      return false
    }
    this.cancel()
    return true
  }

  cancel() {
    this.token = ''
    this.expires = 0
  }
}
