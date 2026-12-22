import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Transfers, listFiles, makeFolder, safeName } from '../src/main/files.ts'

const scratch = () => mkdtempSync(join(tmpdir(), 'lovye-'))

test('an upload never overwrites an existing file', async () => {
  const dir = scratch()
  writeFileSync(join(dir, 'not.txt'), 'eski')
  const transfers = new Transfers()
  const id = await transfers.openWrite(dir, 'not.txt')
  await transfers.write(id, Buffer.from('ye'))
  await transfers.write(id, Buffer.from('ni'))
  const saved = await transfers.finish(id, true)
  assert.equal(readFileSync(join(dir, 'not.txt'), 'utf8'), 'eski')
  assert.equal(saved, join(dir, 'not (2).txt'))
  assert.equal(readFileSync(saved!, 'utf8'), 'yeni')
})

test('an interrupted upload leaves nothing behind', async () => {
  const dir = scratch()
  const transfers = new Transfers()
  const id = await transfers.openWrite(dir, 'yarim.bin')
  await transfers.write(id, new Uint8Array(10))
  await transfers.finish(id, false)
  assert.deepEqual(readdirSync(dir), [])
})

test('a download returns the file in order and then an empty chunk', async () => {
  const dir = scratch()
  const data = Buffer.alloc(150_000, 0).map((_, i) => i % 251)
  writeFileSync(join(dir, 'veri.bin'), data)
  const transfers = new Transfers()
  const { id, size } = await transfers.openRead(join(dir, 'veri.bin'))
  const parts: Uint8Array[] = []
  for (;;) {
    const chunk = await transfers.read(id)
    if (chunk.length === 0) break
    parts.push(chunk)
  }
  await transfers.finish(id, false)
  assert.equal(size, data.length)
  assert.ok(Buffer.concat(parts).equals(data))
})

test('file names cannot escape the chosen folder', () => {
  for (const name of ['../a', 'a\\b', 'C:x', '..', ' ', 'a\u0000']) assert.throws(() => safeName(name), name)
  assert.equal(safeName(' Şema 1.pdf '), 'Şema 1.pdf')
})

test('folders are listed before files', async () => {
  const dir = scratch()
  writeFileSync(join(dir, 'a.txt'), '')
  await makeFolder(dir, 'z')
  const listing = await listFiles(dir)
  assert.deepEqual(listing.entries.map((e) => e.name), ['z', 'a.txt'])
})
