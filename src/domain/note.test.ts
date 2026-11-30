import { describe, expect, it } from 'vitest'
import { fileNameFor, parseNote, renameLinks, serializeNote, titleOf, STOP_WORDS } from './note'

describe('parseNote', () => {
  it('reads priority from front matter and the title from the first heading', () => {
    const n = parseNote('a.md', '---\npriority: high\n---\n# Thesis plan\nhi', 0)
    expect(n.title).toBe('Thesis plan')
    expect(n.priority).toBe('high')
    expect(n.body).toBe('# Thesis plan\nhi')
    expect(n.file).toBe('a.md')
  })

  it('has no priority without front matter', () => {
    expect(parseNote('a.md', '# A\ntext', 0).priority).toBeNull()
  })

  it('ignores unknown priority values', () => {
    expect(parseNote('a.md', '---\npriority: urgent\n---\nx', 0).priority).toBeNull()
  })

  it('only treats front matter at the very start of the file', () => {
    const n = parseNote('a.md', 'intro\n---\npriority: high\n---\n', 0)
    expect(n.priority).toBeNull()
    expect(n.body).toBe('intro\n---\npriority: high\n---\n')
  })
})

describe('serializeNote', () => {
  it('writes no front matter when there is no priority', () => {
    expect(serializeNote({ body: 'x', priority: null })).toBe('x')
  })

  it('round-trips files with front matter, keeping other keys', () => {
    const src = '---\npriority: low\ntags: a, b\n---\n# T\nbody'
    expect(serializeNote(parseNote('t.md', src, 0))).toBe(src)
  })

  it('round-trips priority changes', () => {
    const n = parseNote('t.md', '# T', 0)
    expect(serializeNote({ ...n, priority: 'medium' })).toBe('---\npriority: medium\n---\n# T')
  })
})

describe('titleOf', () => {
  it('uses the first # heading', () => {
    expect(titleOf('intro\n# Reading list\n## sub', 'x.md')).toBe('Reading list')
  })
  it('falls back to the file name, then Untitled', () => {
    expect(titleOf('no heading', 'my-notes.md')).toBe('my-notes')
    expect(titleOf('', '')).toBe('Untitled')
    expect(titleOf('#   ', '')).toBe('Untitled')
  })
})

describe('fileNameFor', () => {
  it('slugifies and removes unsafe characters', () => {
    expect(fileNameFor('a/b: c?', new Set())).toBe('a-b-c.md')
    expect(fileNameFor('Thesis Plan', new Set())).toBe('thesis-plan.md')
  })
  it('adds a number when the name is taken', () => {
    expect(fileNameFor('Plan', new Set(['plan.md']))).toBe('plan-2.md')
    expect(fileNameFor('Plan', new Set(['plan.md', 'plan-2.md']))).toBe('plan-3.md')
  })
  it('uses untitled for empty or symbol-only titles', () => {
    expect(fileNameFor('', new Set())).toBe('untitled.md')
    expect(fileNameFor('???', new Set())).toBe('untitled.md')
  })
  it('keeps names to 80 characters', () => {
    expect(fileNameFor('a'.repeat(200), new Set()).length).toBeLessThanOrEqual(83)
  })
})

describe('renameLinks', () => {
  it('rewrites [[links]] case-insensitively but leaves plain text alone', () => {
    expect(renameLinks('see [[Old]] and [[old]] and Old', 'Old', 'New')).toBe('see [[New]] and [[New]] and Old')
  })
  it('handles titles with regex characters', () => {
    expect(renameLinks('[[C++ (notes)]]', 'C++ (notes)', 'C++')).toBe('[[C++]]')
  })
})

it('has a sizeable English stop-word list', () => {
  expect(STOP_WORDS.size).toBeGreaterThan(100)
  expect(STOP_WORDS.has('the')).toBe(true)
  expect(STOP_WORDS.has('chapter')).toBe(false)
})
