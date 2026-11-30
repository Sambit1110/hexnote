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

function setup(files: Record<string, string>) {
  const adapter = memoryAdapter(files)
  adapter.config.set('welcomed', 'true')
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App adapter={adapter} />)
  return { user }
}

describe('Map view', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('⌘M shows every note with its link count; clicking one opens it', async () => {
    const { user } = setup({
      'a.md': '# Alpha notes\nSee Beta draft and Gamma list.',
      'b.md': '# Beta draft\nx',
      'c.md': '# Gamma list\ny',
    })
    await screen.findByRole('list', { name: 'Notes' })
    await advance(300)
    await user.keyboard('{Control>}m{/Control}')
    const list = screen.getByRole('list', { name: 'Notes on the map' })
    expect(within(list).getByRole('button', { name: 'Alpha notes, 2 links' })).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: 'Beta draft, 1 link' })).toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: 'Gamma list, 1 link' }))
    expect(screen.queryByRole('list', { name: 'Notes on the map' })).not.toBeInTheDocument()
    expect((screen.getByRole('textbox', { name: 'Note text' }) as HTMLTextAreaElement).value).toContain('# Gamma list')
  })

  it('explains how links appear when there are none', async () => {
    const { user } = setup({ 'a.md': '# Alpha notes', 'b.md': '# Beta draft' })
    await screen.findByRole('list', { name: 'Notes' })
    await user.keyboard('{Control>}m{/Control}')
    expect(screen.getByText("Notes link when one mentions another's title.")).toBeInTheDocument()
    await user.keyboard('{Control>}m{/Control}')
    expect(screen.queryByRole('list', { name: 'Notes on the map' })).not.toBeInTheDocument()
  })
})
