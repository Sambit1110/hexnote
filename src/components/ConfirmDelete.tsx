import { useEffect, useRef } from 'react'

export function ConfirmDelete({ title, onCancel, onConfirm }: { title: string; onCancel(): void; onConfirm(): void }) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancelRef.current?.focus() }, [])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel() }}>
      <div role="dialog" aria-modal="true" aria-label="Delete this note?" className="w-full max-w-sm rounded-2xl border border-[var(--rule)] bg-[var(--bg)] p-6 shadow-2xl">
        <h2 className="font-display text-2xl">Delete this note?</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          “{title}” moves to the Trash. You can restore it from there.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className="ui rounded-full px-4 py-2.5 hover:bg-[var(--surface)]">Cancel</button>
          <button type="button" onClick={onConfirm} className="ui rounded-full bg-[var(--fg)] px-4 py-2.5 text-[var(--bg)] hover:opacity-90">Move to Trash</button>
        </div>
      </div>
    </div>
  )
}
