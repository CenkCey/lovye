import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_DESIGN, checkDesign, freeSpot, webAddress, sameDesign, type Design, type Widget } from '../src/index.ts'

const change = (edit: (design: Design) => void) => {
  const design = structuredClone(DEFAULT_DESIGN)
  edit(design)
  return () => checkDesign(design)
}

test('the default design is valid', () => {
  assert.deepEqual(checkDesign(DEFAULT_DESIGN), DEFAULT_DESIGN)
})

test('overlapping, oversized and unknown widgets are refused', () => {
  assert.throws(change((d) => (d.pages[0]!.widgets[0]!.w = 3)))
  assert.throws(change((d) => (d.pages[0]!.widgets[2]!.x = 6)))
  assert.throws(change((d) => (d.pages[1]!.widgets[0]!.h = 0)))
  assert.throws(change((d) => ((d.pages[0]!.widgets[0] as { kind: string }).kind = 'other')))
  assert.throws(change((d) => (d.pages = [])))
  assert.throws(change((d) => (d.look.modes = [])))
  assert.throws(() => checkDesign(null))
})

test('unknown fields are dropped', () => {
  const design = structuredClone(DEFAULT_DESIGN) as Design & { extra?: number }
  design.extra = 1
  assert.ok(!('extra' in checkDesign(design)))
})

test('the order of fields does not make two designs different', () => {
  const shuffled = structuredClone(DEFAULT_DESIGN)
  shuffled.pages[0]!.widgets = shuffled.pages[0]!.widgets.map((w) => Object.fromEntries(Object.entries(w).reverse()) as unknown as Widget)
  assert.ok(sameDesign(shuffled, DEFAULT_DESIGN))
  shuffled.pages[0]!.widgets.pop()
  assert.ok(!sameDesign(shuffled, DEFAULT_DESIGN))
})

test('only web links can become link keys', () => {
  assert.equal(webAddress('example.com'), 'https://example.com/')
  for (const link of ['file:///C:/Windows', 'javascript:alert(1)', 'ms-settings:', '']) assert.equal(webAddress(link), null, link)
})

test('a free spot is found, or none on a full page', () => {
  const widgets: Widget[] = [{ id: 'a', kind: 'clock', x: 0, y: 0, w: 7, h: 4 }]
  assert.deepEqual(freeSpot({ id: 'p', name: 'p', widgets }, { w: 1, h: 2 }), { x: 7, y: 0 })
  assert.equal(freeSpot({ id: 'p', name: 'p', widgets }, { w: 2, h: 1 }), null)
})
