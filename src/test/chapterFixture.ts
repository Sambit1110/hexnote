import type { Line } from '@/domain/extract'

const L = (text: string, size = 10, gap = 1): Line => ({ page: 1, text, size, gapBefore: gap, spans: [{ text, bold: false, italic: false }] })

/** A tiny chapter with a title and three definitions, as a reader would return it. */
export const CHAPTER_LINES: Line[] = [
  L('Cell Structure', 18),
  L('Osmosis is the movement of water molecules through a selectively permeable membrane from a dilute solution.'),
  L('Diffusion refers to the spreading out of particles from a region of high concentration to one of low concentration.'),
  L('Mitochondria are known as the powerhouses of the cell because they release energy.'),
]
