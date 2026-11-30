import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

function setup(files: Record<string, string>, opts: { skipped?: string[] } = {}) {
  const adapter = memoryAdapter(files, opts)
  adapter.config.set('welcomed', 'true')
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App adapter={adapter} />)
  return { adapter, user }
}

const editor = () => screen.getByRole('textbox', { name: 'Note text' }) as HTMLTextAreaElement
const focusWindow = async () => { fireEvent.focus(window); await advance(50) }

describe('Settings', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    document.documentElement.removeAttribute('data-theme')
  })
  afterEach(() => vi.useRealTimers())

  it('⌘, opens settings with the folder, theme and shortcuts; Esc closes', async () => {
    const { user, adapter } = setup({ 'a.md': '# Alpha' })
    const reveal = vi.spyOn(adapter, 'reveal')
    await screen.findByRole('list', { name: 'Notes' })
    await user.keyboard('{Control>},{/Control}')
    const dialog = await screen.findByRole('dialog', { name: 'Settings' })
    expect(within(dialog).getByText('/Users/you/Documents/Hexnote')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /^Show in/ }))
    expect(reveal).toHaveBeenCalled()
    await user.click(within(dialog).getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(adapter.config.get('theme')).toBe('dark')
    await user.click(within(dialog).getByRole('radio', { name: 'System' }))
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(within(dialog).getByText('New note')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('applies the saved theme on launch', async () => {
    const adapter = memoryAdapter({ 'a.md': '# Alpha' })
    adapter.config.set('welcomed', 'true')
    adapter.config.set('theme', 'light')
    render(<App adapter={adapter} />)
    await screen.findByRole('list', { name: 'Notes' })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})

describe('Edits made in another app', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('reloads the open note silently when you have no unsaved edits', async () => {
    const { adapter } = setup({ 'thesis-plan.md': '# Thesis plan\nold' })
    await screen.findByRole('list', { name: 'Notes' })
    adapter.files.set('thesis-plan.md', { text: '# Thesis plan\nchanged elsewhere', mtime: Date.now() + 60_000 })
    await focusWindow()
    expect(editor().value).toBe('# Thesis plan\nchanged elsewhere')
  })

  it('keeps your unsaved text and saves the other version as a conflict copy', async () => {
    const { adapter, user } = setup({ 'thesis-plan.md': '# Thesis plan\nold' })
    await screen.findByRole('list', { name: 'Notes' })
    await user.type(editor(), ' mine')
    adapter.files.set('thesis-plan.md', { text: '# Thesis plan\ntheirs', mtime: Date.now() + 60_000 })
    await focusWindow()
    expect(editor().value).toBe('# Thesis plan\nold mine')
    expect(adapter.files.get('Thesis plan (conflict).md')?.text).toBe('# Thesis plan\ntheirs')
    await advance(600)
    expect(adapter.files.get('thesis-plan.md')?.text).toBe('# Thesis plan\nold mine')
  })

  it('picks up notes added outside, and drops ones deleted outside', async () => {
    const { adapter } = setup({ 'a.md': '# Alpha', 'b.md': '# Bravo' })
    await screen.findByRole('list', { name: 'Notes' })
    adapter.files.set('c.md', { text: '# Charlie', mtime: Date.now() + 1000 })
    adapter.files.delete('b.md')
    await focusWindow()
    const titles = within(screen.getByRole('list', { name: 'Notes' })).getAllByRole('listitem').map((li) => li.querySelector('[data-title]')?.textContent)
    expect(titles).toEqual(['Charlie', 'Alpha'])
  })

  it('says when a file could not be read', async () => {
    setup({ 'a.md': '# Alpha' }, { skipped: ['broken.md'] })
    expect(await screen.findByText("1 file couldn't be read and was left untouched.")).toBeInTheDocument()
  })
})
