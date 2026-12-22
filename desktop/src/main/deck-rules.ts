import { TILE_KINDS, type Deck, type Tile } from '@lovye/shared'

const MAX_PAGES = 12
const MAX_TILES = 64
const MAX_REF = 1000
const MAX_LABEL = 60

export function webAddress(value: string): string | null {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

function isTile(value: unknown): value is Tile {
  const tile = value as Tile | null
  return (
    typeof tile === 'object' &&
    tile !== null &&
    typeof tile.id === 'string' &&
    tile.id.length <= 40 &&
    TILE_KINDS.includes(tile.kind) &&
    typeof tile.ref === 'string' &&
    tile.ref.length > 0 &&
    tile.ref.length <= MAX_REF &&
    typeof tile.label === 'string' &&
    tile.label.length <= MAX_LABEL &&
    (tile.kind !== 'url' || webAddress(tile.ref) !== null)
  )
}

export function checkDeck(value: unknown): Deck {
  const isDeck = Array.isArray(value) && value.length > 0 && value.length <= MAX_PAGES && value.every((page) => Array.isArray(page) && page.length <= MAX_TILES && page.every(isTile))
  if (!isDeck) throw new Error('Tuş düzeni geçersiz.')
  return (value as Deck).map((page) => page.map(({ id, kind, ref, label }) => ({ id, kind, ref, label })))
}

const action = (ref: string, label: string): Tile => ({ id: ref, kind: 'action', ref, label })

export const DEFAULT_DECK: Deck = [
  [
    action('play', 'Çal'), action('previous', 'Önceki'), action('next', 'Sonraki'), action('mute', 'Sustur'),
    action('desktop', 'Masaüstü'), action('shot', 'Ekran görüntüsü'), action('tasks', 'Görev Yöneticisi'), action('lock', 'Kilitle'),
  ],
  [
    action('calculator', 'Hesap makinesi'), action('prompt', 'Komut İstemi'), action('quieter', 'Sesi kıs'), action('louder', 'Sesi aç'),
    action('dimmer', 'Karart'), action('brighter', 'Aydınlat'), action('display', 'Ekranı kapat'), action('sleep', 'Uyut'),
  ],
]
