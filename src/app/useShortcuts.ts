import { useEffect, useRef } from 'react'
import type { Priority } from '@/domain/note'

export interface ShortcutHandlers {
  newNote(): void
  search(): void
  map(): void
  priority(p: Priority): void
  settings(): void
  escape(): void
}

const PRIORITY_KEYS: Record<string, Priority> = { '1': 'high', '2': 'medium', '3': 'low', '0': null }

/** ⌘/Ctrl + N, K, M, 1/2/3/0 and comma, plus Esc. They work while typing in the editor, too. */
export function useShortcuts(h: ShortcutHandlers) {
  const ref = useRef(h)
  ref.current = h
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { ref.current.escape(); return }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'n') { e.preventDefault(); ref.current.newNote() }
      else if (k === 'k') { e.preventDefault(); ref.current.search() }
      else if (k === 'm') { e.preventDefault(); ref.current.map() }
      else if (k === ',') { e.preventDefault(); ref.current.settings() }
      else if (k in PRIORITY_KEYS && !e.shiftKey) { e.preventDefault(); ref.current.priority(PRIORITY_KEYS[k]) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
