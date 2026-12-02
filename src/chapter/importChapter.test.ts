import { describe, expect, it, vi } from 'vitest'
import { importChapter, sourceId, type ImportDeps } from './importChapter'
import { memoryAdapter } from '@/storage/adapter'
import type { Line } from '@/domain/extract'
import { CHAPTER_LINES } from '@/test/chapterFixture'

const L = (text: string): Line => ({ page: 1, text, size: 10, gapBefore: 1, spans: [{ text, bold: false, italic: false }] })

function deps(over: Partial<ImportDeps> = {}) {
  const adapter = memoryAdapter()
  const d: ImportDeps = {
    adapter,
    readPdf: vi.fn(async () => ({ lines: CHAPTER_LINES, pages: 3 })),
    readImages: vi.fn(async (imgs: Uint8Array[]) => ({ lines: CHAPTER_LINES, pages: imgs.length })),
    today: new Date(2026, 11, 2),
    ...over,
  }
  return { d, adapter }
}
const pdf = { name: 'Chapter 5.pdf', bytes: new Uint8Array([37, 80, 68, 70, 1]) }

describe('importChapter', () => {
  it('makes a note from a PDF and keeps a copy of it', async () => {
    const { d, adapter } = deps()
    const id = await sourceId(pdf.bytes)
    expect(id).toMatch(/^[0-9a-f]{16}$/)
    const out = await importChapter([pdf], d)
    expect(out.title).toBe('Cell Structure')
    expect(out.text.startsWith(`---\nsource: ${id}.pdf\nsource-name: Chapter 5.pdf\n---\n# Cell Structure`)).toBe(true)
    expect(out.text).toContain('## Flashcards')
    expect([...adapter.sources.keys()]).toEqual([`${id}.pdf`])
  })

  it('reads photos as pages and keeps each one', async () => {
    const { d, adapter } = deps()
    const photos = [{ name: 'p1.JPG', bytes: new Uint8Array([1]) }, { name: 'p2.png', bytes: new Uint8Array([2]) }]
    const id = await sourceId(photos[0].bytes)
    const out = await importChapter(photos, d)
    expect([...adapter.sources.keys()].sort()).toEqual([`${id}-1.jpg`, `${id}-2.jpg`])
    expect(out.text).toContain(`source: ${id}.jpg`)
    expect(out.text).toContain('source-name: p1.JPG and 1 more')
  })

  it('gives the same id to the same file', async () => {
    expect(await sourceId(new Uint8Array([9, 9]))).toBe(await sourceId(new Uint8Array([9, 9])))
    expect(await sourceId(new Uint8Array([9, 9]))).not.toBe(await sourceId(new Uint8Array([9, 8])))
  })

  it('asks for one chapter instead of a whole book', async () => {
    const { d, adapter } = deps({ readPdf: vi.fn(async () => { throw new Error('TOO_LONG') }) })
    await expect(importChapter([pdf], d)).rejects.toThrow('Pick one chapter rather than the whole book (120 pages at most).')
    expect(adapter.sources.size).toBe(0)
  })

  it('says when no text could be read, and keeps nothing', async () => {
    const { d, adapter } = deps({ readPdf: vi.fn(async () => ({ lines: [L('Figure 1')], pages: 1 })) })
    await expect(importChapter([pdf], d)).rejects.toThrow('Hexnote couldn’t read any text in this file.')
    expect(adapter.sources.size).toBe(0)
  })

  it('only takes PDFs or photos', async () => {
    const { d } = deps()
    await expect(importChapter([{ name: 'notes.docx', bytes: new Uint8Array([1]) }], d)).rejects.toThrow('Choose a PDF, or photos of pages (JPG, PNG or WebP).')
    await expect(importChapter([pdf, { name: 'a.jpg', bytes: new Uint8Array([1]) }], d)).rejects.toThrow('Choose a PDF, or photos of pages')
    await expect(importChapter([], d)).rejects.toThrow('Choose a PDF, or photos of pages')
  })
})
