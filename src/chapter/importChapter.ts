/** From a picked or dropped file to the text of a new note, keeping a copy of the file for page links. */
import { buildChapter } from '@/domain/extract'
import { chapterMarkdown } from '@/domain/chapterNote'
import type { NotesAdapter } from '@/storage/adapter'
import type { ReadOptions, ReadResult } from './readPdf'

export interface PickedFile { name: string; bytes: Uint8Array }

export interface ImportDeps {
  adapter: Pick<NotesAdapter, 'saveSource'>
  readPdf(bytes: Uint8Array, opts?: ReadOptions): Promise<ReadResult>
  readImages(images: Uint8Array[], opts?: ReadOptions): Promise<ReadResult>
  today?: Date
}

export const WRONG_TYPE = 'Choose a PDF, or photos of pages (JPG, PNG or WebP).'
export const TOO_LONG = 'Pick one chapter rather than the whole book (120 pages at most).'
export const NO_TEXT = 'Hexnote couldn’t read any text in this file.'
const MIN_CHARS = 200

const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? ''
const PHOTO = new Set(['jpg', 'jpeg', 'png', 'webp'])

/** The first 16 hex characters of the file's SHA-256: the same file always gets the same name. */
export async function sourceId(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function importChapter(files: PickedFile[], deps: ImportDeps, opts: ReadOptions = {}): Promise<{ text: string; title: string }> {
  const exts = files.map((f) => extOf(f.name))
  const isPdf = files.length === 1 && exts[0] === 'pdf'
  const isPhotos = files.length > 0 && exts.every((e) => PHOTO.has(e))
  if (!isPdf && !isPhotos) throw new Error(WRONG_TYPE)

  let read: ReadResult
  try {
    read = isPdf ? await deps.readPdf(files[0].bytes, opts) : await deps.readImages(files.map((f) => f.bytes), opts)
  } catch (e) {
    if ((e as Error)?.message === 'TOO_LONG') throw new Error(TOO_LONG)
    throw e
  }

  const chapter = buildChapter(read.lines, read.pages, files[0].name)
  if (chapter.chars < MIN_CHARS) throw new Error(NO_TEXT)

  const id = await sourceId(files[0].bytes)
  // every photo is kept under the first one's type, so page N is always `<id>-N.<ext>`
  const ext = isPdf ? 'pdf' : exts[0] === 'jpeg' ? 'jpg' : exts[0]
  if (isPdf) await deps.adapter.saveSource(`${id}.pdf`, files[0].bytes)
  else for (let i = 0; i < files.length; i++) await deps.adapter.saveSource(`${id}-${i + 1}.${ext}`, files[i].bytes)

  const name = files.length > 1 ? `${files[0].name} and ${files.length - 1} more` : files[0].name
  const text = chapterMarkdown(chapter, { target: `${id}.${ext}`, name }, deps.today ?? new Date())
  return { text, title: chapter.title }
}
