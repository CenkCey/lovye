import type { GlassId, Look, ThemeId } from '@lovye/shared'

export interface Theme {
  id: ThemeId
  name: string
  base: string
  tones: [string, string, string, string]
  ink: string
  accent: string
  line: string
  dark?: true
}

export const THEMES: Theme[] = [
  { id: 'sabah', name: 'Sabah', base: '#edf2fc', tones: ['#bcd6ff', '#ffdccb', '#dcd3ff', '#cdf0ec'], ink: '#2b3550', accent: '#8fb4fa', line: '#4a78d8' },
  { id: 'nane', name: 'Nane', base: '#ebf7f2', tones: ['#b5ead7', '#cbe5fb', '#e4f4c6', '#abdfdd'], ink: '#1f443f', accent: '#7fd0b7', line: '#2b8f77' },
  { id: 'lavanta', name: 'Lavanta', base: '#f2eefb', tones: ['#d3c7fd', '#f7d3e8', '#c9daff', '#e6dfff'], ink: '#3a3157', accent: '#b5a2f0', line: '#7a62cf' },
  { id: 'seftali', name: 'Şeftali', base: '#fef2ea', tones: ['#ffd2b8', '#ffe6b5', '#ffcacd', '#fbdfee'], ink: '#573628', accent: '#f8b191', line: '#c9623a' },
  { id: 'gul', name: 'Gül', base: '#fcf0f3', tones: ['#ffc8d6', '#ffdec9', '#e8d4fb', '#ffe2ea'], ink: '#56303f', accent: '#f0a3ba', line: '#c4527a' },
  { id: 'deniz', name: 'Deniz', base: '#e9f5f9', tones: ['#aedff1', '#c3ebdf', '#c8d4fb', '#d8f3fb'], ink: '#1f4054', accent: '#83c8e2', line: '#2683a8' },
  { id: 'vanilya', name: 'Vanilya', base: '#fbf6e8', tones: ['#ffecb8', '#e2f1cd', '#ffdcc8', '#fdf3d1'], ink: '#4c4227', accent: '#ecc877', line: '#9c7318' },
  { id: 'gece', name: 'Gece', base: '#2a2d45', tones: ['#37436f', '#553f62', '#2d5163', '#433c6c'], ink: '#f1f0fb', accent: '#5a69b8', line: '#b9c5ff', dark: true },
]

export const GLASSES: { id: GlassId; name: string; clarity: number }[] = [
  { id: 'duru', name: 'Duru', clarity: 0.3 },
  { id: 'buzlu', name: 'Buzlu', clarity: 0.5 },
  { id: 'opak', name: 'Opak', clarity: 0.78 },
]

export const themeOf = (id: ThemeId): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!

export function wallpaper({ base, tones: [a, b, c, d] }: Theme): string {
  return [
    `radial-gradient(46% 70% at 12% 8%, ${a}, transparent 72%)`,
    `radial-gradient(50% 74% at 88% 96%, ${b}, transparent 70%)`,
    `radial-gradient(44% 66% at 74% 6%, ${c}, transparent 72%)`,
    `radial-gradient(48% 70% at 24% 100%, ${d}, transparent 72%)`,
    base,
  ].join(', ')
}

export function applyLook(look: Look, root: HTMLElement) {
  const theme = themeOf(look.theme)
  const clarity = (GLASSES.find((g) => g.id === look.glass) ?? GLASSES[1]!).clarity * (theme.dark ? 0.3 : 1)
  const values: Record<string, string> = {
    wallpaper: wallpaper(theme),
    base: theme.base,
    ink: theme.ink,
    soft: `color-mix(in srgb, ${theme.ink} 84%, ${theme.dark ? theme.base : '#ffffff'})`,
    accent: theme.accent,
    line: theme.line,
    clarity: String(clarity),
    rim: theme.dark ? 'rgb(255 255 255 / 0.34)' : 'rgb(255 255 255 / 0.95)',
    shade: `color-mix(in srgb, ${theme.dark ? '#05060f' : theme.ink} ${theme.dark ? 60 : 26}%, transparent)`,
    solid: theme.dark ? '#3a3e5c' : '#ffffff',
    danger: theme.dark ? '#ff9d95' : '#c0433b',
    'danger-soft': theme.dark ? '#7a4452' : '#ffcfca',
  }
  theme.tones.forEach((tone, i) => (values[`tone${i + 1}`] = tone))
  for (const [name, value] of Object.entries(values)) root.style.setProperty(`--${name}`, value)
  root.style.colorScheme = theme.dark ? 'dark' : 'light'
  root.classList.toggle('immersive', look.immersive)
  root.classList.toggle('performance', look.performance)
}
