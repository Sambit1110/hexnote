import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef } from 'react'

// CodeMirror doesn't run in jsdom: stand in a textarea with the same props.
vi.mock('@/components/Editor', () => ({
  Editor: ({ value, onChange, focusToken }: { value: string; onChange(v: string): void; focusToken?: number }) => {
    const ref = useRef<HTMLTextAreaElement>(null)
    useEffect(() => { if (focusToken) ref.current?.focus() }, [focusToken])
    return <textarea ref={ref} aria-label="Note text" value={value} onChange={(e) => onChange(e.target.value)} />
  },
}))

import App from '@/App'
import { memoryAdapter } from '@/storage/adapter'

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function setup(files: Record<string, string> = {}, welcomed = true) {
  const adapter = memoryAdapter(files)
  if (welcomed) adapter.config.set('welcomed', 'true')
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App adapter={adapter} />)
  return { adapter, user }
}

const titles = async () => within(await screen.findByRole('list', { name: 'Notes' })).getAllByRole('listitem').map((li) => li.querySelector('[data-title]')?.textContent)

describe('Hexnote main screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 10, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('seeds four linked welcome notes on first run and opens the first', async () => {
    const { adapter } = setup({}, false)
    expect(await titles()).toEqual(['Welcome to Hexnote', 'Priorities and the map', 'How to revise', 'How linking works'])
    expect((screen.getByRole('textbox', { name: 'Note text' }) as HTMLTextAreaElement).value).toContain('# Welcome to Hexnote')
    expect(adapter.files.size).toBe(4)
    expect(adapter.config.get('welcomed')).toBe('true')
  })

  it('does not seed again once welcomed', async () => {
    setup({}, true)
    expect(await screen.findByText(/no notes yet/i)).toBeInTheDocument()
  })

  it('sorts by priority, then most recently edited, with labelled dots', async () => {
    setup({
      'a.md': '# Alpha',
      'b.md': '---\npriority: low\n---\n# Bravo',
      'c.md': '---\npriority: high\n---\n# Charlie',
      'd.md': '---\npriority: medium\n---\n# Delta',
      'e.md': '# Echo',
    })
    expect(await titles()).toEqual(['Charlie', 'Delta', 'Bravo', 'Echo', 'Alpha'])
    const list = screen.getByRole('list', { name: 'Notes' })
    expect(within(list).getByLabelText('High priority')).toBeInTheDocument()
    expect(within(list).getByLabelText('Medium priority')).toBeInTheDocument()
    expect(within(list).getByLabelText('Low priority')).toBeInTheDocument()
  })

  it('filters by priority', async () => {
    const { user } = setup({ 'a.md': '# Alpha', 'c.md': '---\npriority: high\n---\n# Charlie' })
    await titles()
    const filters = screen.getByRole('radiogroup', { name: 'Filter by priority' })
    await user.click(within(filters).getByRole('radio', { name: 'High' }))
    expect(await titles()).toEqual(['Charlie'])
    await user.click(within(filters).getByRole('radio', { name: 'All' }))
    expect(await titles()).toEqual(['Charlie', 'Alpha'])
  })

  it('⌘N creates an Untitled note and focuses the editor', async () => {
    const { user, adapter } = setup({ 'a.md': '# Alpha' })
    await titles()
    await user.keyboard('{Control>}n{/Control}')
    expect(await titles()).toContain('Untitled')
    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveFocus()
    await advance(600)
    expect(adapter.files.get('untitled.md')?.text).toBe('# Untitled\n')
  })

  it('renaming the title renames the file and updates [[links]] in other notes', async () => {
    const { user, adapter } = setup({ 'untitled.md': '# Untitled\n', 'other.md': '# Other\nsee [[Untitled]]' })
    await titles()
    await user.click(within(screen.getByRole('list', { name: 'Notes' })).getByRole('button', { name: /^Untitled/ }))
    const box = screen.getByRole('textbox', { name: 'Note text' })
    await user.clear(box)
    await user.type(box, '# Thesis plan\nbody')
    await advance(600)
    expect(adapter.files.has('untitled.md')).toBe(false)
    expect(adapter.files.get('thesis-plan.md')?.text).toBe('# Thesis plan\nbody')
    expect(adapter.files.get('other.md')?.text).toBe('# Other\nsee [[Thesis plan]]')
    expect(await titles()).toContain('Thesis plan')
  })

  it('⌘1 sets High (saved as front matter) and ⌘0 clears it', async () => {
    const { user, adapter } = setup({ 'a.md': '# Alpha' })
    await titles()
    await user.click(within(screen.getByRole('list', { name: 'Notes' })).getByRole('button', { name: /^Alpha/ }))
    await user.keyboard('{Control>}1{/Control}')
    await advance(600)
    expect(adapter.files.get('a.md')?.text).toBe('---\npriority: high\n---\n# Alpha')
    await user.keyboard('{Control>}0{/Control}')
    await advance(600)
    expect(adapter.files.get('a.md')?.text).toBe('# Alpha')
  })

  it('deletes to the Trash only after confirming', async () => {
    const { user, adapter } = setup({ 'a.md': '# Alpha', 'b.md': '# Bravo' })
    await titles()
    await user.click(within(screen.getByRole('list', { name: 'Notes' })).getByRole('button', { name: /^Alpha/ }))
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this note?' })).getByRole('button', { name: 'Cancel' }))
    expect(adapter.trashed).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this note?' })).getByRole('button', { name: 'Move to Trash' }))
    await advance(10)
    expect(adapter.trashed).toEqual(['a.md'])
    expect(await titles()).toEqual(['Bravo'])
  })

  it('lists notes that share a title, and names a heading-less note after its file', async () => {
    setup({ 'plan.md': '# Plan', 'plan-2.md': '# Plan', 'shopping.md': '' })
    expect((await titles()).sort()).toEqual(['Plan', 'Plan', 'shopping'])
  })
})
