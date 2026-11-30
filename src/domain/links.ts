import { STOP_WORDS, type Note, type Priority } from './note'

export interface Mention {
  from: number
  to: number
  /** File of the note this text points at. */
  target: string
  kind: 'mention' | 'link'
}

export interface Related {
  file: string
  reason: { kind: 'mentions' | 'mentioned-by' | 'link' | 'shared'; words?: string[] }
}

export interface Index {
  notes: Map<string, Note>
  mentions: Map<string, Mention[]>
  /** file → files it points at, with how (a [[link]] wins over a plain mention). */
  out: Map<string, Map<string, 'link' | 'mentions'>>
  /** file → files that point at it. */
  incoming: Map<string, Set<string>>
  /** file → its most significant words with weights. */
  top: Map<string, Map<string, number>>
  /** lower-cased title → file (first note wins when titles repeat). */
  byTitle: Map<string, string>
  /** auto-linkable titles grouped by their first word, longest first. */
  byFirstWord: Map<string, Candidate[]>
}

const TOKEN = /[\p{L}\p{N}]+/gu
const WORDCHAR = /[\p{L}\p{N}]/u
const TOP_TERMS = 12
const MAX_RELATED = 8

/** Blank out code (fenced blocks and inline spans) with spaces so offsets stay valid. */
function maskCode(text: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, ' ')
  return text.replace(/```[\s\S]*?(?:```|$)/g, blank).replace(/`[^`\n]*`/g, blank)
}

interface Candidate { lower: string; file: string }

/** A title can auto-link if it's at least 3 characters, starts with a letter or digit, and isn't only common words. */
function eligible(title: string): boolean {
  if (title.length < 3 || !WORDCHAR.test(title[0])) return false
  const words = title.toLowerCase().match(TOKEN) ?? []
  return words.some((w) => !STOP_WORDS.has(w))
}

function scanText(byTitle: Map<string, string>, byFirstWord: Map<string, Candidate[]>, file: string, body: string) {
  let text = maskCode(body)
  const found: Mention[] = []
  const targets = new Map<string, 'link' | 'mentions'>()

  // [[manual links]] first; then blank them so their text isn't matched again
  text = text.replace(/\[\[([^[\]\n]+?)\]\]/g, (m, inner: string, offset: number) => {
    const target = byTitle.get(inner.trim().toLowerCase())
    if (target && target !== file) {
      found.push({ from: offset, to: offset + m.length, target, kind: 'link' })
      targets.set(target, 'link')
    }
    return ' '.repeat(m.length)
  })

  const lower = text.toLowerCase()
  const token = new RegExp(TOKEN.source, 'gu')
  let skipUntil = -1
  for (let t = token.exec(lower); t; t = token.exec(lower)) {
    if (t.index < skipUntil) continue
    const list = byFirstWord.get(t[0])
    if (!list) continue
    for (const c of list) {
      if (c.file === file) continue
      const end = t.index + c.lower.length
      if (lower.startsWith(c.lower, t.index) && !(end < lower.length && WORDCHAR.test(lower[end]))) {
        found.push({ from: t.index, to: end, target: c.file, kind: 'mention' })
        if (!targets.has(c.file)) targets.set(c.file, 'mentions')
        skipUntil = end
        break
      }
    }
  }
  found.sort((a, b) => a.from - b.from)
  return { found, targets }
}

/** Mentions in text that may not be saved yet (the editor's live text), using the index's titles. */
export function scan(index: Index, file: string, text: string): Mention[] {
  return scanText(index.byTitle, index.byFirstWord, file, text).found
}

export function buildIndex(notes: Note[]): Index {
  const byFile = new Map(notes.map((n) => [n.file, n]))
  const byTitle = new Map<string, string>()
  for (const n of notes) {
    const k = n.title.toLowerCase()
    if (!byTitle.has(k)) byTitle.set(k, n.file)
  }

  // titles grouped by their first word, longest first, so the longest title wins
  const byFirstWord = new Map<string, Candidate[]>()
  for (const [lower, file] of byTitle) {
    if (!eligible(lower)) continue
    const first = lower.match(TOKEN)![0]
    const list = byFirstWord.get(first) ?? []
    list.push({ lower, file })
    byFirstWord.set(first, list)
  }
  for (const list of byFirstWord.values()) list.sort((a, b) => b.lower.length - a.lower.length)

  const mentions = new Map<string, Mention[]>()
  const out = new Map<string, Map<string, 'link' | 'mentions'>>()
  const incoming = new Map<string, Set<string>>()
  for (const n of notes) incoming.set(n.file, new Set())

  for (const n of notes) {
    const { found, targets } = scanText(byTitle, byFirstWord, n.file, n.body)
    mentions.set(n.file, found)
    out.set(n.file, targets)
    for (const target of targets.keys()) incoming.get(target)?.add(n.file)
  }

  // significant shared words: TF-IDF, each note keeps its top terms
  const tf = new Map<string, Map<string, number>>()
  const df = new Map<string, number>()
  for (const n of notes) {
    const counts = new Map<string, number>()
    for (const w of maskCode(n.body).toLowerCase().match(TOKEN) ?? []) {
      if (w.length < 3 || /^\d/.test(w) || STOP_WORDS.has(w)) continue
      counts.set(w, (counts.get(w) ?? 0) + 1)
    }
    tf.set(n.file, counts)
    for (const w of counts.keys()) df.set(w, (df.get(w) ?? 0) + 1)
  }
  const N = notes.length
  const top = new Map<string, Map<string, number>>()
  for (const [file, counts] of tf) {
    const scored = [...counts].map(([w, c]) => [w, c * Math.log(1 + N / df.get(w)!)] as const)
    scored.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    top.set(file, new Map(scored.slice(0, TOP_TERMS)))
  }

  return { notes: byFile, mentions, out, incoming, top, byTitle, byFirstWord }
}

export function mentionsIn(index: Index, file: string): Mention[] {
  return index.mentions.get(file) ?? []
}

export function related(index: Index, file: string): Related[] {
  const result: Related[] = []
  const seen = new Set<string>([file])
  const add = (f: string, reason: Related['reason']) => {
    if (seen.has(f) || !index.notes.has(f)) return
    seen.add(f)
    result.push({ file: f, reason })
  }
  const out = index.out.get(file) ?? new Map()
  for (const [f, how] of out) if (how === 'link') add(f, { kind: 'link' })
  for (const [f, how] of out) if (how === 'mentions') add(f, { kind: 'mentions' })
  for (const f of index.incoming.get(file) ?? []) add(f, { kind: 'mentioned-by' })

  const mine = index.top.get(file)
  if (mine && result.length < MAX_RELATED) {
    const shared: { file: string; words: string[]; score: number }[] = []
    for (const [other, terms] of index.top) {
      if (seen.has(other)) continue
      const words = [...mine.keys()].filter((w) => terms.has(w))
      if (words.length >= 2) shared.push({ file: other, words, score: words.reduce((s, w) => s + mine.get(w)!, 0) })
    }
    shared.sort((a, b) => b.score - a.score || (a.file < b.file ? -1 : 1))
    for (const s of shared) add(s.file, { kind: 'shared', words: s.words })
  }
  return result.slice(0, MAX_RELATED)
}

export function graph(index: Index): {
  nodes: { file: string; title: string; degree: number; priority: Priority }[]
  edges: { a: string; b: string }[]
} {
  const keys = new Set<string>()
  const edges: { a: string; b: string }[] = []
  const degree = new Map<string, number>()
  for (const [from, targets] of index.out) {
    for (const to of targets.keys()) {
      const [a, b] = from < to ? [from, to] : [to, from]
      const key = `${a}\u0000${b}`
      if (keys.has(key)) continue
      keys.add(key)
      edges.push({ a, b })
      degree.set(a, (degree.get(a) ?? 0) + 1)
      degree.set(b, (degree.get(b) ?? 0) + 1)
    }
  }
  edges.sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1))
  const nodes = [...index.notes.values()].map((n) => ({ file: n.file, title: n.title, degree: degree.get(n.file) ?? 0, priority: n.priority }))
  return { nodes, edges }
}
