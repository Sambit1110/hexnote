import { describe, expect, it } from 'vitest'
import { buildIndex, graph, mentionsIn, related } from './links'
import { parseNote, type Note } from './note'

const note = (file: string, body: string, priority: Note['priority'] = null): Note => ({ ...parseNote(file, body, 0), priority })

const base = () => [
  note('thesis-plan.md', '# Thesis plan\nOutline chapter three.'),
  note('plan.md', '# Plan\nGeneric plan.'),
  note('reading-list.md', '# Reading list\nBooks.'),
]

const textOf = (body: string, m: { from: number; to: number }) => body.slice(m.from, m.to)

describe('mentionsIn', () => {
  it('finds titles, longest first, whole words, case-insensitive', () => {
    const notes = [...base(), note('today.md', '# Today\nReread the reading list for my thesis plan.')]
    const idx = buildIndex(notes)
    const body = notes[3].body
    const ms = mentionsIn(idx, 'today.md')
    expect(ms.map((m) => [textOf(body, m), m.target])).toEqual([
      ['reading list', 'reading-list.md'],
      ['thesis plan', 'thesis-plan.md'],
    ])
  })

  it('needs whole words', () => {
    const notes = [...base(), note('x.md', '# X\nThe planet is big.')]
    expect(mentionsIn(buildIndex(notes), 'x.md')).toEqual([])
  })

  it('ignores code spans and fenced blocks', () => {
    const notes = [...base(), note('x.md', '# X\n`plan` here\n```\nplan\n```\nbut Plan counts')]
    const ms = mentionsIn(buildIndex(notes), 'x.md')
    expect(ms).toHaveLength(1)
    expect(textOf(notes[3].body, ms[0])).toBe('Plan')
  })

  it('never links a note to itself', () => {
    const notes = [note('plan.md', '# Plan\nmy plan for the plan')]
    expect(mentionsIn(buildIndex(notes), 'plan.md')).toEqual([])
  })

  it('skips titles under 3 characters or made only of stop words', () => {
    const notes = [note('go.md', '# Go'), note('the-and.md', '# The And'), note('x.md', '# X\nwe go to the and back')]
    expect(mentionsIn(buildIndex(notes), 'x.md')).toEqual([])
  })

  it('treats [[Title]] as a link covering the brackets, and ignores unknown titles', () => {
    const notes = [...base(), note('x.md', '# X\nsee [[Reading list]] and [[Missing]]')]
    const ms = mentionsIn(buildIndex(notes), 'x.md')
    expect(ms).toHaveLength(1)
    expect(ms[0]).toMatchObject({ kind: 'link', target: 'reading-list.md' })
    expect(textOf(notes[3].body, ms[0])).toBe('[[Reading list]]')
  })
})

describe('related', () => {
  it('explains mentions both ways', () => {
    const notes = [note('a.md', '# Alpha notes\nSee Beta draft.'), note('b.md', '# Beta draft\nNothing.')]
    const idx = buildIndex(notes)
    expect(related(idx, 'a.md')).toContainEqual({ file: 'b.md', reason: { kind: 'mentions' } })
    expect(related(idx, 'b.md')).toContainEqual({ file: 'a.md', reason: { kind: 'mentioned-by' } })
  })

  it('reports manual links as linked', () => {
    const notes = [note('a.md', '# Alpha notes\n[[Beta draft]]'), note('b.md', '# Beta draft\n')]
    expect(related(buildIndex(notes), 'a.md')).toContainEqual({ file: 'b.md', reason: { kind: 'link' } })
  })

  it('relates notes sharing two or more significant words, and says which', () => {
    const notes = [
      note('a.md', '# Monday\nThe chapter deadline moved. Chapter review soon. deadline!'),
      note('b.md', '# Tuesday\nAsk about the chapter deadline.'),
      note('c.md', '# Wednesday\nOnly the chapter here, nothing else shared.'),
      note('d.md', '# Thursday\nGroceries milk bread eggs.'),
    ]
    const r = related(buildIndex(notes), 'a.md')
    const b = r.find((x) => x.file === 'b.md')
    expect(b?.reason.kind).toBe('shared')
    expect([...(b?.reason.words ?? [])].sort()).toEqual(['chapter', 'deadline'])
    expect(r.find((x) => x.file === 'c.md')).toBeUndefined()
    expect(r.find((x) => x.file === 'd.md')).toBeUndefined()
  })

  it('returns at most 8, links and mentions first', () => {
    const many = Array.from({ length: 12 }, (_, i) => note(`n${i}.md`, `# Note number ${i}\nshared alpha beta gamma words`))
    const main = note('main.md', '# Main\nshared alpha beta gamma words. Note number 11 matters.')
    const r = related(buildIndex([...many, main]), 'main.md')
    expect(r.length).toBe(8)
    expect(r[0]).toEqual({ file: 'n11.md', reason: { kind: 'mentions' } })
  })
})

describe('graph', () => {
  it('has one undirected edge per linked pair and counts degree', () => {
    const notes = [
      note('a.md', '# Alpha notes\nBeta draft', 'high'),
      note('b.md', '# Beta draft\nAlpha notes'),
      note('c.md', '# Gamma list\nnothing'),
    ]
    const g = graph(buildIndex(notes))
    expect(g.edges).toEqual([{ a: 'a.md', b: 'b.md' }])
    expect(g.nodes.find((n) => n.file === 'a.md')).toMatchObject({ degree: 1, priority: 'high', title: 'Alpha notes' })
    expect(g.nodes.find((n) => n.file === 'c.md')?.degree).toBe(0)
  })
})

describe('performance with 1,000 notes', () => {
  it('builds the index and finds mentions quickly', () => {
    const words = 'river stone garden lantern copper meadow signal harbor violet summit orbit candle'.split(' ')
    const notes: Note[] = []
    for (let i = 0; i < 1000; i++) {
      const body = Array.from({ length: 200 }, (_, j) => words[(i * 7 + j * 13) % words.length]).join(' ')
      const refs = i % 20 === 0 ? ` Topic ${(i + 20) % 1000} details.` : ''
      notes.push(note(`n${i}.md`, `# Topic ${i} details\n${body}${refs}`))
    }
    let t = performance.now()
    const idx = buildIndex(notes)
    const build = performance.now() - t
    t = performance.now()
    mentionsIn(idx, 'n0.md')
    const lookup = performance.now() - t
    expect(build).toBeLessThan(300)
    expect(lookup).toBeLessThan(5)
  })
})

describe('scan (live text in the editor)', () => {
  it('finds mentions in unsaved text using the current titles', async () => {
    const { scan } = await import('./links')
    const idx = buildIndex(base())
    const text = '# Draft\nCheck the Reading List and [[Plan]].'
    const ms = scan(idx, 'draft.md', text)
    expect(ms.map((m) => [text.slice(m.from, m.to), m.kind])).toEqual([['Reading List', 'mention'], ['[[Plan]]', 'link']])
  })
})
