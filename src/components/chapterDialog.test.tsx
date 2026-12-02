import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChapterDialog } from './ChapterDialog'
import type { ReadOptions } from '@/chapter/readPdf'
import type { PickedFile } from '@/chapter/importChapter'

const file = (name: string, type: string) => new File([new Uint8Array([1, 2, 3])], name, { type })

describe('ChapterDialog', () => {
  it('lets you choose a PDF or photos', () => {
    render(<ChapterDialog onImport={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Notes from a chapter' })).toBeInTheDocument()
    const input = screen.getByLabelText('Choose file') as HTMLInputElement
    expect(input.accept).toBe('.pdf,application/pdf,image/png,image/jpeg,image/webp')
    expect(input.multiple).toBe(true)
  })

  it('reads the chosen file, shows progress, and can be cancelled', async () => {
    let seen: { files: PickedFile[]; opts: ReadOptions } | null = null
    const onImport = vi.fn((files: PickedFile[], opts: ReadOptions) => {
      seen = { files, opts }
      opts.progress?.(3, 14)
      return new Promise<void>((_, reject) => opts.signal?.addEventListener('abort', () => reject(new Error('Cancelled'))))
    })
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<ChapterDialog onImport={onImport} onClose={onClose} />)
    await user.upload(screen.getByLabelText('Choose file'), file('Chapter 5.pdf', 'application/pdf'))
    expect(await screen.findByText('Reading page 3 of 14')).toBeInTheDocument()
    expect(seen!.files[0]).toEqual({ name: 'Chapter 5.pdf', bytes: new Uint8Array([1, 2, 3]) })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(seen!.opts.signal?.aborted).toBe(true)
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('starts straight away with dropped files and closes when done', async () => {
    const onImport = vi.fn(async (_files: PickedFile[], _opts: ReadOptions) => {})
    const onClose = vi.fn()
    render(<ChapterDialog initial={[file('a.jpg', 'image/jpeg'), file('b.jpg', 'image/jpeg')]} onImport={onImport} onClose={onClose} />)
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onImport.mock.calls[0][0].map((f: PickedFile) => f.name)).toEqual(['a.jpg', 'b.jpg'])
  })

  it('shows what went wrong and lets you try another file', async () => {
    const onImport = vi.fn(async () => { throw new Error('Hexnote couldn’t read any text in this file.') })
    const user = userEvent.setup()
    render(<ChapterDialog onImport={onImport} onClose={vi.fn()} />)
    await user.upload(screen.getByLabelText('Choose file'), file('x.pdf', 'application/pdf'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Hexnote couldn’t read any text in this file.')
    expect(screen.getByLabelText('Choose file')).toBeInTheDocument()
  })
})
