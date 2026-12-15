import { api } from '../api.ts'
import { KEPT_IMAGE } from '../../shared/preview.ts'

const TYPES = /^image\/(png|jpeg|gif|webp)$/
const MAX = 25 * 2 ** 20
/** The biggest a new picture starts on the board; it can be resized after. */
const FIT = { w: 440, h: 330 }

export const isPicture = (f: File) => TYPES.test(f.type)

const asData = (f: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader()
  r.onload = () => done(r.result as string)
  r.onerror = () => fail(new Error("Couldn't read that file"))
  r.readAsDataURL(f)
})

/** Keeps a picture from the computer, and gives its address. */
export async function upload(f: File): Promise<string> {
  if (!isPicture(f)) throw new Error('Only PNG, JPEG, GIF and WebP pictures work')
  if (f.size > MAX) throw new Error('That picture is bigger than 25 MB')
  const data = await asData(f)
  return (await api<{ src: string }>('POST', 'images', { data: data.slice(data.indexOf(',') + 1) })).src
}

/** Fetches a picture from the web through Heapstr, so the board doesn't depend on that site. */
export const fetchPicture = async (url: string): Promise<string> => (await api<{ src: string }>('POST', 'images', { url })).src

/** An address that is most likely a picture: it ends like one, or comes from a GIF site. */
export const pictureAddress = (text: string): string | null => {
  const t = text.trim()
  if (!/^https?:\/\/\S+$/.test(t)) return null
  return /\.(png|jpe?g|gif|webp)([?#]|$)/i.test(t) || /^https?:\/\/(media\d*\.giphy\.com|media\.tenor\.com|i\.imgur\.com|i\.redd\.it)\//i.test(t) ? t : null
}

/** What was dragged in from another page: the picture itself rather than the page it links to. */
export function droppedAddress(d: DataTransfer): string | null {
  const html = d.getData('text/html')
  const img = html && /<img[^>]+src="(https?:\/\/[^"]+)"/i.exec(html)?.[1]
  if (img) return img.replace(/&amp;/g, '&')
  const uri = d.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#'))?.trim()
  return uri && /^https?:\/\//.test(uri) ? uri : null
}

/** Its size on the board: as it is, unless that is too big. */
export function startSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((done, fail) => {
    const i = new Image()
    i.onload = () => {
      const s = Math.min(1, FIT.w / i.naturalWidth, FIT.h / i.naturalHeight)
      done({ w: Math.max(32, Math.round(i.naturalWidth * s)), h: Math.max(8, Math.round(i.naturalHeight * s)) })
    }
    i.onerror = () => fail(new Error("That picture doesn't open"))
    i.src = src
  })
}

/** For a lesson file: pictures go inside it, so it opens the same on another computer. */
export async function carryPictures<T>(board: T): Promise<T> {
  const objs = (board as { objs?: unknown } | null)?.objs
  if (!Array.isArray(objs)) return board
  return { ...board, objs: await Promise.all(objs.map(async o => {
    const src = (o as { type?: string; src?: string }).type === 'image' ? (o as { src: string }).src : ''
    if (!KEPT_IMAGE.test(src)) return o
    try { return { ...o, src: await asData(await (await fetch(src)).blob()) } } catch { return o }
  })) }
}
