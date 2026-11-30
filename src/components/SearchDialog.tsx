import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { Note } from '@/domain/note'
import { search } from '@/domain/search'
import { PriorityDot } from './PriorityPicker'

export function SearchDialog({ notes, onOpen, onClose }: { notes: Note[]; onOpen(file: string): void; onClose(): void }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const results = useMemo(() => search(notes, q), [notes, q])
  const priority = useMemo(() => new Map(notes.map((n) => [n.file, n.priority])), [notes])

  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { setActive(0) }, [q])

  const choose = (i: number) => {
    const r = results[i]
    if (r) { onOpen(r.file); onClose() }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/30 px-6 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label="Search notes" className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--bg)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--rule)] px-4">
          <Search className="size-4 text-[var(--muted)]" aria-hidden />
          <input
            ref={input} value={q} onChange={(e) => setQ(e.target.value)}
            role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            placeholder="Search notes…" aria-label="Search notes"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
              else if (e.key === 'Enter') { e.preventDefault(); choose(active) }
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[var(--muted)]"
          />
          <kbd className="ui text-[10px] text-[var(--muted)]">Esc</kbd>
        </div>
        {results.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[var(--muted)]">No notes match “{q}”.</p>
        ) : (
          <ul id={listId} role="listbox" aria-label="Results" className="min-h-0 overflow-y-auto p-2">
            {results.map((r, i) => (
              <li key={r.file} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(i) }}
                className={`cursor-pointer rounded-lg px-3 py-2.5 ${i === active ? 'bg-[var(--surface)]' : ''}`}>
                <span className="flex items-center gap-2">
                  <span data-title className="truncate text-[14px] font-medium">{r.title}</span>
                  <PriorityDot priority={priority.get(r.file) ?? null} />
                </span>
                {r.snippet && <span className="mt-0.5 block truncate text-[13px] text-[var(--muted)]">{r.snippet}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
