import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Settings as SettingsIcon, Trash2 } from 'lucide-react'
import { useHexnote } from '@/app/useHexnote'
import { useShortcuts } from '@/app/useShortcuts'
import { isTauri } from '@/app/native'
import { ago } from '@/domain/order'
import { memoryAdapter, type NotesAdapter } from '@/storage/adapter'
import { tauriAdapter } from '@/storage/tauriAdapter'
import { Sidebar } from '@/components/Sidebar'
import { Editor } from '@/components/Editor'
import { linkAutocomplete } from '@/components/linkAutocomplete'
import { RelatedPanel } from '@/components/RelatedPanel'
import { SourcePanel, quoteBefore } from '@/components/SourcePanel'
import { sourceLinks } from '@/domain/chapterNote'
import { SearchDialog } from '@/components/SearchDialog'
import { graph, related } from '@/domain/links'
import { MapView } from '@/components/MapView'
import { SettingsPanel, type Theme } from '@/components/SettingsPanel'
import { PriorityPicker } from '@/components/PriorityPicker'
import { ConfirmDelete } from '@/components/ConfirmDelete'
import { ChapterDialog } from '@/components/ChapterDialog'
import { importChapter, type ImportDeps } from '@/chapter/importChapter'
import { readImages, readPdf } from '@/chapter/readPdf'
import { ReviseView } from '@/components/ReviseView'
import { useReviews } from '@/app/useReviews'
import { parseCards } from '@/domain/cards'
import { dayOf, queue } from '@/domain/review'

export type Overlay = 'search' | 'settings' | 'delete' | 'chapter' | null
export type View = 'notes' | 'map' | 'revise'

export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2.5 L27.7 9.25 V22.75 L16 29.5 L4.3 22.75 V9.25 Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M10.5 12.5h11M10.5 16h11M10.5 19.5h7" stroke="var(--color-amber)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

const READERS: Pick<ImportDeps, 'readPdf' | 'readImages'> = { readPdf, readImages }
const hasFiles = (e: React.DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')

export default function App({ adapter, readers = READERS }: { adapter?: NotesAdapter; readers?: Pick<ImportDeps, 'readPdf' | 'readImages'> }) {
  const store = useMemo(() => adapter ?? (isTauri() ? tauriAdapter() : memoryAdapter()), [adapter])
  const hx = useHexnote(store)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [view, setView] = useState<View>('notes')
  const [theme, setTheme] = useState<Theme>('system')
  const [dropped, setDropped] = useState<File[] | undefined>()
  const openChapter = (files?: File[]) => { setDropped(files); setOverlay('chapter') }

  // theme: follow the system unless the user picked light or dark
  useEffect(() => {
    void store.getConfig('theme').then((t) => { if (t === 'light' || t === 'dark') setTheme(t) })
  }, [store])
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
  }, [theme])
  const chooseTheme = (t: Theme) => { setTheme(t); void store.setConfig('theme', t) }
  const sel = hx.selected
  const titles = useRef<string[]>([])
  titles.current = hx.items.map((i) => i.title)
  const completion = useMemo(() => [linkAutocomplete(() => titles.current)], [])
  const relatedItems = useMemo(() => (sel ? related(hx.index, sel.file) : []), [hx.index, sel])
  const byFile = useMemo(() => new Map(hx.items.map((i) => [i.file, i])), [hx.items])
  const mapGraph = useMemo(() => graph(hx.index), [hx.index])
  const openFromMap = (file: string) => { setView('notes'); hx.openFile(file) }
  const [source, setSource] = useState<{ target: string; page: number; quote: string } | null>(null)
  const selLinks = useMemo(() => (sel ? sourceLinks(sel.body) : []), [sel])
  const sourceName = sel ? /^source-name:\s*(.+)$/m.exec(sel.extra)?.[1] : undefined
  useEffect(() => { setSource(null) }, [sel?.id])
  const loadSource = useCallback((name: string) => store.readSource(name), [store])
  const rv = useReviews(store)
  const today = dayOf(new Date())
  // cards from the most recently edited notes come first, so new cards follow what you're studying now
  const allCards = useMemo(() => [...hx.items].sort((a, b) => b.mtime - a.mtime).flatMap((i) => parseCards(i.body, i.file)), [hx.items])
  const dueCount = useMemo(() => queue(allCards, rv.reviews, today).length, [allCards, rv.reviews, today])

  useShortcuts({
    newNote: () => { setView('notes'); hx.create() },
    search: () => setOverlay((o) => (o === 'search' ? null : 'search')),
    map: () => setView((v) => (v === 'map' ? 'notes' : 'map')),
    priority: (p) => { if (sel) hx.setPriority(sel.id, p) },
    settings: () => setOverlay((o) => (o === 'settings' ? null : 'settings')),
    escape: () => setOverlay(null),
  })

  // keep "edited 2 min ago" fresh
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="flex h-full flex-col" data-testid="app"
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault() }}
      onDrop={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        const files = [...e.dataTransfer.files]
        if (files.length && overlay !== 'chapter') openChapter(files)
      }}>
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--rule)] px-4" data-tauri-drag-region>
        <div className="flex items-center gap-2">
          <Mark className="size-5" />
          <span className="font-display text-lg tracking-[0.08em]">HEXNOTE</span>
          <span className="ui ml-1 rounded-full border border-[var(--rule)] px-2 py-0.5 text-[var(--muted)]">Beta</span>
        </div>
        <nav aria-label="View" className="flex items-center gap-1">
          {(['notes', 'map', 'revise'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} title={v === 'map' ? 'Map (⌘M)' : v === 'revise' ? 'Revise today’s flashcards' : 'Notes'}
              className={`ui flex items-center gap-1.5 rounded-full px-3 py-1.5 ${view === v ? 'bg-[var(--surface)] text-[var(--fg)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'}`}>
              {v === 'map' ? 'Map' : v === 'revise' ? (rv.ready && dueCount > 0 ? 'Revise ' : 'Revise') : 'Notes'}
              {v === 'revise' && rv.ready && dueCount > 0 && (
                <span className="min-w-5 rounded-full bg-[var(--color-amber)] px-1.5 text-center text-[11px] leading-5 text-[#151413]">{dueCount}</span>
              )}
            </button>
          ))}
          <button type="button" onClick={() => setOverlay('settings')} aria-label="Settings" title="Settings (⌘,)"
            className="ml-1 grid size-8 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]">
            <SettingsIcon className="size-4" aria-hidden />
          </button>
        </nav>
      </header>

      {hx.problem && (
        <div role="alert" className="flex items-center justify-between gap-4 border-b border-[var(--color-prio-high)] bg-[color-mix(in_srgb,var(--color-prio-high)_14%,var(--bg))] px-4 py-2.5 text-[13px]">
          <span>
            {hx.problem === 'save'
              ? <>Hexnote can't save your notes to <b>{hx.folder || 'the notes folder'}</b>. Your latest text is still here; check that Hexnote may use this folder, or pick another.</>
              : <>Hexnote can't open your notes folder{hx.folder ? <> (<b>{hx.folder}</b>)</> : null}. Check that Hexnote may use it, or pick another.</>}
          </span>
          <button type="button" onClick={() => setOverlay('settings')} className="ui shrink-0 rounded-full border border-current px-3 py-1.5">Open settings</button>
        </div>
      )}
      {hx.skipped.length > 0 && (
        <p role="status" className="border-b border-[var(--rule)] bg-[var(--surface)] px-4 py-2 text-[13px] text-[var(--muted)]">
          {hx.skipped.length === 1 ? "1 file couldn't be read and was left untouched." : `${hx.skipped.length} files couldn't be read and were left untouched.`}
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar
          notes={hx.visible}
          selectedId={sel?.id ?? null}
          filter={hx.filter}
          onFilter={hx.setFilter}
          onSelect={(id) => { setView('notes'); hx.select(id) }}
          onNew={() => { setView('notes'); hx.create() }}
          onChapter={() => openChapter()}
          onSearch={() => setOverlay('search')}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          {!hx.ready ? null : view === 'revise' ? (
            rv.ready ? (
              <ReviseView cards={allCards} reviews={rv.reviews} today={today}
                titleOf={(f) => byFile.get(f)?.title ?? f} onGrade={rv.grade} onOpen={openFromMap} />
            ) : null
          ) : view === 'map' ? (
            <MapView graph={mapGraph} selected={sel?.file ?? null} onOpen={openFromMap} />
          ) : sel ? (
            <>
              <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] px-4">
                <span className="ui min-w-0 truncate whitespace-nowrap text-[var(--muted)]">Edited {ago(sel.mtime)}</span>
                <div className="flex items-center gap-2">
                  <PriorityPicker value={sel.priority} onChange={(p) => hx.setPriority(sel.id, p)} />
                  <button type="button" onClick={() => setOverlay('delete')} aria-label="Delete note" title="Delete note"
                    className="grid size-8 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1">
                <Editor
                  key={sel.id}
                  value={sel.body}
                  onChange={(v) => hx.updateBody(sel.id, v)}
                  mentions={hx.liveMentions}
                  onOpen={hx.openFile}
                  sources={selLinks}
                  onSource={(target, page, from) => {
                    const link = selLinks.find((l) => l.from === from)
                    setSource({ target, page, quote: link ? quoteBefore(sel.body, link) : '' })
                  }}
                  focusToken={hx.focusToken}
                  extensions={completion}
                />
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-10 text-center">
              <div>
                <p className="font-display text-3xl">Nothing open</p>
                <p className="mt-2 text-sm text-[var(--muted)]">Pick a note on the left, or press ⌘N to start a new one.</p>
              </div>
            </div>
          )}
        </main>

        {hx.ready && sel && view === 'notes' && (source ? (
          <SourcePanel target={source.target} name={sourceName} page={source.page} quote={source.quote}
            load={loadSource} onPage={(page) => setSource((s) => (s ? { ...s, page, quote: '' } : s))} onClose={() => setSource(null)} />
        ) : (
          <RelatedPanel items={relatedItems} lookup={(f) => byFile.get(f)} onOpen={hx.openFile} />
        ))}
      </div>

      {overlay === 'settings' && (
        <SettingsPanel folder={hx.folder} theme={theme} onTheme={chooseTheme} onReveal={() => void hx.reveal()}
          onChangeFolder={() => void hx.changeFolder()} onClose={() => setOverlay(null)} />
      )}
      {overlay === 'search' && <SearchDialog notes={hx.items} onOpen={(f) => { setView('notes'); hx.openFile(f) }} onClose={() => setOverlay(null)} />}

      {overlay === 'chapter' && (
        <ChapterDialog
          initial={dropped}
          onClose={() => { setOverlay(null); setDropped(undefined) }}
          onImport={async (files, opts) => {
            const { text } = await importChapter(files, { adapter: store, ...readers }, opts)
            if (opts.signal?.aborted) return
            setView('notes')
            hx.addNote(text)
          }}
        />
      )}

      {overlay === 'delete' && sel && (
        <ConfirmDelete title={sel.title} onCancel={() => setOverlay(null)} onConfirm={() => { hx.remove(sel.id); setOverlay(null) }} />
      )}
    </div>
  )
}
