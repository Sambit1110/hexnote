import { BookOpen, Plus, Search } from 'lucide-react'
import type { Item } from '@/app/useHexnote'
import { ago, preview, type Filter } from '@/domain/order'
import { PriorityDot } from './PriorityPicker'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

export function Sidebar({ notes, selectedId, filter, onFilter, onSelect, onNew, onChapter, onSearch }: {
  notes: Item[]
  selectedId: string | null
  filter: Filter
  onFilter(f: Filter): void
  onSelect(id: string): void
  onNew(): void
  /** Opens "Notes from a chapter". */
  onChapter?(): void
  onSearch(): void
}) {
  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-[var(--rule)] xl:w-[260px]">
      <div className="px-3 pt-3">
        <button type="button" onClick={onSearch}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-[var(--rule)] bg-[var(--surface)] px-3 text-sm text-[var(--muted)] hover:border-[var(--muted)]">
          <Search className="size-3.5" aria-hidden />
          <span className="flex-1 text-left">Search</span>
          <kbd className="ui text-[10px]">⌘K</kbd>
        </button>
        <div role="radiogroup" aria-label="Filter by priority" className="mt-3 flex gap-1">
          {FILTERS.map((f) => {
            const on = filter === f.value
            return (
              <button key={f.value} type="button" role="radio" aria-checked={on} onClick={() => onFilter(f.value)}
                className={`ui flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${on ? 'bg-[var(--fg)] text-[var(--bg)]' : 'text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]'}`}>
                {f.value !== 'all' && <span aria-hidden className="size-1.5 rounded-full" style={{ background: `var(--color-prio-${f.value})` }} />}
                {f.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {notes.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-[var(--muted)]">
            {filter === 'all' ? 'No notes yet. Press ⌘N to write your first one.' : 'No notes with this priority.'}
          </p>
        ) : (
          <ul aria-label="Notes" className="space-y-0.5">
            {notes.map((n) => {
              const on = n.id === selectedId
              const text = preview(n.body)
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => onSelect(n.id)} aria-current={on ? 'true' : undefined}
                    className={`block w-full rounded-lg px-3 py-2.5 text-left transition-colors ${on ? 'bg-[var(--surface)] shadow-[inset_2px_0_0_var(--color-amber)]' : 'hover:bg-[var(--surface)]'}`}>
                    <span className="flex items-center gap-2">
                      <span data-title className="min-w-0 flex-1 truncate text-[14px] font-medium">{n.title}</span>
                      <PriorityDot priority={n.priority} className="order-first" />
                    </span>
                    {text && <span className="mt-0.5 block truncate text-[13px] text-[var(--muted)]">{text}</span>}
                    <span className="ui mt-1 block text-[10px] text-[var(--muted)]">{ago(n.mtime)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-[var(--rule)] p-2">
        <button type="button" onClick={onNew}
          className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-sm hover:bg-[var(--surface)]">
          <Plus className="size-4" aria-hidden />
          <span className="flex-1 text-left">New note</span>
          <kbd className="ui text-[10px] text-[var(--muted)]">⌘N</kbd>
        </button>
        {onChapter && (
          <button type="button" onClick={onChapter}
            className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-sm hover:bg-[var(--surface)]">
            <BookOpen className="size-4" aria-hidden />
            <span className="flex-1 text-left">From a chapter</span>
          </button>
        )}
      </div>
    </aside>
  )
}
