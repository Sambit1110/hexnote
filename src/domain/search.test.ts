import { describe, expect, it } from 'vitest'
import { linkCompletions, search } from './search'
import { parseNote } from './note'

const n = (file: string, body: string, mtime = 0) => parseNote(file, body, mtime)

describe('search', () => {
  const notes = [
    n('a.md', '# Groceries\nmilk and thesis snacks', 3),
    n('b.md', '# Thesis plan\nchapters', 2),
    n('c.md', '# My thesis\nnotes', 1),
  ]

  it('ranks title prefix, then title contains, then body; case-insensitive', () => {
    expect(search(notes, 'THESIS').map((r) => r.title)).toEqual(['Thesis plan', 'My thesis', 'Groceries'])
  })

  it('gives a snippet around the body match', () => {
    const r = search(notes, 'snacks')[0]
    expect(r.snippet).toContain('thesis snacks')
  })

  it('returns the 20 most recent notes for an empty query', () => {
    const many = Array.from({ length: 30 }, (_, i) => n(`n${i}.md`, `# Note ${i}`, i))
    const r = search(many, '')
    expect(r).toHaveLength(20)
    expect(r[0].title).toBe('Note 29')
  })
})

describe('linkCompletions', () => {
  const titles = ['Thesis plan', 'Plan', 'Reading list']

  it('suggests titles after [[, prefix matches first', () => {
    expect(linkCompletions(titles, 'see [[pl')).toEqual({ from: 6, options: ['Plan', 'Thesis plan'] })
  })

  it('suggests everything right after [[', () => {
    expect(linkCompletions(titles, '[[')?.options).toHaveLength(3)
  })

  it('does nothing without [[ or once the link is closed', () => {
    expect(linkCompletions(titles, 'see [pl')).toBeNull()
    expect(linkCompletions(titles, 'see [[Plan]] and')).toBeNull()
  })
})
