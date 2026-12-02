/** Reading printed pages from pictures with tesseract.js, using the engine and English data bundled in the app. */
import type { Worker } from 'tesseract.js'
import type { OcrLine } from './readPdf'

let worker: Promise<Worker> | null = null

const base = () => `${import.meta.env.BASE_URL ?? '/'}vendor/tesseract/`

function getWorker(): Promise<Worker> {
  worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${base()}worker.min.js`,
      corePath: `${base()}core`,
      langPath: `${base()}lang`,
      workerBlobURL: false,
      gzip: true,
      cacheMethod: 'none',
    }),
  ).catch((e) => {
    worker = null
    throw new Error(`The text reader couldn’t start (${String((e as Error)?.message ?? e)}).`)
  })
  return worker
}

/** Every line of text in the picture, with its box in pixels. */
export async function recogniseLines(image: HTMLCanvasElement): Promise<OcrLine[]> {
  const w = await getWorker()
  const { data } = await w.recognize(image, {}, { blocks: true })
  const out: OcrLine[] = []
  for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) {
    const text = line.text.replace(/\s+/g, ' ').trim()
    if (text) out.push({ text, bbox: { ...line.bbox } })
  }
  return out
}

/** Draws image bytes (any format the browser shows) onto a white canvas, scaled to fit `maxSide`. */
export async function imageToCanvas(bytes: Uint8Array, maxSide = 3000): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
  const s = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * s)
  canvas.height = Math.round(bitmap.height * s)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}
