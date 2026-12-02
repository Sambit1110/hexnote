import { describe, expect, it } from 'vitest'
import { addDays, dayOf, queue, schedule, whenLabel, type ReviewState } from './review'
import type { NoteCard } from './cards'

const T = '2026-12-02'
const st = (interval: number, extra: Partial<ReviewState> = {}): ReviewState => ({ interval, due: T, reps: 3, lapses: 0, first: '2026-11-01', ...extra })

describe('schedule', () => {
  it('new cards: Easy in 3 days, Hard tomorrow, Forgot tomorrow', () => {
    expect(schedule(undefined, 'easy', T)).toEqual({ interval: 3, due: '2026-12-05', reps: 1, lapses: 0, first: T })
    expect(schedule(undefined, 'hard', T)).toMatchObject({ interval: 1, due: '2026-12-03' })
    expect(schedule(undefined, 'forgot', T)).toMatchObject({ interval: 1, due: '2026-12-03', lapses: 1 })
  })

  it('grows the gap for cards you know and resets it when forgotten', () => {
    expect(schedule(st(10), 'easy', T)).toMatchObject({ interval: 25, due: '2026-12-27', reps: 4, first: '2026-11-01' })
    expect(schedule(st(10), 'hard', T)).toMatchObject({ interval: 12 })
    expect(schedule(st(1), 'hard', T)).toMatchObject({ interval: 1 })
    expect(schedule(st(1), 'easy', T)).toMatchObject({ interval: 3 })
    expect(schedule(st(10), 'forgot', T)).toMatchObject({ interval: 1, due: '2026-12-03', lapses: 1 })
  })

  it('never waits more than 90 days', () => {
    expect(schedule(st(60), 'easy', T).interval).toBe(90)
  })
})

describe('days', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02')
  })
  it('uses the local date', () => {
    expect(dayOf(new Date(2026, 11, 2, 23, 30))).toBe('2026-12-02')
  })
})

describe('queue', () => {
  const card = (q: string): NoteCard => ({ id: q, question: q, answer: 'a', file: 'n.md', line: 0 })

  it('puts due cards first (oldest first), then new cards up to the daily limit', () => {
    const cards = ['n1', 'd2', 'n2', 'future', 'd1', 'n3'].map(card)
    const reviews = {
      d1: st(5, { due: '2026-11-20' }),
      d2: st(5, { due: '2026-12-01' }),
      future: st(5, { due: '2026-12-09' }),
    }
    expect(queue(cards, reviews, T, 2).map((c) => c.id)).toEqual(['d1', 'd2', 'n1', 'n2'])
  })

  it('counts new cards already started today against the limit', () => {
    const cards = ['seen', 'n1', 'n2'].map(card)
    const reviews = { seen: st(1, { first: T, due: '2026-12-03' }) }
    expect(queue(cards, reviews, T, 2).map((c) => c.id)).toEqual(['n1'])
  })

  it('defaults to 20 new cards a day', () => {
    const cards = Array.from({ length: 30 }, (_, i) => card(`c${i}`))
    expect(queue(cards, {}, T)).toHaveLength(20)
  })
})

describe('whenLabel', () => {
  it('says when a card comes back', () => {
    expect(whenLabel(1)).toBe('tomorrow')
    expect(whenLabel(3)).toBe('in 3 days')
    expect(whenLabel(21)).toBe('in 3 weeks')
  })
})
