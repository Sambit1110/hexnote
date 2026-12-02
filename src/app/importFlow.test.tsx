import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/components/Editor', () => ({
  Editor: ({ value, sources = [], onSource }: { value: string; sources?: { target: string; page: number; from: number }[]; onSource?(t: string, p: number, f: number): void }) => (
    <div>
      <textarea aria-label="Note text" value={value} readOnly />
      {sources.map((l) => <button key={l.from} type="button" onClick={() => onSource?.(l.target, l.page, l.from)}>{`page link ${l.page}`}</button>)}
    </div>
  ),
}))

import App from '@/App'
import { memoryAdapter } from '@/storage/adapter'
import { CHAPTER_LINES } from '@/test/chapterFixture'

function setup() {
  const adapter = memoryAdapter({ 'a.md': '# Alpha' })
  adapter.config.set('welcomed', 'true')
  const readers = {
    readPdf: vi.fn(async () => ({ lines: CHAPTER_LINES, pages: 3 })),
    readImages: vi.fn(async (imgs: Uint8Array[]) => ({ lines: CHAPTER_LINES, pages: imgs.length })),
  }
  render(<App adapter={adapter} readers={readers} />)
  return { adapter, readers, user: userEvent.setup() }
}
const pdf = () => new File([new Uint8Array([37, 80, 68, 70])], 'Chapter 5.pdf', { type: 'application/pdf' })
const titles = () => within(screen.getByRole('list', { name: 'Notes' })).getAllByRole('listitem').map((li) => li.querySelector('[data-title]')?.textContent)

describe('notes from a chapter', () => {
  it('turns a picked PDF into a note and opens it; the same file twice keeps one copy', async () => {
    const { adapter, user } = setup()
    await screen.findByRole('list', { name: 'Notes' })
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole('button', { name: 'From a chapter' }))
      await user.upload(screen.getByLabelText('Choose file'), pdf())
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notes from a chapter' })).not.toBeInTheDocument())
    }
    await waitFor(() => expect(adapter.files.has('cell-structure-2.md')).toBe(true))
    expect(adapter.files.has('cell-structure.md')).toBe(true)
    expect(adapter.sources.size).toBe(1)
    expect(titles().filter((t) => t === 'Cell Structure')).toHaveLength(2)
    expect((screen.getByLabelText('Note text') as HTMLTextAreaElement).value).toContain('## Flashcards')
  })

  it('opens the original page from a page link, in place of Related', async () => {
    const { user } = setup()
    await screen.findByRole('list', { name: 'Notes' })
    await user.click(screen.getByRole('button', { name: 'From a chapter' }))
    await user.upload(screen.getByLabelText('Choose file'), pdf())
    await user.click((await screen.findAllByRole('button', { name: 'page link 1' }))[0])
    expect(screen.getByRole('complementary', { name: 'Original page' })).toBeInTheDocument()
    expect(screen.getByText('Chapter 5.pdf · page 1')).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Related' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('complementary', { name: 'Related' })).toBeInTheDocument()
  })

  it('opens the dialog with files dropped on the window', async () => {
    const { readers } = setup()
    await screen.findByRole('list', { name: 'Notes' })
    const files = [new File([new Uint8Array([1])], 'page.jpg', { type: 'image/jpeg' })]
    fireEvent.dragOver(screen.getByTestId('app'), { dataTransfer: { files, types: ['Files'] } })
    fireEvent.drop(screen.getByTestId('app'), { dataTransfer: { files, types: ['Files'] } })
    await waitFor(() => expect(readers.readImages).toHaveBeenCalled())
    await waitFor(() => expect(titles()).toContain('Cell Structure'))
  })
})

describe('revise tab', () => {
  it('counts the cards due and opens them', async () => {
    const adapter = memoryAdapter({ 'bio.md': '# Bio\nWhat is osmosis? :: Water moving.\nWhat is a cell? :: The unit of life.\n' })
    adapter.config.set('welcomed', 'true')
    const user = userEvent.setup()
    render(<App adapter={adapter} />)
    const tab = await screen.findByRole('button', { name: 'Revise 2' })
    await user.click(tab)
    expect(screen.getByText('What is osmosis?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    await user.click(screen.getByRole('button', { name: 'Easy · in 3 days' }))
    await waitFor(() => expect(adapter.config.get('reviews')).toContain('"interval":3'))
    expect(screen.getByRole('button', { name: 'Revise 1' })).toBeInTheDocument()
  })
})
