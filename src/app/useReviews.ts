import { useCallback, useEffect, useRef, useState } from 'react'
import { dayOf, schedule, type Grade, type Reviews } from '@/domain/review'
import type { NotesAdapter } from '@/storage/adapter'

const KEY = 'reviews'

function parse(text: string | null): Reviews {
  if (!text) return {}
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Reviews) : {}
  } catch {
    return {}
  }
}

/** Flashcard progress, kept in Hexnote's settings on this computer. */
export function useReviews(adapter: Pick<NotesAdapter, 'getConfig' | 'setConfig'>) {
  const [reviews, setReviews] = useState<Reviews>({})
  const [ready, setReady] = useState(false)
  const current = useRef<Reviews>({})

  useEffect(() => {
    let alive = true
    void adapter.getConfig(KEY).then(
      (t) => { if (alive) { current.current = parse(t); setReviews(current.current); setReady(true) } },
      () => { if (alive) setReady(true) },
    )
    return () => { alive = false }
  }, [adapter])

  const grade = useCallback((id: string, g: Grade) => {
    const next = { ...current.current, [id]: schedule(current.current[id], g, dayOf(new Date())) }
    current.current = next
    setReviews(next)
    void adapter.setConfig(KEY, JSON.stringify(next)).catch(() => {})
  }, [adapter])

  return { reviews, ready, grade }
}
