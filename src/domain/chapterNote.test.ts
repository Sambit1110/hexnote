import { describe, expect, it } from 'vitest'
import { cardsFor, chapterMarkdown, sourceFileFor, sourceLinks } from './chapterNote'
import { parseCards } from './cards'
import { parseNote } from './note'
import type { Chapter } from './extract'

const ID = '3f9a0c1e5b7d2a46'
const chapter: Chapter = {
  title: 'The Fundamental Unit of Life',
  pages: 14,
  chars: 5000,
  sections: [
    {
      heading: '5.2 Plasma membrane',
      page: 3,
      points: [
        { kind: 'definition', text: 'Osmosis is the movement of water molecules through a membrane.', term: 'Osmosis', page: 3 },
        { kind: 'definition', text: 'Mitochondria are known as the powerhouses of the cell.', term: 'Mitochondria', page: 4 },
        { kind: 'formula', text: 'v = u + at', page: 4 },
        { kind: 'list', text: 'There are two types of plastids:', cue: 'Types', subject: 'plastids', items: ['chromoplasts', 'leucoplasts'], page: 6 },
        { kind: 'term', text: 'The nucleus controls the cell :: and more.', term: 'nucleus', page: 7 },
      ],
    },
    { heading: '5.3 Summary', page: 9, points: [] },
  ],
}
const src = { target: `${ID}.pdf`, name: 'Chapter 5 - Cell.pdf' }
const today = new Date(2026, 11, 2)

describe('cardsFor', () => {
  it('asks about definitions, blanks out key terms and names list items', () => {
    expect(cardsFor(chapter)).toEqual([
      { question: 'What is osmosis?', answer: 'Osmosis is the movement of water molecules through a membrane.' },
      { question: 'What are mitochondria?', answer: 'Mitochondria are known as the powerhouses of the cell.' },
      { question: 'Name the types of plastids.', answer: 'chromoplasts; leucoplasts' },
      { question: 'Fill in the blank: The ____ controls the cell : and more.', answer: 'nucleus' },
    ])
  })

  it('keeps capital letters for abbreviations like DNA', () => {
    const ch: Chapter = { ...chapter, sections: [{ heading: 'x', page: 1, points: [{ kind: 'definition', text: 'DNA is the molecule of heredity in cells.', term: 'DNA', page: 1 }] }] }
    expect(cardsFor(ch)[0].question).toBe('What is DNA?')
  })

  it('lowercases a leading "The" but keeps the capitals after it', () => {
    const ch: Chapter = { ...chapter, sections: [{ heading: 'x', page: 1, points: [{ kind: 'definition', text: 'The SI unit of force is called the newton.', term: 'The SI unit of force', page: 1 }] }] }
    expect(cardsFor(ch)[0].question).toBe('What is the SI unit of force?')
  })
})

describe('chapterMarkdown', () => {
  const md = chapterMarkdown(chapter, src, today)

  it('writes a normal Hexnote note that remembers its source', () => {
    expect(md.startsWith(`---\nsource: ${ID}.pdf\nsource-name: Chapter 5 - Cell.pdf\n---\n# The Fundamental Unit of Life\n`)).toBe(true)
    const note = parseNote('x.md', md, 0)
    expect(note.title).toBe('The Fundamental Unit of Life')
    expect(note.extra).toContain('source-name: Chapter 5 - Cell.pdf')
    expect(md).toContain('> Notes from **Chapter 5 - Cell.pdf** (14 pages), made 2 Dec 2026. Every line is copied from the book; ⌘-click a page number to see it there.')
  })

  it('lists each topic with its lines and page links', () => {
    expect(md).toContain('## 5.2 Plasma membrane\n')
    expect(md).toContain(`- **Osmosis** is the movement of water molecules through a membrane. [p. 3](src:${ID}.pdf#3)\n`)
    expect(md).toContain(`- Formula: \`v = u + at\` [p. 4](src:${ID}.pdf#4)\n`)
    expect(md).toContain(`- Types of plastids: chromoplasts; leucoplasts [p. 6](src:${ID}.pdf#6)\n`)
    expect(md).toContain('## 5.3 Summary\n')
  })

  it('ends with flashcards Hexnote can read back', () => {
    const tail = md.slice(md.indexOf('## Flashcards'))
    expect(parseCards(tail, 'x.md').map((c) => c.question)).toEqual(cardsFor(chapter).map((c) => c.question))
    expect(parseCards(md, 'x.md')).toHaveLength(4)
  })

  it('says so when nothing was found', () => {
    const empty = chapterMarkdown({ ...chapter, pages: 1, sections: [{ heading: 'Intro', page: 1, points: [] }] }, src, today)
    expect(empty).not.toContain('## Flashcards')
    expect(empty).toContain('Hexnote found no definitions or key terms here. It works best with textbook chapters.')
    expect(empty).toContain('(1 page)')
  })
})

describe('source links', () => {
  it('maps photo pages to their own files', () => {
    expect(sourceFileFor(`${ID}.jpg`, 3)).toBe(`${ID}-3.jpg`)
    expect(sourceFileFor(`${ID}.pdf`, 3)).toBe(`${ID}.pdf`)
  })

  it('finds page links in a note', () => {
    const body = `- A [p. 3](src:${ID}.pdf#3)\n- B [p. 12](src:${ID}.pdf#12)`
    const links = sourceLinks(body)
    expect(links.map((l) => [l.target, l.page])).toEqual([[`${ID}.pdf`, 3], [`${ID}.pdf`, 12]])
    expect(body.slice(links[1].from, links[1].to)).toBe(`[p. 12](src:${ID}.pdf#12)`)
  })
})
