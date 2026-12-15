import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanObjs, imageKind, okImage, sketch } from '../shared/preview.ts'

const root = mkdtempSync(join(tmpdir(), 'heapstr-images-'))
process.env.HEAPSTR_WORKSPACE = root
const s = await import('../server/store.ts')
after(() => rmSync(root, { recursive: true, force: true }))

// The smallest real files of each kind are enough: only the first bytes are read.
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const GIF = new TextEncoder().encode('GIF89a and the rest')
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')

test('pictures are known by their first bytes, not their names', () => {
  assert.equal(imageKind(PNG), 'png')
  assert.equal(imageKind(GIF), 'gif')
  assert.equal(imageKind(WEBP), 'webp')
  assert.equal(imageKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg')
  assert.equal(imageKind(new TextEncoder().encode('<svg onload="alert(1)">')), null)
  assert.equal(imageKind(new TextEncoder().encode('<html>')), null)
})

test('boards only show pictures Heapstr keeps, or ones carried in the file', () => {
  const pic = (src: string) => ({ objs: [{ id: 'p', type: 'image', x: 0, y: 0, w: 100, h: 80, src }] })
  assert.equal(cleanObjs(pic('/api/images/0123456789abcdef01234567.gif')).length, 1)
  assert.equal(cleanObjs(pic('data:image/png;base64,iVBORw0KGgo=')).length, 1)
  // An address elsewhere would tell that site who opened the lesson.
  assert.equal(cleanObjs(pic('https://example.com/tracker.gif')).length, 0)
  assert.equal(cleanObjs(pic('data:image/svg+xml;base64,PHN2Zz4=')).length, 0)
  assert.equal(cleanObjs(pic('/api/images/../../problem.json')).length, 0)
  assert.equal(okImage('javascript:alert(1)'), false)
  // Thumbnails leave out pictures carried in the file, which can be large.
  assert.equal(sketch(cleanObjs(pic('data:image/png;base64,iVBORw0KGgo=')))[0]!.src, '')
})

test('a picture is kept once, under a name from what is in it', () => {
  const a = s.saveImage(GIF), b = s.saveImage(GIF)
  assert.match(a, /^\/api\/images\/[a-f0-9]{24}\.gif$/)
  assert.equal(a, b)
  const f = s.imageFile(a.split('/').pop()!)!
  assert.equal(f.type, 'image/gif')
  assert.deepEqual(new Uint8Array(readFileSync(f.file)), GIF)
  assert.throws(() => s.saveImage(new TextEncoder().encode('not a picture')), /PNG, JPEG, GIF and WebP/)
  assert.equal(s.imageFile('../problem.json'), null)
  assert.equal(s.imageFile('0123456789abcdef01234567.svg'), null)
})

test('pictures inside a lesson file are kept like the rest', () => {
  const data = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
  const m = s.create({ kind: 'lesson', name: 'Memes', lesson: { pages: [{ id: 'a', type: 'board', title: 'One', board: { objs: [{ id: 'p', type: 'image', x: 0, y: 0, w: 10, h: 10, src: data }], view: { x: 0, y: 0, z: 1 } } }] } })
  const saved = JSON.parse(readFileSync(join(root, 'lessons', m.id, 'lesson.json'), 'utf8'))
  assert.match(saved.pages[0].board.objs[0].src, /^\/api\/images\/[a-f0-9]{24}\.png$/)
})
