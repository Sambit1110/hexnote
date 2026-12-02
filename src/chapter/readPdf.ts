/**
 * Turns a chapter file into lines of text that still know their size and boldness, all on this computer.
 * PDFs are read with pdf.js; pages without text (scans) and photos go through the bundled text reader.
 */
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Line, Span } from '@/domain/extract'

export const MAX_PAGES = 120

export interface TextRun { str: string; x: number; y: number; size: number; width: number; bold: boolean; italic: boolean }
export interface OcrLine { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

export interface ReadOptions {
  progress?(done: number, total: number): void
  signal?: AbortSignal
  ocr?(canvas: HTMLCanvasElement): Promise<OcrLine[]>
  /** For tests: how pdf.js is loaded, how a page is drawn, how a photo becomes a canvas. */
  pdfjs?(): Promise<Pdfjs>
  drawPage?(page: PDFPageProxy, scale: number): Promise<HTMLCanvasElement>
  toCanvas?(bytes: Uint8Array): Promise<HTMLCanvasElement>
}

export interface ReadResult { lines: Line[]; pages: number }

// ---------- pure helpers

const r1 = (n: number) => Math.round(n * 10) / 10

function addSpan(spans: Span[], text: string, bold: boolean, italic: boolean) {
  const last = spans[spans.length - 1]
  if (last && last.bold === bold && last.italic === italic) last.text += text
  else spans.push({ text, bold, italic })
}

interface Segment { x: number; y: number; size: number; runs: TextRun[] }

/** Groups pdf.js text runs into lines, keeping a two-column page's columns apart. */
export function linesFromRuns(runs: TextRun[], page: number): Line[] {
  const sorted = runs.filter((r) => r.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: { y: number; size: number; runs: TextRun[] }[] = []
  for (const r of sorted) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(row.y - r.y) <= Math.max(row.size, r.size) * 0.5) {
      row.runs.push(r)
      row.size = Math.max(row.size, r.size)
    } else {
      rows.push({ y: r.y, size: r.size, runs: [r] })
    }
  }

  const segs: Segment[] = []
  const rightStarts: number[] = []
  for (const row of rows) {
    const rs = [...row.runs].sort((a, b) => a.x - b.x)
    let seg: Segment | null = null
    for (const r of rs) {
      const prev: TextRun | undefined = seg?.runs[seg.runs.length - 1]
      if (seg && prev && r.x - (prev.x + prev.width) > 3 * Math.max(row.size, 1)) {
        segs.push(seg)
        rightStarts.push(r.x)
        seg = null
      }
      if (!seg) seg = { x: r.x, y: row.y, size: r.size, runs: [] }
      seg.runs.push(r)
      seg.size = Math.max(seg.size, r.size)
    }
    if (seg) segs.push(seg)
  }

  // two columns: read the whole left column, then the right one
  let columns: Segment[][] = [segs]
  if (rightStarts.length >= 3) {
    const xs = [...rightStarts].sort((a, b) => a - b)
    const boundary = xs[Math.floor(xs.length / 2)] - 1
    columns = [segs.filter((s) => s.x < boundary), segs.filter((s) => s.x >= boundary)]
  }

  const out: Line[] = []
  for (const col of columns) {
    let prev: Segment | null = null
    for (const seg of col) {
      const spans: Span[] = []
      let end = -Infinity
      for (const r of seg.runs) {
        const needSpace = spans.length > 0 && r.x - end > 0.15 * r.size && !/\s$/.test(spans[spans.length - 1].text) && !/^\s/.test(r.str)
        addSpan(spans, (needSpace ? ' ' : '') + r.str, r.bold, r.italic)
        end = r.x + r.width
      }
      if (spans.length) spans[0].text = spans[0].text.trimStart()
      const text = spans.map((s) => s.text).join('').replace(/\s+/g, ' ').trim()
      if (!text) continue
      const gapBefore = prev ? Math.max(0, r1((prev.y - seg.y - 1.25 * prev.size) / prev.size)) : 2
      out.push({ page, text, size: r1(seg.size), spans, gapBefore })
      prev = seg
    }
  }
  return out
}

/** Lines from the text reader: no bold or italic, the line height stands in for the font size. */
export function linesFromOcr(lines: OcrLine[], page: number): Line[] {
  const sorted = [...lines].filter((l) => l.text.trim()).sort((a, b) => a.bbox.y0 - b.bbox.y0)
  return sorted.map((l, i) => {
    const size = Math.max(1, l.bbox.y1 - l.bbox.y0)
    const prev = sorted[i - 1]
    const prevSize = prev ? Math.max(1, prev.bbox.y1 - prev.bbox.y0) : size
    const gapBefore = prev ? Math.max(0, r1((l.bbox.y0 - prev.bbox.y1) / prevSize - 0.5)) : 2
    const text = l.text.replace(/\s+/g, ' ').trim()
    return { page, text, size, spans: [{ text, bold: false, italic: false }], gapBefore }
  })
}

// ---------- reading files

let lib: Promise<Pdfjs> | null = null
/** pdf.js with its worker, loaded the first time it's needed. */
export function loadPdfjs(): Promise<Pdfjs> {
  lib ??= (async () => {
    const [mod, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ])
    mod.GlobalWorkerOptions.workerSrc = worker.default
    return mod
  })()
  return lib
}

const vendor = () => `${import.meta.env?.BASE_URL ?? '/'}vendor/pdfjs/`
/** Where pdf.js finds its bundled fonts, character maps and decoders. */
export const pdfDocParams = () => ({
  cMapUrl: `${vendor()}cmaps/`, cMapPacked: true,
  standardFontDataUrl: `${vendor()}standard_fonts/`, wasmUrl: `${vendor()}wasm/`, iccUrl: `${vendor()}iccs/`,
})

async function drawDefault(page: PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const v = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(v.width))
  canvas.height = Math.max(1, Math.floor(v.height))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport: v, canvas }).promise
  return canvas
}

async function defaultOcr(canvas: HTMLCanvasElement): Promise<OcrLine[]> {
  const { recogniseLines } = await import('./ocr')
  return recogniseLines(canvas)
}

function checkCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error('Cancelled')
}

const BOLD = /bold|black|heavy|semibold|demi/i
const ITALIC = /italic|oblique/i

export async function readPdf(bytes: Uint8Array, opts: ReadOptions = {}): Promise<ReadResult> {
  checkCancelled(opts.signal)
  const { getDocument } = await (opts.pdfjs ?? loadPdfjs)()
  const task = getDocument({ data: bytes.slice(), ...pdfDocParams() })
  try {
    let doc
    try {
      doc = await task.promise
    } catch (e) {
      const msg = String((e as Error)?.message ?? e)
      if (/password/i.test(msg)) throw new Error('This PDF is password-protected. Remove the password first (open it and save or print it as a new PDF).')
      throw new Error('This PDF couldn’t be opened. It may be damaged.')
    }
    if (doc.numPages > MAX_PAGES) throw new Error('TOO_LONG')
    const lines: Line[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      checkCancelled(opts.signal)
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const items = content.items.filter((it): it is Extract<typeof it, { str: string }> => 'str' in it)
      const chars = items.reduce((n, it) => n + it.str.trim().length, 0)
      if (chars < 20) {
        const canvas = await (opts.drawPage ?? drawDefault)(page, 2)
        lines.push(...linesFromOcr(await (opts.ocr ?? defaultOcr)(canvas), i))
      } else {
        await page.getOperatorList() // loads the fonts, so we can ask which are bold
        const style = new Map<string, { bold: boolean; italic: boolean }>()
        const styleOf = (name: string) => {
          let s = style.get(name)
          if (!s) {
            let f: { name?: string; fallbackName?: string; bold?: boolean; black?: boolean; italic?: boolean } | null = null
            try { f = page.commonObjs.has(name) ? page.commonObjs.get(name) : null } catch { f = null }
            const n = `${f?.name ?? ''} ${f?.fallbackName ?? ''}`
            s = { bold: !!(f?.bold || f?.black) || BOLD.test(n), italic: !!f?.italic || ITALIC.test(n) }
            style.set(name, s)
          }
          return s
        }
        const runs: TextRun[] = items.map((it) => {
          const t = it.transform as number[]
          const s = styleOf(it.fontName)
          return { str: it.str, x: t[4], y: t[5], size: Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 10, width: it.width, bold: s.bold, italic: s.italic }
        })
        lines.push(...linesFromRuns(runs, i))
      }
      page.cleanup()
      opts.progress?.(i, doc.numPages)
    }
    return { lines, pages: doc.numPages }
  } finally {
    void task.destroy()
  }
}

export async function readImages(images: Uint8Array[], opts: ReadOptions = {}): Promise<ReadResult> {
  if (images.length > MAX_PAGES) throw new Error('TOO_LONG')
  const toCanvas = opts.toCanvas ?? (async (b: Uint8Array) => (await import('./ocr')).imageToCanvas(b))
  const lines: Line[] = []
  for (let i = 0; i < images.length; i++) {
    checkCancelled(opts.signal)
    const canvas = await toCanvas(images[i])
    lines.push(...linesFromOcr(await (opts.ocr ?? defaultOcr)(canvas), i + 1))
    opts.progress?.(i + 1, images.length)
  }
  return { lines, pages: images.length }
}
