import { describe, expect, it } from 'vitest'
import { memoryAdapter, reconcile } from './adapter'
import { WELCOME_NOTES } from './welcome'
import { buildIndex, related } from '@/domain/links'
import { parseNote } from '@/domain/note'
import { parseCards } from '@/domain/cards'

describe('memoryAdapter', () => {
  it('lists, writes, renames and trashes', async () => {
    const a = memoryAdapter({ 'a.md': 'A' })
    await a.write('b.md', 'B')
    await a.rename('a.md', 'c.md')
    await a.trash('b.md')
    const { files } = await a.list()
    expect(files.map((f) => f.name)).toEqual(['c.md'])
    expect(a.trashed).toEqual(['b.md'])
  })

  it('returns a newer mtime on every write', async () => {
    const a = memoryAdapter()
    const t1 = await a.write('a.md', '1')
    const t2 = await a.write('a.md', '2')
    expect(t2).toBeGreaterThan(t1)
  })
})

describe('reconcile', () => {
  const open = { name: 'thesis-plan.md', title: 'Thesis plan', text: 'mine', dirty: false, mtime: 10 }

  it('keeps the note when the disk copy is unchanged', () => {
    expect(reconcile(open, { name: open.name, text: 'mine', mtime: 10 })).toEqual({ action: 'keep' })
  })

  it('reloads silently when the disk is newer and there are no unsaved edits', () => {
    expect(reconcile(open, { name: open.name, text: 'theirs', mtime: 20 })).toEqual({ action: 'reload' })
  })

  it('keeps your text and names a conflict copy when you have unsaved edits', () => {
    expect(reconcile({ ...open, dirty: true }, { name: open.name, text: 'theirs', mtime: 20 })).toEqual({
      action: 'conflict',
      conflictName: 'Thesis plan (conflict).md',
    })
  })

  it('makes a safe conflict name from awkward titles', () => {
    const r = reconcile({ ...open, title: '...Ideas: a/b?', dirty: true }, { name: open.name, text: 'x', mtime: 20 })
    expect(r.conflictName).toBe('Ideas- a-b- (conflict).md')
  })

  it('keeps the note when the file was deleted outside (the next save recreates it)', () => {
    expect(reconcile(open, undefined)).toEqual({ action: 'keep' })
  })
})

describe('welcome notes', () => {
  it('are four notes that link to each other, one marked high priority, with example flashcards', () => {
    const notes = Object.entries(WELCOME_NOTES).map(([f, t]) => parseNote(f, t, 0))
    expect(notes.map((n) => n.title)).toEqual(['Welcome to Hexnote', 'How linking works', 'Priorities and the map', 'How to revise'])
    expect(parseCards(WELCOME_NOTES['how-to-revise.md'], 'how-to-revise.md')).toHaveLength(3)
    expect(notes.filter((n) => n.priority === 'high')).toHaveLength(1)
    const idx = buildIndex(notes)
    for (const n of notes) expect(related(idx, n.file).length).toBeGreaterThan(0)
  })
})

describe('chapter sources', () => {
  it('keeps a copy of an imported file and reads it back', async () => {
    const a = memoryAdapter()
    await a.saveSource('3f9a0c1e5b7d2a46.pdf', new Uint8Array([37, 80, 68, 70]))
    expect(await a.readSource('3f9a0c1e5b7d2a46.pdf')).toEqual(new Uint8Array([37, 80, 68, 70]))
    expect(a.sources.size).toBe(1)
  })

  it('answers null for a file that is not there', async () => {
    expect(await memoryAdapter().readSource('0000000000000000.pdf')).toBeNull()
  })
})
