import type { FileEntry, FileListing } from '@lovye/shared'
import { h, icon, percent, size } from '@lovye/ui'
import { File, Folder } from 'lucide'
import { addTile } from './home.ts'
import { Picker } from './list.ts'
import type { Context, Mode } from './mode.ts'

const COMPUTER = 'computer:'
const DAY = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'short', year: 'numeric' })

export function files(): Mode {
  let context: Context
  let listing: FileListing = { path: '', parent: null, entries: [] }
  let title: HTMLElement
  let busy = false
  let isDeleting = false

  const isDrives = () => listing.path === COMPUTER
  const go = async (path: string, from?: string) => {
    listing = await context.link.call('files.list', { path })
    title.textContent = isDrives() ? 'Bu bilgisayar' : listing.path
    picker.fill(listing.entries, 'Bu klasör boş', listing.entries.findIndex((e) => e.path === from))
    if (from) picker.move(0)
    drawKeys()
  }
  const transfer = async (name: string, work: (onProgress: (ratio: number) => void) => Promise<void>) => {
    if (busy) return context.say('Önceki aktarımın bitmesini bekle')
    busy = true
    try {
      await work((ratio) => (title.textContent = `${name} ${percent(Math.min(1, ratio))}`))
    } finally {
      busy = false
      title.textContent = listing.path
    }
  }
  const open = async (entry: FileEntry | undefined) => {
    if (!entry) return
    if (entry.dir) return go(entry.path)
    await transfer(entry.name, (progress) => context.link.download(entry.path, progress))
  }
  const picker = new Picker<FileEntry>(
    (e) => [
      h('i', { className: e.dir ? 'symbol folder' : 'symbol' }, icon(e.dir ? Folder : File)),
      h('span', {}, h('b', {}, e.name), !e.dir || e.modified ? h('small', {}, e.dir ? DAY.format(e.modified) : `${size(e.size)}, ${DAY.format(e.modified)}`) : ''),
    ],
    (entry) => void open(entry).catch((e) => context.report(e)),
  )
  const send = () => {
    const input = h('input', { type: 'file', multiple: true })
    input.onchange = async () => {
      const dir = listing.path
      try {
        for (const file of input.files ?? []) await transfer(file.name, (progress) => context.link.upload(dir, file, progress))
        await go(dir)
        context.say('Dosyalar bilgisayara kaydedildi')
      } catch (error) {
        context.report(error)
      }
    }
    input.click()
  }
  const remove = async () => {
    const entry = picker.chosen
    if (!entry) return
    if (!isDeleting) {
      isDeleting = true
      drawKeys()
      setTimeout(() => {
        isDeleting = false
        if (title.isConnected) drawKeys()
      }, 4000)
      return
    }
    isDeleting = false
    await context.link.call('files.trash', { path: entry.path })
    context.say(`${entry.name} çöp kutusuna taşındı`)
    await go(listing.path)
  }
  const create = async () => {
    const name = window.prompt('Yeni klasörün adı')
    if (!name) return
    await context.link.call('files.folder', { path: listing.path, name })
    await go(listing.path)
  }
  const drawKeys = () => {
    const safe = (work: () => Promise<unknown>) => () => void work().catch(context.report)
    const up = { label: 'Üst klasör', press: safe(async () => listing.parent !== null && go(listing.parent, listing.path)) }
    context.setKeys(
      isDrives()
        ? [{ label: 'Kullanıcı klasörü', press: safe(() => go('')) }]
        : [
            up,
            { label: 'Telefondan gönder', press: send },
            { label: 'PC’de aç', press: safe(async () => picker.chosen && context.link.call('files.open', { path: picker.chosen.path })) },
            { label: 'Panoya ekle', press: safe(async () => picker.chosen && addTile(context, { kind: 'folder', ref: picker.chosen.path, label: picker.chosen.name })) },
            { label: 'Yeni klasör', press: safe(create) },
            { label: isDeleting ? 'Silmeyi onayla' : 'Sil', pressed: isDeleting, press: safe(remove) },
          ],
    )
  }

  return {
    name: 'Dosya',
    step: 22,
    open(stage, ctx) {
      context = ctx
      title = h('p', { className: 'path' })
      stage.append(h('div', { className: 'column glass' }, title, picker.element))
      ctx.setHub('Aç')
      drawKeys()
      go(listing.path).catch((error) => {
        ctx.report(error)
        if (listing.path) go('').catch(ctx.report)
      })
    },
    turn: (steps) => {
      isDeleting = false
      picker.move(steps)
    },
    hub: (down) => {
      if (down) open(picker.chosen).catch(context.report)
    },
  }
}
