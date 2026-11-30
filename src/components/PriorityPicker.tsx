import type { Priority } from '@/domain/note'

export const PRIORITY_LABEL: Record<'high' | 'medium' | 'low', string> = { high: 'High', medium: 'Medium', low: 'Low' }

export function PriorityDot({ priority, className = '' }: { priority: Priority; className?: string }) {
  if (!priority) return null
  return (
    <span role="img" aria-label={`${PRIORITY_LABEL[priority]} priority`} title={`${PRIORITY_LABEL[priority]} priority`}
      className={`inline-block size-2 shrink-0 rounded-full ${className}`}
      style={{ background: `var(--color-prio-${priority})` }} />
  )
}

const OPTIONS: { value: Priority; label: string; key: string }[] = [
  { value: 'high', label: 'High', key: '1' },
  { value: 'medium', label: 'Medium', key: '2' },
  { value: 'low', label: 'Low', key: '3' },
  { value: null, label: 'None', key: '0' },
]

export function PriorityPicker({ value, onChange }: { value: Priority; onChange(p: Priority): void }) {
  return (
    <div role="radiogroup" aria-label="Priority" className="flex items-center gap-0.5 rounded-full border border-[var(--rule)] p-0.5">
      {OPTIONS.map((o) => {
        const on = value === o.value
        return (
          <button key={o.label} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} title={`${o.label} (⌘${o.key})`}
            className={`ui flex items-center gap-1.5 rounded-full px-2.5 py-1.5 transition-colors ${on ? 'bg-[var(--fg)] text-[var(--bg)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'}`}>
            {o.value && <span aria-hidden className="size-1.5 rounded-full" style={{ background: `var(--color-prio-${o.value})` }} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
