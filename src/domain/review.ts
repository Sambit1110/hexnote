import type { NoteCard } from './cards'

export type Grade = 'forgot' | 'hard' | 'easy'

export interface ReviewState {
  /** Days until the card comes back. */
  interval: number
  /** YYYY-MM-DD, local. */
  due: string
  reps: number
  lapses: number
  /** The day the card was first reviewed. */
  first: string
}

export type Reviews = Record<string, ReviewState>

export const MAX_INTERVAL = 90
export const NEW_PER_DAY = 20

const pad = (n: number) => String(n).padStart(2, '0')

export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return dayOf(new Date(y, m - 1, d + n))
}

/** When a card comes back after this answer. */
export function schedule(prev: ReviewState | undefined, grade: Grade, today: string): ReviewState {
  let interval: number
  if (grade === 'forgot') interval = 1
  else if (!prev) interval = grade === 'easy' ? 3 : 1
  else if (grade === 'hard') interval = Math.max(1, Math.round(prev.interval * 1.2))
  else interval = Math.max(prev.interval + 1, Math.round(prev.interval * 2.5))
  interval = Math.min(MAX_INTERVAL, interval)
  return {
    interval,
    due: addDays(today, interval),
    reps: (prev?.reps ?? 0) + 1,
    lapses: (prev?.lapses ?? 0) + (grade === 'forgot' ? 1 : 0),
    first: prev?.first ?? today,
  }
}

/** Today's cards: ones you've seen that are due (oldest first), then a few new ones in the order given. */
export function queue(cards: NoteCard[], reviews: Reviews, today: string, newLimit = NEW_PER_DAY): NoteCard[] {
  const seen = new Set<string>()
  const due: NoteCard[] = []
  const fresh: NoteCard[] = []
  for (const c of cards) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    const s = reviews[c.id]
    if (!s) fresh.push(c)
    else if (s.due <= today) due.push(c)
  }
  due.sort((a, b) => (reviews[a.id].due < reviews[b.id].due ? -1 : reviews[a.id].due > reviews[b.id].due ? 1 : 0))
  const startedToday = Object.values(reviews).filter((s) => s.first === today).length
  return [...due, ...fresh.slice(0, Math.max(0, newLimit - startedToday))]
}

export function whenLabel(interval: number): string {
  if (interval <= 1) return 'tomorrow'
  if (interval < 14) return `in ${interval} days`
  return `in ${Math.round(interval / 7)} weeks`
}
