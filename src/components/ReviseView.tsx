import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoteCard } from '@/domain/cards'
import { queue, schedule, whenLabel, type Grade, type Reviews } from '@/domain/review'

const GRADES: { grade: Grade; label: string; key: string }[] = [
  { grade: 'forgot', label: 'Forgot', key: '1' },
  { grade: 'hard', label: 'Hard', key: '2' },
  { grade: 'easy', label: 'Easy', key: '3' },
]

function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number)
  const [yb, mb, db] = b.split('-').map(Number)
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000)
}

function nextDue(cards: NoteCard[], reviews: Reviews, today: string): string | null {
  let best: string | null = null
  for (const c of cards) {
    const d = reviews[c.id]?.due
    if (d && d > today && (!best || d < best)) best = d
  }
  return best ? whenLabel(daysBetween(today, best)) : null
}

/** Today's flashcards, one at a time. The list is fixed when the screen opens. */
export function ReviseView({ cards, reviews, today, titleOf, onGrade, onOpen }: {
  cards: NoteCard[]
  reviews: Reviews
  today: string
  titleOf(file: string): string
  onGrade(id: string, g: Grade): void
  onOpen(file: string): void
}) {
  const [session, setSession] = useState<NoteCard[]>(() => queue(cards, reviews, today))
  const [pos, setPos] = useState(0)
  const [shown, setShown] = useState(false)
  const reviewed = useRef(0)
  const card = session[pos] as NoteCard | undefined

  const choices = useMemo(() => (card ? GRADES.map((g) => ({ ...g, when: whenLabel(schedule(reviews[card.id], g.grade, today).interval) })) : []), [card, reviews, today])

  const grade = (g: Grade) => {
    if (!card) return
    onGrade(card.id, g)
    reviewed.current += 1
    if (g === 'forgot') setSession((s) => [...s, card])
    setPos((p) => p + 1)
    setShown(false)
  }

  const keys = useRef({ grade, card, shown })
  keys.current = { grade, card, shown }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey || !keys.current.card) return
      if (!keys.current.shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setShown(true)
      } else if (keys.current.shown) {
        const g = GRADES.find((x) => x.key === e.key)
        if (g) { e.preventDefault(); keys.current.grade(g.grade) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!card) {
    const next = nextDue(cards, reviews, today)
    const title = !cards.length ? 'No flashcards yet' : reviewed.current ? 'Done for today' : 'Nothing to revise today'
    return (
      <div className="grid flex-1 place-items-center p-10 text-center">
        <div className="max-w-md">
          <p className="font-display text-3xl">{title}</p>
          {!cards.length ? (
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Make notes from a chapter, or write a card on its own line in any note, like this: <code className="rounded bg-[var(--surface)] px-1.5 py-0.5">Question :: Answer</code>
            </p>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">
              {reviewed.current ? `Reviewed ${reviewed.current}. ` : ''}{next ? `Next cards: ${next}.` : ''}
            </p>
          )}
        </div>
      </div>
    )
  }

  const left = session.length - pos
  return (
    <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-10">
      <p className="ui text-[var(--muted)]">{left === 1 ? '1 card left' : `${left} cards left`}</p>
      <div className="mt-6 w-full max-w-xl rounded-2xl border border-[var(--rule)] bg-[var(--surface)] p-8">
        <button type="button" onClick={() => onOpen(card.file)} className="ui text-[var(--muted)] hover:text-[var(--fg)]">{titleOf(card.file)}</button>
        <p className="mt-4 font-display text-[1.6rem] leading-snug text-balance">{card.question}</p>
        {shown && (
          <p className="mt-6 border-t border-[var(--rule)] pt-6 text-[17px] leading-relaxed">{card.answer}</p>
        )}
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {!shown ? (
          <button type="button" onClick={() => setShown(true)} className="ui rounded-full bg-[var(--fg)] px-5 py-2.5 text-[var(--bg)] hover:opacity-90">
            Show answer
          </button>
        ) : choices.map((c) => (
          <button key={c.grade} type="button" onClick={() => grade(c.grade)} title={`Press ${c.key}`}
            className={`ui rounded-full border px-4 py-2.5 ${c.grade === 'forgot' ? 'border-[var(--color-prio-high)]' : 'border-[var(--rule)]'} hover:bg-[var(--surface)]`}>
            {`${c.label} `}<span className="text-[var(--muted)]">· {c.when}</span>
          </button>
        ))}
      </div>
      <p className="ui mt-4 text-[var(--muted)]">{shown ? 'Keys: 1 Forgot, 2 Hard, 3 Easy' : 'Space shows the answer'}</p>
    </div>
  )
}
