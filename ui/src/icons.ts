import {
  Activity, AppWindow, Calculator, Camera, ChartNoAxesColumn, Clock, Command, Cpu, Folder, Gauge, Globe, Keyboard, LayoutGrid, Lock, Monitor, MonitorOff, Moon,
  MousePointer2, Music, Play, SkipBack, SkipForward, SlidersVertical, SquareTerminal, Sun, SunDim, Volume1, Volume2, VolumeX, type IconNode,
} from 'lucide'
import type { ModeId, TileKind, WidgetKind } from '@lovye/shared'
import { s } from './dom.ts'

export function icon(node: IconNode): Node {
  return s('svg', { viewBox: '0 0 24 24', class: 'icon', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ...node.map(([tag, attributes]) => s(tag as 'path', attributes as Record<string, string>))) as unknown as Node
}

export const MODE_ICONS: Record<ModeId, IconNode> = {
  Pano: LayoutGrid, Yüzey: MousePointer2, Klavye: Keyboard, Terminal: SquareTerminal, Ekran: Monitor, Pencere: AppWindow, Dosya: Folder, Ses: Volume2, Sistem: Activity,
}

export const TILE_ICONS: Record<TileKind, IconNode> = { action: Play, app: AppWindow, folder: Folder, url: Globe, shortcut: Command, command: SquareTerminal }

export const WIDGET_ICONS: Record<WidgetKind, IconNode> = {
  key: LayoutGrid, clock: Clock, chart: ChartNoAxesColumn, meters: Gauge, media: Music, level: Volume2, mixer: SlidersVertical, processes: Cpu, windows: AppWindow,
}

export const ACTION_ICONS = {
  play: Play, previous: SkipBack, next: SkipForward, mute: VolumeX, louder: Volume2, quieter: Volume1, brighter: Sun, dimmer: SunDim, desktop: Monitor, shot: Camera,
  tasks: Activity, lock: Lock, sleep: Moon, display: MonitorOff, calculator: Calculator, prompt: SquareTerminal,
}
