import type { League } from '@lovye/shared'
import { h, s } from './dom.ts'
import type { Link } from './link.ts'
import { feel } from './native.ts'

const TICKS = 48
const HOLD = 2500

export function leagueCard(link: Link): HTMLElement {
  const title = h('h1', {})
  const note = h('p', {})
  const number = h('output', {})
  const ticks = Array.from({ length: TICKS }, (_, i) => s('line', { y1: -92, y2: i % 4 === 0 ? -74 : -80, transform: `rotate(${(i * 360) / TICKS})` }))
  const accept = h('button', { type: 'button', className: 'accept' }, 'Kabul et')
  const decline = h('button', { type: 'button', className: 'decline' }, 'Reddet')
  const card = h('div', { className: 'league', role: 'alertdialog', hidden: true, aria: { label: 'League of Legends maçı' } },
    h('div', { className: 'countdown' }, s('svg', { viewBox: '-100 -100 200 200' }, ...ticks) as unknown as Node, number),
    h('div', {}, title, note, h('div', { className: 'answers' }, accept, decline)))

  let id = ''
  let deadline = 0
  let total = 12
  let response = 'None'
  let timer: ReturnType<typeof setInterval> | undefined
  let closing: ReturnType<typeof setTimeout> | undefined

  const draw = () => {
    const left = Math.max(0, (deadline - Date.now()) / 1000)
    number.textContent = String(Math.ceil(left))
    ticks.forEach((tick, i) => tick.classList.toggle('lit', i / TICKS < left / total))
  }
  const finish = (heading: string, detail: string) => {
    if (!id) return
    id = ''
    clearInterval(timer)
    title.textContent = heading
    note.textContent = detail
    accept.hidden = decline.hidden = true
    closing = setTimeout(() => (card.hidden = true), HOLD)
  }
  const show = (check: NonNullable<League['check']>) => {
    if (id !== check.id) {
      clearTimeout(closing)
      clearInterval(timer)
      id = check.id
      total = Math.max(1, check.secondsLeft)
      deadline = Date.now() + check.secondsLeft * 1000
      card.hidden = false
      feel('warning')
      timer = setInterval(draw, 200)
    }
    response = check.response
    if (response === 'Declined') return finish('Reddedildi', 'Maç reddedildi.')
    title.textContent = response === 'Accepted' ? 'Kabul edildi' : 'Maç bulundu'
    note.textContent = response === 'Accepted' ? 'Diğer oyuncular bekleniyor.' : 'League of Legends'
    accept.hidden = response === 'Accepted'
    decline.hidden = false
    draw()
  }
  const update = (league: League | null) => {
    if (league?.check) return show(league.check)
    if (!id) return
    if (response === 'Accepted' && league?.phase === 'ChampSelect') {
      feel('success')
      return finish('Maç başlıyor', 'Şampiyon seçimi açıldı.')
    }
    finish(response === 'Accepted' ? 'Yeniden sıradasın' : 'Süre doldu', response === 'Accepted' ? 'Başka bir oyuncu kabul etmedi.' : 'Maç yanıtlanmadı.')
  }
  const answer = (value: boolean) => {
    feel('press')
    link.call('league.answer', { id, accept: value }).catch((error: Error) => (note.textContent = error.message))
  }
  accept.onclick = () => answer(true)
  decline.onclick = () => answer(false)
  link.on('league', update)
  link.on('state', () => {
    if (link.state === 'online') link.call('league.get').then(update, () => undefined)
    else update(null)
  })
  return card
}
