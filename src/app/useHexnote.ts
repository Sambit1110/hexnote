import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fileNameFor, parseNote, renameLinks, serializeNote, titleOf, type Note, type Priority } from '@/domain/note'
import { buildIndex, scan } from '@/domain/links'
import { filterNotes, sortNotes, type Filter } from '@/domain/order'
import { reconcile, type FileEntry, type NotesAdapter } from '@/storage/adapter'
import { createSaver } from '@/storage/saver'
import { WELCOME_NOTES } from '@/storage/welcome'
import { onQuitRequested, quitApp } from './native'

/** A note as the UI sees it: a stable id, so renaming a file never loses track of it. */
export interface Item extends Note { id: string }

let seq = 0
const newId = () => `n${++seq}`
const SETTLE_MS = 500
const INDEX_MS = 250
const hasLinkTo = (body: string, title: string) => body.toLowerCase().includes(`[[${title.toLowerCase()}]]`)

export function useHexnote(adapter: NotesAdapter) {
  const [items, setItems] = useState<Item[]>([])
  const itemsRef = useRef<Item[]>([])
  const [indexed, setIndexed] = useState<Item[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [skipped, setSkipped] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [focusToken, setFocusToken] = useState(0)
  const [folder, setFolder] = useState('')
  /** Something is wrong with the notes folder: the app says so instead of failing quietly. */
  const [problem, setProblem] = useState<'load' | 'save' | null>(null)

  /** id → title at the last save (renames rewrite [[links]] from this). */
  const savedTitle = useRef(new Map<string, string>())
  /** id → modified time of the disk version we last loaded or wrote. */
  const diskTime = useRef(new Map<string, number>())
  const settleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  /** File operations run one at a time, in order. */
  const queue = useRef<Promise<void>>(Promise.resolve())

  const saver = useMemo(() => createSaver(
    adapter,
    SETTLE_MS,
    (name, mtime) => {
      const it = itemsRef.current.find((i) => i.file === name)
      if (it) diskTime.current.set(it.id, mtime)
      setProblem((p) => (p === 'save' ? null : p))
    },
    () => setProblem('save'),
  ), [adapter])

  const commit = useCallback((next: Item[]) => {
    itemsRef.current = next
    setItems(next)
  }, [])

  const enqueue = useCallback((op: () => Promise<void>) => {
    queue.current = queue.current.then(op).catch(() => {})
    return queue.current
  }, [])

  const toItem = useCallback((f: FileEntry): Item => {
    const it = { ...parseNote(f.name, f.text, f.mtime), id: newId() }
    savedTitle.current.set(it.id, it.title)
    diskTime.current.set(it.id, f.mtime)
    return it
  }, [])

  // ---------- load (and first-run welcome notes)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        let { files, skipped: bad } = await adapter.list()
        const welcomed = (await adapter.getConfig('welcomed')) === 'true'
        if (!welcomed) {
          if (!files.length) {
            for (const [name, text] of Object.entries(WELCOME_NOTES)) await adapter.write(name, text)
            ;({ files, skipped: bad } = await adapter.list())
          }
          await adapter.setConfig('welcomed', 'true') // never seed into a folder that already has notes
        }
        if (!alive) return
        setFolder(await adapter.folder())
        const loaded = files.map(toItem)
        commit(loaded)
        setIndexed(loaded)
        setSkipped(bad)
        setSelectedId(sortNotes(loaded)[0]?.id ?? null)
      } catch {
        if (!alive) return
        setProblem('load')
        setFolder(await adapter.folder().catch(() => ''))
      }
      if (alive) setReady(true)
    })()
    return () => { alive = false }
  }, [adapter, commit, toItem])

  // ---------- the link index lags typing slightly, so typing never waits for it
  useEffect(() => {
    const t = setTimeout(() => setIndexed(itemsRef.current), INDEX_MS)
    return () => clearTimeout(t)
  }, [items])
  const index = useMemo(() => buildIndex(indexed), [indexed])

  // ---------- saving: settle a note 500 ms after its last change
  const settle = useCallback(async (id: string) => {
    settleTimers.current.delete(id)
    let it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    const oldTitle = savedTitle.current.get(id) ?? it.title
    if (it.title !== oldTitle) {
      const taken = new Set(itemsRef.current.filter((i) => i.id !== id).map((i) => i.file))
      const want = fileNameFor(it.title, taken)
      if (want !== it.file) {
        saver.cancel(it.file)
        try {
          await adapter.rename(it.file, want)
          const renamed: Item = { ...it, file: want }
          it = renamed
          commit(itemsRef.current.map((i) => (i.id === id ? renamed : i)))
        } catch {
          /* keep the old file name; the content still saves below */
        }
      }
      // [[Old title]] → [[New title]] everywhere else
      const newTitle = it.title
      const next = itemsRef.current.map((o) => {
        if (o.id === id || !hasLinkTo(o.body, oldTitle)) return o
        const body = renameLinks(o.body, oldTitle, newTitle)
        const updated = { ...o, body, title: titleOf(body, o.file) }
        saver.save(updated.file, serializeNote(updated))
        return updated
      })
      commit(next)
      savedTitle.current.set(id, newTitle)
    }
    saver.save(it.file, serializeNote(it))
    await saver.flush()
  }, [adapter, commit, saver])

  const scheduleSettle = useCallback((id: string, delay = SETTLE_MS) => {
    const t = settleTimers.current.get(id)
    if (t) clearTimeout(t)
    settleTimers.current.set(id, setTimeout(() => {
      settleTimers.current.delete(id)
      void enqueue(() => settle(id))
    }, delay))
  }, [enqueue, settle])

  const flushAll = useCallback(async () => {
    for (const [id, t] of settleTimers.current) {
      clearTimeout(t)
      settleTimers.current.delete(id)
      void enqueue(() => settle(id))
    }
    await queue.current
    await saver.flush()
  }, [enqueue, saver, settle])

  // quitting (⌘Q, the window's close button): save everything first
  useEffect(() => onQuitRequested(async () => {
    try { await flushAll() } finally { await quitApp() }
  }), [flushAll])

  // ---------- the folder changed outside Hexnote (another app, sync tool, Finder)
  const refresh = useCallback(async () => {
    const { files, skipped: bad } = await adapter.list()
    setSkipped(bad)
    const onDisk = new Map(files.map((f) => [f.name, f]))
    const known = new Set<string>()
    const next: Item[] = []
    for (const it of itemsRef.current) {
      known.add(it.file)
      const disk = onDisk.get(it.file)
      const dirty = settleTimers.current.has(it.id) || saver.pending(it.file)
      if (!disk) {
        if (dirty) next.push(it) // deleted elsewhere, but you're typing in it: the next save recreates it
        continue
      }
      const r = reconcile({ name: it.file, title: it.title, text: serializeNote(it), dirty, mtime: diskTime.current.get(it.id) ?? 0 }, disk)
      if (r.action === 'reload') {
        const fresh: Item = { ...parseNote(disk.name, disk.text, disk.mtime), id: it.id }
        savedTitle.current.set(it.id, fresh.title)
        diskTime.current.set(it.id, disk.mtime)
        next.push(fresh)
      } else if (r.action === 'conflict' && r.conflictName) {
        const taken = new Set([...onDisk.keys(), ...next.map((n) => n.file)])
        let name = r.conflictName
        for (let i = 2; taken.has(name); i++) name = r.conflictName.replace(/\)\.md$/, ` ${i}).md`)
        const mtime = await adapter.write(name, disk.text)
        known.add(name)
        next.push(toItem({ name, text: disk.text, mtime }))
        diskTime.current.set(it.id, disk.mtime)
        next.push(it)
      } else {
        next.push(it)
      }
    }
    for (const f of files) if (!known.has(f.name)) next.push(toItem(f))
    commit(next)
    setSelectedId((cur) => (cur && next.some((i) => i.id === cur) ? cur : sortNotes(next)[0]?.id ?? null))
  }, [adapter, commit, saver, toItem])

  useEffect(() => {
    if (!ready) return
    const onFocus = () => { void enqueue(refresh) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [ready, enqueue, refresh])

  /** Pick a different notes folder, then load what's in it. */
  const changeFolder = useCallback(async () => {
    await flushAll()
    const picked = await adapter.pickFolder()
    if (!picked) return
    setFolder(picked)
    let listing
    try { listing = await adapter.list() } catch { setProblem('load'); return }
    setProblem(null)
    const { files, skipped: bad } = listing
    const loaded = files.map(toItem)
    commit(loaded)
    setIndexed(loaded)
    setSkipped(bad)
    setSelectedId(sortNotes(loaded)[0]?.id ?? null)
  }, [adapter, commit, flushAll, toItem])

  // ---------- actions
  const update = useCallback((id: string, patch: Partial<Pick<Note, 'body' | 'priority'>>) => {
    commit(itemsRef.current.map((i) => {
      if (i.id !== id) return i
      const body = patch.body ?? i.body
      return { ...i, ...patch, body, title: patch.body !== undefined ? titleOf(body, i.file) : i.title, mtime: Date.now() }
    }))
    scheduleSettle(id)
  }, [commit, scheduleSettle])

  const create = useCallback(() => {
    const taken = new Set(itemsRef.current.map((i) => i.file))
    const file = fileNameFor('Untitled', taken)
    const it: Item = { id: newId(), file, title: 'Untitled', body: '# Untitled\n', priority: null, mtime: Date.now(), extra: '' }
    savedTitle.current.set(it.id, it.title)
    commit([...itemsRef.current, it])
    setFilter('all')
    setSelectedId(it.id)
    setFocusToken((n) => n + 1)
    void enqueue(async () => {
      saver.save(it.file, serializeNote(it))
      await saver.flush()
    })
  }, [commit, enqueue, saver])

  /** Adds a finished note (e.g. made from a chapter), opens it and saves it. Returns its file name. */
  const addNote = useCallback((text: string): string => {
    const parsed = parseNote('new.md', text, Date.now())
    const taken = new Set(itemsRef.current.map((i) => i.file))
    const file = fileNameFor(parsed.title, taken)
    const it: Item = { ...parsed, file, id: newId(), mtime: Date.now() }
    savedTitle.current.set(it.id, it.title)
    commit([...itemsRef.current, it])
    setFilter('all')
    setSelectedId(it.id)
    void enqueue(async () => {
      saver.save(it.file, serializeNote(it))
      await saver.flush()
    })
    return file
  }, [commit, enqueue, saver])

  const remove = useCallback((id: string) => {
    const it = itemsRef.current.find((i) => i.id === id)
    if (!it) return
    const t = settleTimers.current.get(id)
    if (t) { clearTimeout(t); settleTimers.current.delete(id) }
    const order = sortNotes(itemsRef.current)
    const pos = order.findIndex((i) => i.id === id)
    const nextSel = order[pos + 1] ?? order[pos - 1] ?? null
    commit(itemsRef.current.filter((i) => i.id !== id))
    setSelectedId((cur) => (cur === id ? nextSel?.id ?? null : cur))
    void enqueue(async () => {
      saver.cancel(it.file)
      await adapter.trash(it.file)
    })
  }, [adapter, commit, enqueue, saver])

  const openFile = useCallback((file: string) => {
    const it = itemsRef.current.find((i) => i.file === file)
    if (it) { setFilter('all'); setSelectedId(it.id) }
  }, [])

  const selected = items.find((i) => i.id === selectedId) ?? null
  const visible = filterNotes(sortNotes(items), filter)
  const liveMentions = useMemo(() => (selected ? scan(index, selected.file, selected.body) : []), [index, selected])

  return {
    ready, items, visible, selected, index, filter, skipped, focusToken, liveMentions, folder, problem,
    changeFolder,
    reveal: () => adapter.reveal(),
    setFilter,
    select: setSelectedId,
    openFile,
    create,
    addNote,
    remove,
    updateBody: (id: string, body: string) => update(id, { body }),
    setPriority: (id: string, priority: Priority) => update(id, { priority }),
    flushAll,
  }
}

export type Hexnote = ReturnType<typeof useHexnote>
