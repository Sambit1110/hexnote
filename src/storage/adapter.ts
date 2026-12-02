export interface FileEntry {
  name: string
  text: string
  /** Last modified, ms since epoch. */
  mtime: number
}

/** Everything the app needs from the notes folder. The desktop app talks to Rust; tests use memory. */
export interface NotesAdapter {
  /** All `.md` files; files that couldn't be read as text are named in `skipped` and left untouched. */
  list(): Promise<{ files: FileEntry[]; skipped: string[] }>
  /** Atomic write. Resolves with the new modified time. */
  write(name: string, text: string): Promise<number>
  rename(from: string, to: string): Promise<void>
  /** Moves the file to the system Trash. */
  trash(name: string): Promise<void>
  folder(): Promise<string>
  /** Opens a folder picker; resolves with the new folder, or null if cancelled. */
  pickFolder(): Promise<string | null>
  reveal(): Promise<void>
  getConfig(key: string): Promise<string | null>
  setConfig(key: string, value: string): Promise<void>
  /** Keeps a copy of an imported chapter in the notes folder's hidden `.sources` folder. */
  saveSource(name: string, bytes: Uint8Array): Promise<void>
  /** The copy's bytes, or null when it's not there any more. */
  readSource(name: string): Promise<Uint8Array | null>
}

export type MemoryAdapter = NotesAdapter & {
  files: Map<string, { text: string; mtime: number }>
  trashed: string[]
  config: Map<string, string>
  sources: Map<string, Uint8Array>
}

export function memoryAdapter(initial: Record<string, string> = {}, opts: { skipped?: string[] } = {}): MemoryAdapter {
  // real-looking timestamps (so "edited 2 min ago" reads right), always increasing
  const base = Date.now()
  let clock = 1
  const tick = () => base + clock++
  const files = new Map(Object.entries(initial).map(([name, text]) => [name, { text, mtime: tick() }]))
  const trashed: string[] = []
  const config = new Map<string, string>()
  const sources = new Map<string, Uint8Array>()
  return {
    files,
    trashed,
    config,
    sources,
    async list() {
      const out = [...files].map(([name, f]) => ({ name, text: f.text, mtime: f.mtime }))
      out.sort((a, b) => (a.name < b.name ? -1 : 1))
      return { files: out, skipped: opts.skipped ?? [] }
    },
    async write(name, text) {
      const mtime = tick()
      files.set(name, { text, mtime })
      return mtime
    },
    async rename(from, to) {
      const f = files.get(from)
      if (!f) throw new Error(`No such note: ${from}`)
      if (files.has(to)) throw new Error(`Already exists: ${to}`)
      files.delete(from)
      files.set(to, f)
    },
    async trash(name) {
      files.delete(name)
      trashed.push(name)
    },
    async folder() { return '/Users/you/Documents/Hexnote' },
    async pickFolder() { return null },
    async reveal() {},
    async getConfig(key) { return config.get(key) ?? null },
    async setConfig(key, value) { config.set(key, value) },
    async saveSource(name, bytes) { sources.set(name, bytes.slice()) },
    async readSource(name) { return sources.get(name)?.slice() ?? null },
  }
}

export interface OpenNote {
  name: string
  title: string
  text: string
  /** Typed changes not yet written to disk. */
  dirty: boolean
  /** Modified time of the version this note was loaded from or last saved as. */
  mtime: number
}

/**
 * Someone changed the notes folder outside Hexnote. What do we do with the note that's open?
 * Unsaved edits always win; the outside version is kept beside it as "Title (conflict).md".
 */
export function reconcile(open: OpenNote, disk: FileEntry | undefined): { action: 'keep' | 'reload' | 'conflict'; conflictName?: string } {
  if (!disk || disk.mtime <= open.mtime) return { action: 'keep' }
  if (!open.dirty) return { action: 'reload' }
  // same rules as the Rust side: no path characters, no leading dot, no ".."
  const safe = open.title.replace(/[/\\:*?"<>|]/g, '-').replace(/\.{2,}/g, '.').replace(/^\.+/, '').trim() || 'Untitled'
  return { action: 'conflict', conflictName: `${safe} (conflict).md` }
}
