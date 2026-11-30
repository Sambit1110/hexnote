import { ArrowUpRight, Link2, Quote, Sparkles } from 'lucide-react'
import type { Related } from '@/domain/links'
import type { Priority } from '@/domain/note'
import { PriorityDot } from './PriorityPicker'

function reasonText(r: Related['reason']): string {
  switch (r.kind) {
    case 'link': return 'Linked'
    case 'mentions': return 'Mentioned here'
    case 'mentioned-by': return 'Mentions this note'
    case 'shared': return `Shares: ${(r.words ?? []).slice(0, 4).join(', ')}`
  }
}

const ICON = { link: Link2, mentions: ArrowUpRight, 'mentioned-by': Quote, shared: Sparkles } as const

export function RelatedPanel({ items, lookup, onOpen }: {
  items: Related[]
  lookup(file: string): { title: string; priority: Priority } | undefined
  onOpen(file: string): void
}) {
  return (
    <aside aria-label="Related" className="flex w-[240px] shrink-0 flex-col border-l border-[var(--rule)] xl:w-[300px]">
      <h2 className="ui flex h-12 shrink-0 items-center border-b border-[var(--rule)] px-4 text-[var(--muted)]">Related</h2>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {items.length === 0 ? (
          <p className="px-3 py-6 text-sm leading-relaxed text-[var(--muted)]">
            No connections yet. Mention another note's title and it links itself.
          </p>
        ) : (
          <ul className="space-y-1">
            {items.map((r) => {
              const n = lookup(r.file)
              if (!n) return null
              const Icon = ICON[r.reason.kind]
              return (
                <li key={r.file}>
                  <button type="button" onClick={() => onOpen(r.file)}
                    className="group flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--surface)]">
                    <Icon className="mt-0.5 size-3.5 shrink-0 text-[var(--color-amber)]" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span data-title className="truncate text-[14px] font-medium">{n.title}</span>
                        <PriorityDot priority={n.priority} />
                      </span>
                      <span className="mt-0.5 block text-[12.5px] text-[var(--muted)]">{reasonText(r.reason)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </aside>
  )
}
