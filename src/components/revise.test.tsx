import { describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReviseView } from './ReviseView'
import { useReviews } from '@/app/useReviews'
import { memoryAdapter } from '@/storage/adapter'
import { parseCards } from '@/domain/cards'
import { schedule, type Grade, type Reviews } from '@/domain/review'

const T = '2026-12-02'
const cards = parseCards('# Bio\nWhat is osmosis? :: Water moving through a membrane.\nWhat is a cell? :: The basic unit of life.\n', 'bio.md')

function Harness({ initial = {} as Reviews, onGrade = vi.fn() }: { initial?: Reviews; onGrade?: (id: string, g: Grade) => void }) {
  return <ReviseView cards={cards} reviews={initial} today={T} titleOf={() => 'Bio'} onGrade={onGrade} onOpen={vi.fn()} />
}

describe('ReviseView', () => {
  it('shows a question, then the answer, then how soon each choice brings it back', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByText('What is osmosis?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bio' })).toBeInTheDocument()
    expect(screen.queryByText('Water moving through a membrane.')).not.toBeInTheDocument()
    await user.keyboard(' ')
    expect(screen.getByText('Water moving through a membrane.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Forgot · tomorrow' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard · tomorrow' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Easy · in 3 days' })).toBeInTheDocument()
  })

  it('grades with the number keys and moves on; forgotten cards come back at the end', async () => {
    const onGrade = vi.fn()
    const user = userEvent.setup()
    render(<Harness onGrade={onGrade} />)
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    await user.keyboard('1')
    expect(onGrade).toHaveBeenLastCalledWith(cards[0].id, 'forgot')
    expect(screen.getByText('What is a cell?')).toBeInTheDocument()
    await user.keyboard(' 3')
    expect(onGrade).toHaveBeenLastCalledWith(cards[1].id, 'easy')
    expect(screen.getByText('What is osmosis?')).toBeInTheDocument()
    await user.keyboard(' 2')
    expect(screen.getByText('Done for today')).toBeInTheDocument()
    expect(screen.getByText(/Reviewed 3/)).toBeInTheDocument()
  })

  it('explains how to get cards when there are none', () => {
    render(<ReviseView cards={[]} reviews={{}} today={T} titleOf={() => ''} onGrade={vi.fn()} onOpen={vi.fn()} />)
    expect(screen.getByText('No flashcards yet')).toBeInTheDocument()
    expect(screen.getByText(/Question :: Answer/)).toBeInTheDocument()
  })

  it('says when the next cards are due when nothing is due today', () => {
    const later = Object.fromEntries(cards.map((c) => [c.id, { ...schedule(undefined, 'easy', '2026-11-30'), first: '2026-11-30' }]))
    render(<Harness initial={later} />)
    expect(screen.getByText('Nothing to revise today')).toBeInTheDocument()
    expect(screen.getByText(/Next cards: tomorrow/)).toBeInTheDocument()
  })
})

describe('useReviews', () => {
  it('remembers grades in Hexnote’s settings', async () => {
    const adapter = memoryAdapter()
    const { result } = renderHook(() => useReviews(adapter))
    await waitFor(() => expect(result.current.ready).toBe(true))
    act(() => result.current.grade('abc', 'easy'))
    expect(result.current.reviews.abc.interval).toBe(3)
    await waitFor(() => expect(JSON.parse(adapter.config.get('reviews') ?? '{}').abc.interval).toBe(3))
  })

  it('loads saved progress and survives a damaged setting', async () => {
    const adapter = memoryAdapter()
    adapter.config.set('reviews', JSON.stringify({ x: { interval: 5, due: T, reps: 2, lapses: 0, first: T } }))
    const { result } = renderHook(() => useReviews(adapter))
    await waitFor(() => expect(result.current.reviews.x?.interval).toBe(5))
    const broken = memoryAdapter()
    broken.config.set('reviews', '{not json')
    const r2 = renderHook(() => useReviews(broken))
    await waitFor(() => expect(r2.result.current.ready).toBe(true))
    expect(r2.result.current.reviews).toEqual({})
  })
})
