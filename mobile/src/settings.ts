import { loadSettings, saveSettings } from './native.ts'

export const FINISHES = [
  { id: 'turkuaz', name: 'Turkuaz', enamel: '#2f6a63', deep: '#24544e', lift: '#3d7d75', soft: '#c9dcd3', glass: '#0c2426', glassLift: '#17393b' },
  { id: 'gece', name: 'Gece', enamel: '#26324f', deep: '#1c2640', lift: '#36446a', soft: '#c5cee4', glass: '#0b1122', glassLift: '#1a2440' },
  { id: 'kiremit', name: 'Kiremit', enamel: '#8a3f2c', deep: '#6f3022', lift: '#a2513b', soft: '#f0d3c6', glass: '#26100b', glassLift: '#43201a' },
  { id: 'zeytin', name: 'Zeytin', enamel: '#575d33', deep: '#444926', lift: '#6b7242', soft: '#dfe2c4', glass: '#191b0d', glassLift: '#30341b' },
  { id: 'murdum', name: 'Mürdüm', enamel: '#5f3452', deep: '#4b2840', lift: '#754566', soft: '#e6cfdf', glass: '#1e0e19', glassLift: '#391f31' },
  { id: 'cinko', name: 'Çinko', enamel: '#4f5a61', deep: '#3e484e', lift: '#626e76', soft: '#d5dde1', glass: '#13181b', glassLift: '#273035' },
  { id: 'lacivert', name: 'Çini', enamel: '#1f558f', deep: '#174373', lift: '#316aa8', soft: '#c8dcf1', glass: '#081a2e', glassLift: '#143252' },
  { id: 'kahve', name: 'Kahve', enamel: '#5d4637', deep: '#49362a', lift: '#735848', soft: '#e5d6ca', glass: '#1c130d', glassLift: '#36271d' },
] as const

export const GLASSES = [
  { id: 'koyu', name: 'Koyu cam' },
  { id: 'fume', name: 'Füme cam' },
  { id: 'seffaf', name: 'Şeffaf cam' },
] as const

export const DENSITIES = [4, 6, 8] as const

export interface Settings {
  finish: (typeof FINISHES)[number]['id']
  glass: (typeof GLASSES)[number]['id']
  density: (typeof DENSITIES)[number]
  labels: boolean
  immersive: boolean
  performance: boolean
}

export const settings: Settings = { finish: 'turkuaz', glass: 'koyu', density: 8, labels: true, immersive: false, performance: false }

export function applySettings() {
  const root = document.documentElement
  const finish = FINISHES.find((f) => f.id === settings.finish) ?? FINISHES[0]
  const glass = {
    koyu: finish.glass,
    fume: `color-mix(in srgb, ${finish.glass} 72%, ${finish.enamel})`,
    seffaf: `color-mix(in srgb, ${finish.glass} 45%, ${finish.enamel})`,
  }[settings.glass]
  const colors = { enamel: finish.enamel, 'enamel-deep': finish.deep, 'enamel-lift': finish.lift, 'ivory-soft': finish.soft, glass, 'glass-lift': finish.glassLift, ink: finish.glass }
  for (const [name, value] of Object.entries(colors)) root.style.setProperty(`--${name}`, value)
  root.classList.toggle('immersive', settings.immersive)
  root.classList.toggle('performance', settings.performance)
}

export async function restoreSettings() {
  try {
    const saved = JSON.parse((await loadSettings()) ?? '{}') as Partial<Settings>
    if (FINISHES.some((f) => f.id === saved.finish)) settings.finish = saved.finish!
    if (GLASSES.some((g) => g.id === saved.glass)) settings.glass = saved.glass!
    if (DENSITIES.some((d) => d === saved.density)) settings.density = saved.density!
    for (const name of ['labels', 'immersive', 'performance'] as const) if (typeof saved[name] === 'boolean') settings[name] = saved[name]
  } catch {
    await saveSettings('{}')
  }
  applySettings()
}

export function changeSettings(change: Partial<Settings>) {
  Object.assign(settings, change)
  applySettings()
  void saveSettings(JSON.stringify(settings))
}
