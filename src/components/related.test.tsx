import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/components/Editor', () => ({
  Editor: ({ value, onChange }: { value: string; onChange(v: string): void }) => (
    <textarea aria-label="Note text" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

import App from '@/App'
import { memoryAdapter } from '@/storage/adapter'

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

const FILES = {
  'a.md': '# Alpha notes\nSee Beta draft. [[Gamma list]]',
  'b.md': '# Beta draft\nThe chapter deadline moved again, chapter review deadline.',
  'c.md': '# Gamma list\nnothing',
  'd.md': '# Delta\nAsk about the chapter deadline.',
  'e.md': '# Lonely\nzzz qqq',
}

function setup(files: Record<string, string> = FILES) {
  const adapter = memoryAdapter(files)
  adapter.config.set('welcomed', 'true')
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App adapter={adapter} />)
  return { adapter, user }
}

const open = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  const list = await screen.findByRole('list', { name: 'Notes' })
  await user.click(within(list).getByRole('button', { name: new RegExp(`^${title}`) }))
  await advance(300)
}

describe('Related panel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 10, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('explains every connection', async () => {
    const { user } = setup()
    await open(user, 'Alpha notes')
    const panel = screen.getByRole('complementary', { name: 'Related' })
    expect(within(panel).getByRole('button', { name: /Gamma list.*Linked/ })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /Beta draft.*Mentioned here/ })).toBeInTheDocument()

    await open(user, 'Beta draft')
    const p2 = screen.getByRole('complementary', { name: 'Related' })
    expect(within(p2).getByRole('button', { name: /Alpha notes.*Mentions this note/ })).toBeInTheDocument()
    expect(within(p2).getByRole('button', { name: /Delta.*Shares: chapter, deadline/ })).toBeInTheDocument()
  })

  it('opens a related note when clicked', async () => {
    const { user } = setup()
    await open(user, 'Alpha notes')
    await user.click(within(screen.getByRole('complementary', { name: 'Related' })).getByRole('button', { name: /Gamma list/ }))
    expect((screen.getByRole('textbox', { name: 'Note text' }) as HTMLTextAreaElement).value).toContain('# Gamma list')
  })

  it('has a helpful empty state', async () => {
    const { user } = setup()
    await open(user, 'Lonely')
    expect(screen.getByText("No connections yet. Mention another note's title and it links itself.")).toBeInTheDocument()
  })
})

describe('Search', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('⌘K opens search; typing filters, arrows move, Enter opens, Esc closes', async () => {
    const { user } = setup()
    await screen.findByRole('list', { name: 'Notes' })
    await user.keyboard('{Control>}k{/Control}')
    const dialog = screen.getByRole('dialog', { name: 'Search notes' })
    const input = within(dialog).getByRole('combobox')
    expect(input).toHaveFocus()
    await user.type(input, 'chapter')
    const options = within(dialog).getAllByRole('option')
    expect(options.map((o) => o.querySelector('[data-title]')?.textContent)).toEqual(['Beta draft', 'Delta'])
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    expect(within(dialog).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog', { name: 'Search notes' })).not.toBeInTheDocument()
    expect((screen.getByRole('textbox', { name: 'Note text' }) as HTMLTextAreaElement).value).toContain('# Delta')

    await user.keyboard('{Control>}k{/Control}')
    expect(screen.getByRole('dialog', { name: 'Search notes' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Search notes' })).not.toBeInTheDocument()
  })
})
