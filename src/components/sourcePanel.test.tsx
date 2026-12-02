import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SourcePanel, bestMatch, quoteBefore } from './SourcePanel'
import { sourceLinks } from '@/domain/chapterNote'
import { Editor } from './Editor'

const ID = '3f9a0c1e5b7d2a46'

describe('bestMatch', () => {
  const page = [
    { text: '5.2 Plasma membrane' },
    { text: 'Osmosis is the movement of water molecules through a' },
    { text: 'selectively permeable membrane. Diffusion is different.' },
  ]
  it('finds the line a note bullet was copied from', () => {
    expect(bestMatch(page, 'Osmosis is the movement of water molecules through a selectively permeable membrane.')).toBe(1)
    expect(bestMatch([{ text: 'so that' }, { text: 'v = u + at' }], 'Formula: v = u + at')).toBe(1)
  })
  it('gives up when nothing on the page matches', () => {
    expect(bestMatch(page, 'Photosynthesis happens in chloroplasts of green plants.')).toBe(-1)
  })
})

describe('quoteBefore', () => {
  it('takes the bullet text before a page link, without Markdown', () => {
    const body = `## Topic\n- **Osmosis** is the movement of water. [p. 3](src:${ID}.pdf#3)\n- Formula: \`v = u + at\` [p. 4](src:${ID}.pdf#4)`
    const [a, b] = sourceLinks(body)
    expect(quoteBefore(body, a)).toBe('Osmosis is the movement of water.')
    expect(quoteBefore(body, b)).toBe('v = u + at')
  })
})

describe('SourcePanel', () => {
  it('says when the original file is gone, and moves between pages', async () => {
    const onPage = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<SourcePanel target={`${ID}.pdf`} name="Chapter 5.pdf" page={3} quote="Osmosis" load={async () => null} onPage={onPage} onClose={onClose} />)
    expect(screen.getByRole('complementary', { name: 'Original page' })).toBeInTheDocument()
    expect(screen.getByText('Chapter 5.pdf · page 3')).toBeInTheDocument()
    expect(await screen.findByText('The original file isn’t in .sources any more.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous page' }))
    expect(onPage).toHaveBeenLastCalledWith(2)
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(onPage).toHaveBeenLastCalledWith(4)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('has no previous page before page 1', () => {
    render(<SourcePanel target={`${ID}.pdf`} page={1} quote="" load={async () => null} onPage={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
  })
})

describe('Editor page links', () => {
  it('marks page links so ⌘-click can open them', () => {
    const body = `- A line. [p. 3](src:${ID}.pdf#3)`
    const { container } = render(<Editor value={body} onChange={vi.fn()} mentions={[]} sources={sourceLinks(body)} onOpen={vi.fn()} onSource={vi.fn()} />)
    const mark = container.querySelector('[data-src]')
    expect(mark?.getAttribute('data-src')).toBe(`${ID}.pdf`)
    expect(mark?.getAttribute('data-page')).toBe('3')
  })
})
