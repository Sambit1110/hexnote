import type { NotesAdapter } from './adapter'

/**
 * Debounced, per-file saving. Writes run one after another, and flush() waits for any write
 * already under way, so quitting never cuts a write in half (the pattern Hexflow ships).
 */
export function createSaver(
  a: NotesAdapter,
  delayMs = 500,
  onSaved?: (name: string, mtime: number) => void,
  onError?: (name: string, err: unknown) => void,
) {
  const pending = new Map<string, string>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let inflight: Promise<void> = Promise.resolve()

  const writeOne = (name: string): Promise<void> => {
    const t = timers.get(name)
    if (t) { clearTimeout(t); timers.delete(name) }
    inflight = inflight.then(async () => {
      const text = pending.get(name)
      if (text === undefined) return
      pending.delete(name)
      try {
        const mtime = await a.write(name, text)
        onSaved?.(name, mtime)
      } catch (err) {
        // keep the text so the next save or flush retries it, and tell the app
        if (!pending.has(name)) pending.set(name, text)
        onError?.(name, err)
      }
    })
    return inflight
  }

  return {
    save(name: string, text: string) {
      pending.set(name, text)
      const t = timers.get(name)
      if (t) clearTimeout(t)
      timers.set(name, setTimeout(() => { void writeOne(name) }, delayMs))
    },
    pending(name: string) {
      return pending.has(name)
    },
    /** Drop a queued save (the note was renamed or deleted). */
    cancel(name: string) {
      const t = timers.get(name)
      if (t) { clearTimeout(t); timers.delete(name) }
      pending.delete(name)
    },
    async flush() {
      for (const name of [...pending.keys()]) void writeOne(name)
      await inflight
    },
  }
}

export type Saver = ReturnType<typeof createSaver>
