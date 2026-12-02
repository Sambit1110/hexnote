import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { sourceFileFor, type SourceLink } from '@/domain/chapterNote'
import { loadPdfjs, pdfDocParams } from '@/chapter/readPdf'

const tokens = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** The page line that shares the most words with the start of `wanted`; -1 if none shares enough. */
export function bestMatch(pageLines: { text: string }[], wanted: string): number {
  const want = new Set(tokens(wanted).slice(0, 12))
  if (!want.size) return -1
  const need = Math.min(3, want.size)
  let best = -1
  let bestScore = 0
  pageLines.forEach((l, i) => {
    const score = new Set(tokens(l.text).filter((t) => want.has(t))).size
    if (score > bestScore) { bestScore = score; best = i }
  })
  return bestScore >= need ? best : -1
}

/** The bullet text in front of a page link, without the Markdown Hexnote added. */
export function quoteBefore(body: string, link: SourceLink): string {
  const start = body.lastIndexOf('\n', link.from - 1) + 1
  return body.slice(start, link.from)
    .replace(/^\s*[-*]\s+/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^Formula:\s*/, '')
    .trim()
}

interface Box { left: number; top: number; width: number; height: number }
type View =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; src: string; box: Box | null; pages: number | null }

const pct = (n: number, of: number) => (n / of) * 100

async function showPdf(bytes: Uint8Array, page: number, quote: string, width: number): Promise<View> {
  const lib = await loadPdfjs()
  const task = lib.getDocument({ data: bytes.slice(), ...pdfDocParams() })
  try {
    const doc = await task.promise
    const n = Math.min(Math.max(1, page), doc.numPages)
    const p = await doc.getPage(n)
    const scale = (width * Math.min(2, window.devicePixelRatio || 1)) / p.getViewport({ scale: 1 }).width
    const vp = p.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(vp.width)
    canvas.height = Math.floor(vp.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await p.render({ canvasContext: ctx, viewport: vp, canvas }).promise

    // the page's text in rows, each with its box in PDF units
    const rows: { text: string; x0: number; x1: number; y: number; size: number }[] = []
    for (const it of (await p.getTextContent()).items) {
      if (!('str' in it) || !it.str.trim()) continue
      const t = it.transform as number[]
      const size = Math.hypot(t[2], t[3]) || 10
      const row = rows.find((r) => Math.abs(r.y - t[5]) <= size * 0.5 && t[4] < r.x1 + size * 3 && t[4] + it.width > r.x0 - size * 3)
      if (row) { row.text += ` ${it.str}`; row.x0 = Math.min(row.x0, t[4]); row.x1 = Math.max(row.x1, t[4] + it.width) }
      else rows.push({ text: it.str, x0: t[4], x1: t[4] + it.width, y: t[5], size })
    }
    const i = bestMatch(rows, quote)
    let box: Box | null = null
    if (i >= 0) {
      const r = rows[i]
      const [ax, ay] = vp.convertToViewportPoint(r.x0, r.y - r.size * 0.3) as number[]
      const [bx, by] = vp.convertToViewportPoint(r.x1, r.y + r.size) as number[]
      box = { left: pct(Math.min(ax, bx), vp.width), top: pct(Math.min(ay, by), vp.height), width: pct(Math.abs(bx - ax), vp.width), height: pct(Math.abs(by - ay), vp.height) }
    }
    return { status: 'ready', src: canvas.toDataURL('image/png'), box, pages: doc.numPages }
  } finally {
    void task.destroy()
  }
}

/** The book page behind a line in a chapter note, with that line highlighted. */
export function SourcePanel({ target, name, page, quote, load, onPage, onClose }: {
  target: string
  /** The original file name, from the note's front matter. */
  name?: string
  page: number
  quote: string
  load(name: string): Promise<Uint8Array | null>
  onPage(page: number): void
  onClose(): void
}) {
  const [view, setView] = useState<View>({ status: 'loading' })
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    let url: string | null = null
    setView({ status: 'loading' })
    void (async () => {
      try {
        const bytes = await load(sourceFileFor(target, page))
        if (!alive) return
        if (!bytes) { setView({ status: 'missing' }); return }
        if (target.endsWith('.pdf')) {
          const v = await showPdf(bytes, page, quote, Math.max(280, (body.current?.clientWidth ?? 360) - 24))
          if (alive) setView(v)
          return
        }
        // a photo: show it straight away, then find the line with the text reader
        url = URL.createObjectURL(new Blob([bytes as BlobPart]))
        setView({ status: 'ready', src: url, box: null, pages: null })
        const { imageToCanvas, recogniseLines } = await import('@/chapter/ocr')
        const canvas = await imageToCanvas(bytes, 2000)
        const lines = await recogniseLines(canvas)
        const i = bestMatch(lines, quote)
        if (!alive || i < 0) return
        const b = lines[i].bbox
        const box = { left: pct(b.x0, canvas.width), top: pct(b.y0, canvas.height), width: pct(b.x1 - b.x0, canvas.width), height: pct(b.y1 - b.y0, canvas.height) }
        setView((v) => (v.status === 'ready' ? { ...v, box } : v))
      } catch (e) {
        if (alive) setView({ status: 'error', message: String((e as Error)?.message ?? e) })
      }
    })()
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [target, page, quote, load])

  const pages = view.status === 'ready' ? view.pages : null
  const btn = 'grid size-8 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-30 disabled:hover:bg-transparent'
  return (
    <aside aria-label="Original page" className="flex w-[360px] shrink-0 flex-col border-l border-[var(--rule)] xl:w-[440px]">
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] pl-4 pr-2">
        <h2 className="ui min-w-0 truncate text-[var(--muted)]">{name ?? 'Original'} · page {page}</h2>
        <div className="flex shrink-0 items-center">
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className={btn}><ChevronLeft className="size-4" aria-hidden /></button>
          <button type="button" aria-label="Next page" disabled={pages !== null && page >= pages} onClick={() => onPage(page + 1)} className={btn}><ChevronRight className="size-4" aria-hidden /></button>
          <button type="button" aria-label="Close" onClick={onClose} className={btn}><X className="size-4" aria-hidden /></button>
        </div>
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto p-3">
        {view.status === 'loading' && <p className="p-4 text-sm text-[var(--muted)]">Opening the page…</p>}
        {view.status === 'missing' && <p className="p-4 text-sm text-[var(--muted)]">The original file isn’t in .sources any more.</p>}
        {view.status === 'error' && <p role="alert" className="p-4 text-sm">This page couldn’t be shown ({view.message}).</p>}
        {view.status === 'ready' && (
          <div className="relative overflow-hidden rounded-lg border border-[var(--rule)] bg-white">
            <img src={view.src} alt={`Page ${page} of ${name ?? 'the original'}`} className="block w-full" />
            {view.box && (
              <div aria-hidden className="pointer-events-none absolute rounded-sm bg-[color-mix(in_srgb,var(--color-amber)_38%,transparent)] mix-blend-multiply ring-2 ring-[var(--color-amber)]"
                style={{ left: `${view.box.left - 0.6}%`, top: `${view.box.top - 0.4}%`, width: `${view.box.width + 1.2}%`, height: `${view.box.height + 0.8}%` }} />
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
