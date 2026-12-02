// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { linesFromOcr, linesFromRuns, readImages, readPdf, type TextRun } from './readPdf'

async function nodePdfjs() {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  lib.GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).href
  return lib
}
const run = (str: string, x: number, y: number, o: Partial<TextRun> = {}): TextRun => ({ str, x, y, size: 10, width: str.length * 5, bold: false, italic: false, ...o })

describe('linesFromRuns', () => {
  it('joins runs at the same height into one line, left to right', () => {
    const lines = linesFromRuns([run('world.', 60, 699), run('Hello', 20, 700, { bold: true })], 1)
    expect(lines).toHaveLength(1)
    expect(lines[0].text).toBe('Hello world.')
    expect(lines[0].spans[0]).toEqual({ text: 'Hello', bold: true, italic: false })
    expect(lines[0].gapBefore).toBe(2)
  })

  it('keeps the two columns of a page apart', () => {
    const runs = [0, 1, 2, 3].flatMap((i) => [run(`left ${i}`, 50, 700 - i * 12), run(`right ${i}`, 320, 700 - i * 12)])
    const lines = linesFromRuns(runs, 1)
    expect(lines.map((l) => l.text)).toEqual(['left 0', 'left 1', 'left 2', 'left 3', 'right 0', 'right 1', 'right 2', 'right 3'])
    expect(lines[4].gapBefore).toBe(2)
  })

  it('measures the space above a line in line heights', () => {
    const lines = linesFromRuns([run('one', 20, 700), run('two', 20, 688), run('three', 20, 660)], 1)
    expect(lines[1].gapBefore).toBe(0)
    expect(lines[2].gapBefore).toBeGreaterThanOrEqual(1)
    expect(lines[2].gapBefore).toBeLessThanOrEqual(2)
  })
})

describe('linesFromOcr', () => {
  it('uses the line height as the size and the gap above as spacing', () => {
    const lines = linesFromOcr([
      { text: 'Cell Wall', bbox: { x0: 10, y0: 10, x1: 200, y1: 40 } },
      { text: 'Plants have one.', bbox: { x0: 10, y0: 50, x1: 200, y1: 70 } },
      { text: 'New paragraph.', bbox: { x0: 10, y0: 75, x1: 200, y1: 95 } },
      { text: 'Far below.', bbox: { x0: 10, y0: 140, x1: 200, y1: 160 } },
    ], 3)
    expect(lines.map((l) => [l.text, l.size, l.page])).toEqual([['Cell Wall', 30, 3], ['Plants have one.', 20, 3], ['New paragraph.', 20, 3], ['Far below.', 20, 3]])
    expect(lines[2].gapBefore).toBe(0)
    expect(lines[3].gapBefore).toBeGreaterThanOrEqual(1)
  })
})

async function samplePdf(pages: number, write: (p: import('pdf-lib').PDFPage, i: number, f: { reg: import('pdf-lib').PDFFont; bold: import('pdf-lib').PDFFont }) => void) {
  const doc = await PDFDocument.create()
  const reg = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  for (let i = 0; i < pages; i++) write(doc.addPage([595, 842]), i, { reg, bold })
  return doc.save()
}

describe('readPdf', () => {
  it('reads text with its size and boldness', async () => {
    const bytes = await samplePdf(1, (p, _i, f) => {
      p.drawText('Cell Structure', { x: 50, y: 780, size: 18, font: f.bold })
      p.drawText('The cell is the basic unit of life.', { x: 50, y: 740, size: 10, font: f.reg })
    })
    const progress = vi.fn()
    const out = await readPdf(bytes, { pdfjs: nodePdfjs, progress })
    expect(out.pages).toBe(1)
    const [head, body] = out.lines
    expect(head.text).toBe('Cell Structure')
    expect(head.size).toBeCloseTo(18, 0)
    expect(head.spans.every((s) => s.bold)).toBe(true)
    expect(body.text).toBe('The cell is the basic unit of life.')
    expect(body.spans.some((s) => s.bold)).toBe(false)
    expect(progress).toHaveBeenLastCalledWith(1, 1)
  })

  it('reads scanned pages (no text) with the text reader', async () => {
    const bytes = await samplePdf(2, (p, i, f) => { if (i === 0) p.drawText('Printed words on the first page.', { x: 50, y: 780, size: 10, font: f.reg }) })
    const ocr = vi.fn(async () => [{ text: 'Scanned words here.', bbox: { x0: 0, y0: 0, x1: 300, y1: 20 } }])
    const out = await readPdf(bytes, { pdfjs: nodePdfjs, ocr, drawPage: async () => ({}) as HTMLCanvasElement })
    expect(ocr).toHaveBeenCalledTimes(1)
    expect(out.lines.map((l) => [l.page, l.text])).toEqual([[1, 'Printed words on the first page.'], [2, 'Scanned words here.']])
  })

  it('refuses a whole book', async () => {
    const bytes = await samplePdf(121, () => {})
    await expect(readPdf(bytes, { pdfjs: nodePdfjs })).rejects.toThrow('TOO_LONG')
  })

  it('stops when cancelled', async () => {
    const bytes = await samplePdf(2, (p, _i, f) => p.drawText('Some text that is long enough.', { x: 50, y: 780, size: 10, font: f.reg }))
    const ctl = new AbortController()
    ctl.abort()
    await expect(readPdf(bytes, { pdfjs: nodePdfjs, signal: ctl.signal })).rejects.toThrow('Cancelled')
  })

  it('explains a damaged file', async () => {
    await expect(readPdf(new TextEncoder().encode('not a pdf at all'), { pdfjs: nodePdfjs })).rejects.toThrow('couldn’t be opened')
  })
})

describe('readImages', () => {
  it('reads each photo as a page', async () => {
    const ocr = vi.fn(async () => [{ text: 'A printed page.', bbox: { x0: 0, y0: 0, x1: 300, y1: 20 } }])
    const out = await readImages([new Uint8Array([1]), new Uint8Array([2])], { ocr, toCanvas: async () => ({}) as HTMLCanvasElement })
    expect(out.pages).toBe(2)
    expect(out.lines.map((l) => l.page)).toEqual([1, 2])
  })
})
