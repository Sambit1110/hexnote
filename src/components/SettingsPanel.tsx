import { FolderOpen, X } from 'lucide-react'

export type Theme = 'system' | 'light' | 'dark'

const SHORTCUTS: [string, string][] = [
  ['⌘ N', 'New note'],
  ['⌘ K', 'Search'],
  ['⌘ M', 'Map'],
  ['⌘ 1 / 2 / 3', 'High, medium, low priority'],
  ['⌘ 0', 'Clear priority'],
  ['[[', 'Link to a note'],
  ['⌘ click', 'Open a linked note'],
  ['⌘ ,', 'Settings'],
  ['Esc', 'Close'],
]

const fileManager = () => {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /Windows/i.test(ua) ? 'Explorer' : /Mac|darwin/i.test(ua) ? 'Finder' : 'file manager'
}

export function SettingsPanel({ folder, theme, onTheme, onReveal, onChangeFolder, onClose }: {
  folder: string
  theme: Theme
  onTheme(t: Theme): void
  onReveal(): void
  onChangeFolder(): void
  onClose(): void
}) {
  const isMac = typeof navigator !== 'undefined' && /Mac|darwin/i.test(navigator.userAgent)
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label="Settings" className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--bg)] shadow-2xl">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--rule)] px-6">
          <h2 className="font-display text-2xl">Settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="grid size-8 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]">
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 space-y-8 overflow-y-auto px-6 py-6">
          <section>
            <h3 className="ui mb-3 text-[var(--muted)]">Notes folder</h3>
            <div className="rounded-xl border border-[var(--rule)] p-4">
              <p className="flex items-start gap-2 break-all text-sm"><FolderOpen className="mt-0.5 size-4 shrink-0 text-[var(--color-amber)]" aria-hidden />{folder}</p>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={onReveal} className="ui rounded-full border border-[var(--rule)] px-3 py-2 hover:border-[var(--fg)]">Show in {fileManager()}</button>
                <button type="button" onClick={onChangeFolder} className="ui rounded-full border border-[var(--rule)] px-3 py-2 hover:border-[var(--fg)]">Change folder…</button>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">Each note is a plain Markdown file here, so any other app can open it too.</p>
            </div>
          </section>

          <section>
            <h3 className="ui mb-3 text-[var(--muted)]">Appearance</h3>
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-full border border-[var(--rule)] p-1">
              {(['system', 'light', 'dark'] as Theme[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => onTheme(t)}
                  className={`ui rounded-full py-2 ${theme === t ? 'bg-[var(--fg)] text-[var(--bg)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'}`}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="ui mb-3 text-[var(--muted)]">Shortcuts</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              {SHORTCUTS.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt><kbd className="rounded border border-[var(--rule)] px-1.5 py-0.5 font-sans text-xs">{isMac ? k : k.replace(/⌘/g, 'Ctrl')}</kbd></dt>
                  <dd className="text-[var(--muted)]">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <p className="text-xs leading-relaxed text-[var(--muted)]">Hexnote 0.1.0 by Hextrove. It never connects to the internet; your notes stay on this computer.</p>
        </div>
      </div>
    </div>
  )
}
