import { randomInt } from 'node:crypto'
import { sameText, type League } from '@lovye/shared'
import type { LeagueWatch } from './league.ts'
import type { Store } from './store.ts'

const MAX_MISSES = 5
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

interface Message {
  message_id: number
  chat: { id: number; type: string }
  text?: string
}

interface Update {
  update_id: number
  message?: Message
  callback_query?: { id: string; data?: string; message?: Message }
}

class TelegramError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`Telegram ${status}`)
    this.status = status
  }
}

export class Telegram {
  state: 'off' | 'waiting' | 'paired' | 'invalid' = 'off'
  code = ''
  private token = ''
  private chat: number | null = null
  private run = 0
  private offset = 0
  private misses = 0
  private sent: { check: string; message: Promise<number | null> } | null = null
  private store: Store
  private league: LeagueWatch
  private onChange: () => void

  constructor(store: Store, league: LeagueWatch, onChange: () => void) {
    this.store = store
    this.league = league
    this.onChange = onChange
  }

  start() {
    const saved = this.store.telegram
    const run = ++this.run
    this.token = saved?.token ?? ''
    this.chat = saved?.chat ?? null
    this.offset = 0
    this.state = !this.token ? 'off' : this.chat === null ? 'waiting' : 'paired'
    this.renewCode()
    this.onChange()
    if (this.token) void this.loop(run)
  }

  use(token: string) {
    this.store.telegram = token ? { token, chat: null } : null
    this.start()
  }

  follow(league: League | null, isPhoneWatching: boolean) {
    const check = league?.check
    if (this.sent && this.sent.check !== check?.id) {
      const { message } = this.sent
      this.sent = null
      void this.close(message, league?.phase === 'ChampSelect' ? 'Şampiyon seçimi başlıyor.' : 'Bu maç bitti.')
    }
    if (this.state !== 'paired' || !check || this.sent || check.response !== 'None' || isPhoneWatching) return
    const buttons = [
      { text: 'Kabul et', callback_data: `kabul:${check.id}` },
      { text: 'Reddet', callback_data: `ret:${check.id}` },
    ]
    const message = this.call<Message>('sendMessage', {
      chat_id: this.chat,
      text: `Maç bulundu. Yanıtlamak için ${check.secondsLeft} saniyen var.`,
      reply_markup: { inline_keyboard: [buttons] },
    }).then((m) => m.message_id, () => null)
    this.sent = { check: check.id, message }
  }

  private renewCode() {
    this.code = String(randomInt(100_000, 1_000_000))
    this.misses = 0
  }

  private async close(message: Promise<number | null>, text: string) {
    const id = await message
    if (id) await this.call('editMessageText', { chat_id: this.chat, message_id: id, text }).catch(() => undefined)
  }

  private async call<T>(method: string, body: unknown, limit = 10_000): Promise<T> {
    const response = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(limit),
    }).catch(() => {
      throw new TelegramError(0)
    })
    if (!response.ok) throw new TelegramError(response.status)
    return ((await response.json()) as { result: T }).result
  }

  private async loop(run: number) {
    while (run === this.run) {
      try {
        const updates = await this.call<Update[]>('getUpdates', { offset: this.offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, 60_000)
        for (const update of updates) {
          if (run !== this.run) return
          this.offset = update.update_id + 1
          await this.handle(update).catch(() => undefined)
        }
      } catch (error) {
        if (run !== this.run) return
        const { status } = error as TelegramError
        if (status === 401 || status === 404) {
          this.state = 'invalid'
          return this.onChange()
        }
        await pause(status === 409 ? 30_000 : 5000)
      }
    }
  }

  private async handle({ message, callback_query: press }: Update) {
    if (message) return this.pair(message)
    if (!press) return
    const [choice, check] = (press.data ?? '').split(':')
    const isOwner = this.chat !== null && press.message?.chat.id === this.chat
    let text = 'Bu maç artık geçerli değil.'
    if (isOwner && check && (choice === 'kabul' || choice === 'ret')) {
      const accept = choice === 'kabul'
      await this.league.answer(check, accept).then(() => (text = accept ? 'Kabul edildi.' : 'Reddedildi.'), () => undefined)
    }
    await this.call('answerCallbackQuery', { callback_query_id: press.id, text })
  }

  private async pair({ chat, text }: Message) {
    const code = /^\/start\s+(\d{6})$/.exec(text?.trim() ?? '')?.[1]
    if (chat.type !== 'private' || !code || this.state !== 'waiting') return
    if (!sameText(code, this.code)) {
      if (++this.misses >= MAX_MISSES) {
        this.renewCode()
        this.onChange()
      }
      return
    }
    this.chat = chat.id
    this.state = 'paired'
    this.store.telegram = { token: this.token, chat: chat.id }
    this.onChange()
    await this.call('sendMessage', { chat_id: chat.id, text: 'Lövye bağlandı. Telefonda Lövye kapalıyken maç bulunursa buradan haber vereceğim.' })
  }
}
