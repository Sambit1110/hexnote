import { useEffect, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'
import type { PickedFile } from '@/chapter/importChapter'
import type { ReadOptions } from '@/chapter/readPdf'

const ACCEPT = '.pdf,application/pdf,image/png,image/jpeg,image/webp'

async function pick(files: File[]): Promise<PickedFile[]> {
  return Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))
}

type State = { step: 'idle' } | { step: 'reading'; done: number; total: number } | { step: 'error'; message: string }

/** Pick or drop a chapter; Hexnote reads it and the new note opens. */
export function ChapterDialog({ initial, onImport, onClose }: {
  initial?: File[]
  onImport(files: PickedFile[], opts: ReadOptions): Promise<void>
  onClose(): void
}) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const [over, setOver] = useState(false)
  const ctl = useRef<AbortController | null>(null)
  const started = useRef(false)

  const start = async (files: File[]) => {
    if (!files.length) return
    const c = new AbortController()
    ctl.current = c
    setState({ step: 'reading', done: 0, total: 0 })
    try {
      await onImport(await pick(files), {
        signal: c.signal,
        progress: (done, total) => { if (!c.signal.aborted) setState({ step: 'reading', done, total }) },
      })
      onClose()
    } catch (e) {
      if (c.signal.aborted) return
      setState({ step: 'error', message: String((e as Error)?.message ?? e) })
    }
  }

  useEffect(() => {
    if (initial?.length && !started.current) {
      started.current = true
      void start(initial)
    }
    // run once, for files dropped on the window
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cancel = () => {
    ctl.current?.abort()
    onClose()
  }

  const reading = state.step === 'reading'
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !reading) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label="Notes from a chapter" className="w-full max-w-md rounded-2xl border border-[var(--rule)] bg-[var(--bg)] p-6 shadow-2xl"
        onKeyDown={(e) => { if (e.key === 'Escape') cancel() }}>
        <h2 className="font-display text-2xl">Notes from a chapter</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          Hexnote copies the headings, definitions, formulas, lists and key terms into a new note, with flashcards. Everything stays on this computer.
        </p>

        {reading ? (
          <div className="mt-6" aria-live="polite">
            <p className="text-sm">{state.total ? `Reading page ${state.done} of ${state.total}` : 'Reading…'}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface)]">
              <div className="h-full rounded-full bg-[var(--color-amber)] transition-[width]" style={{ width: `${state.total ? Math.round((state.done / state.total) * 100) : 6}%` }} />
            </div>
          </div>
        ) : (
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); void start([...e.dataTransfer.files]) }}
            className={`mt-6 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition-colors ${over ? 'border-[var(--color-amber)] bg-[var(--surface)]' : 'border-[var(--rule)] hover:bg-[var(--surface)]'}`}>
            <BookOpen className="size-6 text-[var(--muted)]" aria-hidden />
            <span className="text-sm font-medium">Drop a chapter PDF or photos of pages</span>
            <span className="ui rounded-full border border-[var(--rule)] px-3 py-1.5">Choose file</span>
            <input type="file" accept={ACCEPT} multiple aria-label="Choose file" className="sr-only"
              onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void start(fs) }} />
          </label>
        )}

        {state.step === 'error' && (
          <p role="alert" className="mt-4 rounded-lg bg-[color-mix(in_srgb,var(--color-prio-high)_14%,var(--bg))] px-3 py-2 text-sm">{state.message}</p>
        )}

        <p className="mt-4 text-xs text-[var(--muted)]">Works best with printed textbook chapters in English. Handwriting isn’t read.</p>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={cancel} className="ui rounded-full px-4 py-2.5 hover:bg-[var(--surface)]">{reading ? 'Cancel' : 'Close'}</button>
        </div>
      </div>
    </div>
  )
}
