import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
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

describe('when the notes folder cannot be used', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }))
  afterEach(() => vi.useRealTimers())

  it('warns loudly when saving fails, and clears the warning once a save works', async () => {
    const adapter = memoryAdapter({ 'a.md': '# Alpha' })
    adapter.config.set('welcomed', 'true')
    let failing = true
    const realWrite = adapter.write
    adapter.write = (name, text) => (failing ? Promise.reject(new Error('Permission denied')) : realWrite(name, text))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App adapter={adapter} />)
    await screen.findByRole('list', { name: 'Notes' })
    await user.type(screen.getByRole('textbox', { name: 'Note text' }), '{Enter}more')
    await advance(600)
    expect(screen.getByRole('alert')).toHaveTextContent(/can't save your notes/i)

    failing = false
    await user.type(screen.getByRole('textbox', { name: 'Note text' }), '!')
    await advance(600)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(adapter.files.get('a.md')?.text).toBe('# Alpha\nmore!')
  })

  it('says so when the folder cannot be opened at all', async () => {
    const adapter = memoryAdapter()
    adapter.list = () => Promise.reject(new Error('Operation not permitted'))
    render(<App adapter={adapter} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't open your notes folder/i)
  })
})
