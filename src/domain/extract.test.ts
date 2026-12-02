import { describe, expect, it } from 'vitest'
import { bodySize, buildChapter, classify, cleanLines, isHeading, splitSentences, type Line, type Span } from './extract'

interface Opt { page?: number; size?: number; bold?: boolean; gap?: number; spans?: Span[] }
const L = (text: string, o: Opt = {}): Line => ({
  page: o.page ?? 1,
  text,
  size: o.size ?? 10,
  gapBefore: o.gap ?? 0,
  spans: o.spans ?? [{ text, bold: o.bold ?? false, italic: false }],
})
/** A body line with one bold word inside it. */
const withBold = (before: string, word: string, after: string, o: Opt = {}): Line =>
  L(before + word + after, { ...o, spans: [{ text: before, bold: false, italic: false }, { text: word, bold: true, italic: false }, { text: after, bold: false, italic: false }].filter((s) => s.text) })

describe('cleanLines', () => {
  it('drops running headers and bare page numbers', () => {
    const lines = [1, 2, 3, 4].flatMap((p) => [L(`Science ${40 + p}`, { page: p }), L(`Body text about topic ${'ABCD'[p - 1]} goes here.`, { page: p }), L(String(p + 10), { page: p })])
    expect(cleanLines(lines, 4).map((l) => l.text)).toEqual([1, 2, 3, 4].map((p) => `Body text about topic ${'ABCD'[p - 1]} goes here.`))
  })

  it('joins a word split across lines with a hyphen', () => {
    const out = cleanLines([L('In green plants photo-'), L('synthesis is the process of making food.')], 1)
    expect(out.map((l) => l.text)).toEqual(['In green plants photosynthesis is the process of making food.'])
  })

  it('keeps short documents intact', () => {
    expect(cleanLines([L('Cell Wall', { bold: true }), L('Plants have a cell wall.')], 1)).toHaveLength(2)
  })
})

describe('bodySize and headings', () => {
  it('finds the body text size by characters, not lines', () => {
    expect(bodySize([L('Big Title', { size: 16 }), L('Another heading', { size: 16 }), L('A long line of ordinary body text in the chapter.')])).toBe(10)
  })

  it('treats larger or wholly bold short lines as headings', () => {
    expect(isHeading(L('5.2 Plasma Membrane', { size: 12 }), 10)).toBe(true)
    expect(isHeading(L('Cell Wall', { bold: true }), 10)).toBe(true)
    expect(isHeading(L('Plants have a cell wall.', { bold: true }), 10)).toBe(false)
    expect(isHeading(L('This is a very long line that happens to be printed in a bigger font size', { size: 14 }), 10)).toBe(false)
    expect(isHeading(L('an ordinary line of body text'), 10)).toBe(false)
    expect(isHeading(L('• Chromoplasts', { bold: true }), 10)).toBe(false)
  })
})

describe('splitSentences', () => {
  it('splits at full stops but not after abbreviations', () => {
    expect(splitSentences('Cells are small, e.g. bacteria. Fig. 5.1 shows them. They grow.')).toEqual([
      'Cells are small, e.g. bacteria.',
      'Fig. 5.1 shows them.',
      'They grow.',
    ])
    expect(splitSentences('It was found by R. Hooke in 1665. Later, others saw more.')).toEqual([
      'It was found by R. Hooke in 1665.',
      'Later, others saw more.',
    ])
  })
})

describe('classify', () => {
  it('finds definitions and the word being defined', () => {
    expect(classify('Osmosis is the movement of water molecules through a selectively permeable membrane.', ['Osmosis']))
      .toMatchObject({ kind: 'definition', term: 'Osmosis' })
    expect(classify('These coloured organelles are called plastids.', [])).toMatchObject({ kind: 'definition', term: 'plastids' })
    expect(classify('Mitochondria are known as the powerhouses of the cell.', [])).toMatchObject({ kind: 'definition', term: 'Mitochondria' })
    expect(classify('Diffusion refers to the spreading out of particles from high to low concentration.', [])).toMatchObject({ kind: 'definition', term: 'Diffusion' })
    expect(classify('Velocity is defined as the rate of change of displacement.', [])).toMatchObject({ kind: 'definition', term: 'Velocity' })
  })

  it('finds formulas', () => {
    expect(classify('v = u + at', [])).toMatchObject({ kind: 'formula', text: 'v = u + at' })
    expect(classify('Speed = Distance / Time', [])).toMatchObject({ kind: 'formula' })
  })

  it('finds lists with their items', () => {
    expect(classify('There are two types of plastids: chromoplasts and leucoplasts.', [])).toEqual({
      kind: 'list', text: 'There are two types of plastids: chromoplasts and leucoplasts.', cue: 'Types', subject: 'plastids', items: ['chromoplasts', 'leucoplasts'],
    })
    expect(classify('The main features of prokaryotic cells are listed below.', [])).toMatchObject({ kind: 'list', cue: 'Features', subject: 'prokaryotic cells', items: [] })
  })

  it('keeps sentences with a bold or italic key term', () => {
    expect(classify('The nucleus controls all the activities of the cell.', ['nucleus'])).toMatchObject({ kind: 'term', term: 'nucleus' })
  })

  it('skips ordinary sentences', () => {
    expect(classify('Let us now look at the cell more closely.', [])).toBeNull()
    expect(classify('It is.', [])).toBeNull()
  })
})

describe('buildChapter', () => {
  const lines: Line[] = [
    L('The Fundamental Unit of Life', { size: 18 }),
    L('5.1 What are living organisms made up of?', { size: 13, gap: 2 }),
    withBold('All living things are made of cells. The ', 'cell', ' is the basic unit of life.', { gap: 1 }),
    L('5.2 Plastids', { size: 13, gap: 2, page: 2 }),
    L('There are two types of plastids:', { page: 2, gap: 1 }),
    L('• Chromoplasts, which have colour.', { page: 2 }),
    L('(b) Leucoplasts, which are white.', { page: 2 }),
    L('These coloured organelles are called plastids.', { page: 2, gap: 1 }),
    L('v = u + at', { page: 2, gap: 1 }),
  ]

  it('makes an outline of topics with the important lines and their pages', () => {
    const ch = buildChapter(lines, 2, 'chapter-5.pdf')
    expect(ch.title).toBe('The Fundamental Unit of Life')
    expect(ch.pages).toBe(2)
    expect(ch.sections.map((s) => [s.heading, s.page])).toEqual([
      ['5.1 What are living organisms made up of?', 1],
      ['5.2 Plastids', 2],
    ])
    expect(ch.sections[0].points).toEqual([
      { kind: 'term', text: 'The cell is the basic unit of life.', term: 'cell', page: 1 },
    ])
    const s2 = ch.sections[1].points
    expect(s2.map((p) => p.kind)).toEqual(['definition', 'formula', 'list'])
    expect(s2[2]).toMatchObject({ cue: 'Types', subject: 'plastids', items: ['Chromoplasts, which have colour.', 'Leucoplasts, which are white.'], page: 2 })
  })

  it('only ever copies text from the source', () => {
    const ch = buildChapter(lines, 2, 'chapter-5.pdf')
    const source = lines.map((l) => l.text).join(' ')
    for (const s of ch.sections) for (const p of s.points) {
      expect(source).toContain(p.text)
      for (const it of p.items ?? []) expect(source).toContain(it)
    }
  })

  it('keeps at most 12 points per topic, definitions first', () => {
    const many = [
      L('Terms', { size: 14 }),
      ...Array.from({ length: 13 }, (_, i) => withBold('The ', `word${i}`, ` appears in sentence number ${i} here.`, { gap: 1 })),
      L('A thing is called a widget.', { gap: 1 }),
      L('A gadget is defined as a small useful tool.', { gap: 1 }),
    ]
    const pts = buildChapter(many, 1, 'x.pdf').sections[0].points
    expect(pts).toHaveLength(12)
    expect(pts.slice(0, 2).map((p) => p.kind)).toEqual(['definition', 'definition'])
  })

  it('uses the file name and one topic when the chapter has no headings', () => {
    const ch = buildChapter([L('Osmosis is the movement of water through a membrane.')], 1, 'bio_notes.pdf')
    expect(ch.title).toBe('bio notes')
    expect(ch.sections).toHaveLength(1)
    expect(ch.sections[0].heading).toBe('bio notes')
    expect(ch.sections[0].points[0].kind).toBe('definition')
  })
})

describe('buildChapter, formulas on their own line', () => {
  it('keeps a formula line apart from the tightly spaced sentences around it', () => {
    const ch = buildChapter([
      L('Chapter 5 Motion and Forces', { size: 20 }),
      L('5.4 Newton’s second law', { size: 14, gap: 1 }),
      L('The force on a body equals its mass multiplied by its acceleration:'),
      L('F = ma'),
      L('The SI unit of force is called the newton. One newton gives a mass of one kilogram an'),
      L('acceleration of one metre per second squared.'),
    ], 1, 'ch5.pdf')
    const points = ch.sections[0].points
    expect(points).toContainEqual(expect.objectContaining({ kind: 'formula', text: 'F = ma' }))
    expect(points).toContainEqual(expect.objectContaining({ kind: 'definition', text: 'The SI unit of force is called the newton.' }))
  })
})
