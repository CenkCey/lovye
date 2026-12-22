export const COLUMNS = 8
export const ROWS = 4
export const TILE_KINDS = ['action', 'app', 'folder', 'url', 'shortcut', 'command'] as const
export const WIDGET_KINDS = ['key', 'clock', 'chart', 'meters', 'media', 'level', 'mixer', 'processes', 'windows'] as const
export const CHARTS = ['cpu', 'gpu', 'memory', 'network'] as const
export const LEVELS = ['volume', 'brightness'] as const
export const THEME_IDS = ['sabah', 'nane', 'lavanta', 'seftali', 'gul', 'deniz', 'vanilya', 'gece'] as const
export const GLASS_IDS = ['duru', 'buzlu', 'opak'] as const
export const MODE_IDS = ['Pano', 'Yüzey', 'Klavye', 'Terminal', 'Ekran', 'Pencere', 'Dosya', 'Ses', 'Sistem'] as const

export type TileKind = (typeof TILE_KINDS)[number]
export type WidgetKind = (typeof WIDGET_KINDS)[number]
export type ChartKind = (typeof CHARTS)[number]
export type LevelKind = (typeof LEVELS)[number]
export type ThemeId = (typeof THEME_IDS)[number]
export type GlassId = (typeof GLASS_IDS)[number]
export type ModeId = (typeof MODE_IDS)[number]

export interface Tile {
  kind: TileKind
  ref: string
  label: string
}

export interface Size {
  w: number
  h: number
}

export interface Widget extends Size {
  id: string
  kind: WidgetKind
  x: number
  y: number
  tile?: Tile
  chart?: ChartKind
  level?: LevelKind
}

export interface Page {
  id: string
  name: string
  widgets: Widget[]
}

export interface Look {
  theme: ThemeId
  glass: GlassId
  labels: boolean
  immersive: boolean
  performance: boolean
  modes: ModeId[]
}

export interface Design {
  look: Look
  pages: Page[]
}

export const SMALLEST: Record<WidgetKind, Size> = {
  key: { w: 1, h: 1 }, clock: { w: 2, h: 1 }, chart: { w: 2, h: 1 }, meters: { w: 2, h: 2 }, media: { w: 3, h: 1 },
  level: { w: 1, h: 1 }, mixer: { w: 2, h: 2 }, processes: { w: 2, h: 2 }, windows: { w: 2, h: 2 },
}

const MAX_PAGES = 10
const MAX_REF = 1000
const MAX_LABEL = 60

export const overlaps = (a: Omit<Widget, 'id' | 'kind'>, b: Omit<Widget, 'id' | 'kind'>): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export const fits = (page: Page, spot: Omit<Widget, 'id' | 'kind'>, ignore = ''): boolean =>
  spot.x >= 0 && spot.y >= 0 && spot.x + spot.w <= COLUMNS && spot.y + spot.h <= ROWS && page.widgets.every((w) => w.id === ignore || !overlaps(spot, w))

export function freeSpot(page: Page, { w, h }: Size): { x: number; y: number } | null {
  for (let y = 0; y + h <= ROWS; y++) for (let x = 0; x + w <= COLUMNS; x++) if (fits(page, { x, y, w, h })) return { x, y }
  return null
}

export function webAddress(value: string): string | null {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T)
const isText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= limit
const refuse = (): never => {
  throw new Error('Tasarım geçersiz.')
}

function checkTile(value: Tile | undefined): Tile {
  const isValid = isOneOf(TILE_KINDS, value?.kind) && isText(value?.ref, MAX_REF) && isText(value?.label, MAX_LABEL) && (value!.kind !== 'url' || webAddress(value!.ref) !== null)
  return isValid ? { kind: value!.kind, ref: value!.ref, label: value!.label } : refuse()
}

function checkWidget(value: Widget): Widget {
  if (!isText(value?.id, 40) || !isOneOf(WIDGET_KINDS, value.kind)) return refuse()
  const { id, kind, x, y, w, h } = value
  const least = SMALLEST[kind]
  if (![x, y, w, h].every(Number.isInteger) || w < least.w || h < least.h) return refuse()
  const clean: Widget = { id, kind, x, y, w, h }
  if (kind === 'key') clean.tile = checkTile(value.tile)
  if (kind === 'chart') clean.chart = isOneOf(CHARTS, value.chart) ? value.chart : refuse()
  if (kind === 'level') clean.level = isOneOf(LEVELS, value.level) ? value.level : refuse()
  return clean
}

export function checkDesign(value: unknown): Design {
  const { look, pages } = (value ?? {}) as Partial<Design>
  if (!look || !isOneOf(THEME_IDS, look.theme) || !isOneOf(GLASS_IDS, look.glass) || !Array.isArray(look.modes) || look.modes.length === 0) return refuse()
  if (!look.modes.every((m) => isOneOf(MODE_IDS, m)) || new Set(look.modes).size !== look.modes.length) return refuse()
  if (!Array.isArray(pages) || pages.length < 1 || pages.length > MAX_PAGES) return refuse()
  const clean = pages.map((page): Page => {
    if (!isText(page?.id, 40) || !isText(page.name, 30) || !Array.isArray(page.widgets) || page.widgets.length > COLUMNS * ROWS) return refuse()
    const checked: Page = { id: page.id, name: page.name, widgets: [] }
    for (const raw of page.widgets) {
      const widget = checkWidget(raw)
      if (!fits(checked, widget)) return refuse()
      checked.widgets.push(widget)
    }
    return checked
  })
  const { theme, glass, labels, immersive, performance, modes } = look
  return { look: { theme, glass, labels: labels === true, immersive: immersive === true, performance: performance === true, modes: [...modes] }, pages: clean }
}

export const sameDesign = (a: Design, b: Design): boolean => JSON.stringify(checkDesign(a)) === JSON.stringify(checkDesign(b))

const key = (x: number, y: number, ref: string, label: string): Widget => ({ id: `tus-${ref}`, kind: 'key', x, y, w: 1, h: 1, tile: { kind: 'action', ref, label } })

export const DEFAULT_DESIGN: Design = {
  look: { theme: 'sabah', glass: 'buzlu', labels: true, immersive: false, performance: false, modes: [...MODE_IDS] },
  pages: [
    {
      id: 'ana', name: 'Ana sayfa',
      widgets: [
        { id: 'saat', kind: 'clock', x: 0, y: 0, w: 2, h: 1 },
        { id: 'ses', kind: 'level', level: 'volume', x: 2, y: 0, w: 3, h: 1 },
        { id: 'isik', kind: 'level', level: 'brightness', x: 5, y: 0, w: 3, h: 1 },
        { id: 'islemci', kind: 'chart', chart: 'cpu', x: 0, y: 1, w: 3, h: 2 },
        { id: 'ekran-karti', kind: 'chart', chart: 'gpu', x: 3, y: 1, w: 3, h: 2 },
        { id: 'olcum', kind: 'meters', x: 6, y: 1, w: 2, h: 2 },
        key(0, 3, 'desktop', 'Masaüstü'), key(1, 3, 'shot', 'Görüntü al'), key(2, 3, 'tasks', 'Görevler'), key(3, 3, 'lock', 'Kilitle'),
        key(4, 3, 'previous', 'Önceki'), key(5, 3, 'play', 'Çal'), key(6, 3, 'next', 'Sonraki'), key(7, 3, 'mute', 'Sustur'),
      ],
    },
    {
      id: 'medya', name: 'Medya',
      widgets: [
        { id: 'parca', kind: 'media', x: 0, y: 0, w: 4, h: 2 },
        { id: 'karistirici', kind: 'mixer', x: 4, y: 0, w: 4, h: 4 },
        key(0, 2, 'quieter', 'Sesi kıs'), key(1, 2, 'louder', 'Sesi aç'), key(2, 2, 'dimmer', 'Karart'), key(3, 2, 'brighter', 'Aydınlat'),
        key(0, 3, 'calculator', 'Hesap'), key(1, 3, 'prompt', 'Komut'), key(2, 3, 'display', 'Ekranı kapat'), key(3, 3, 'sleep', 'Uyut'),
      ],
    },
  ],
}
