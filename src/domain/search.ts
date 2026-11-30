import type { Note } from './note'

export interface SearchResult { file: string; title: string; snippet: string }

const MAX = 20

function snippetAround(body: string, at: number, len: number): string {
  const start = Math.max(0, at - 30)
  const end = Math.min(body.length, at + len + 50)
  const text = body.slice(start, end).replace(/\s+/g, ' ').replace(/[#*_`>]/g, '').trim()
  return `${start > 0 ? '…' : ''}${text}${end < body.length ? '…' : ''}`
}

/** Title starts with the query, then title contains it, then the text contains it (most hits first). */
export function search(notes: Note[], q: string): SearchResult[] {
  const query = q.trim().toLowerCase()
  const firstLine = (n: Note) => n.body.split('\n').find((l) => l.trim() && !/^#\s/.test(l))?.trim() ?? ''
  if (!query) {
    return [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, MAX)
      .map((n) => ({ file: n.file, title: n.title, snippet: firstLine(n).slice(0, 80) }))
  }
  const scored: { n: Note; group: number; hits: number; at: number }[] = []
  for (const n of notes) {
    const title = n.title.toLowerCase()
    const body = n.body.toLowerCase()
    const at = body.indexOf(query)
    const group = title.startsWith(query) ? 0 : title.includes(query) ? 1 : at >= 0 ? 2 : -1
    if (group < 0) continue
    const hits = at < 0 ? 0 : body.split(query).length - 1
    scored.push({ n, group, hits, at })
  }
  scored.sort((a, b) => a.group - b.group || b.hits - a.hits || b.n.mtime - a.n.mtime)
  return scored.slice(0, MAX).map(({ n, at }) => ({
    file: n.file,
    title: n.title,
    snippet: at >= 0 ? snippetAround(n.body, at, query.length) : firstLine(n).slice(0, 80),
  }))
}

/**
 * The [[ picker. `before` is the line up to the cursor. Returns where the partial title starts
 * and matching titles (prefix matches first), or null when the cursor isn't inside an open [[.
 */
export function linkCompletions(titles: string[], before: string): { from: number; options: string[] } | null {
  const m = /\[\[([^[\]\n]*)$/.exec(before)
  if (!m) return null
  const partial = m[1].toLowerCase()
  const unique = [...new Set(titles)]
  const options = unique
    .filter((t) => t.toLowerCase().includes(partial))
    .sort((a, b) => {
      const pa = a.toLowerCase().startsWith(partial) ? 0 : 1
      const pb = b.toLowerCase().startsWith(partial) ? 0 : 1
      return pa - pb || a.length - b.length || a.localeCompare(b)
    })
    .slice(0, 10)
  return { from: before.length - m[1].length, options }
}
