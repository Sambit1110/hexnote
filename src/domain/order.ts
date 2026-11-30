import type { Note, Priority } from './note'

const RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }
const rank = (p: Priority) => (p ? RANK[p] : 3)

/** High first, then medium, low, none; most recently edited first within each. */
export function sortNotes<T extends Pick<Note, 'priority' | 'mtime' | 'title'>>(notes: T[]): T[] {
  return [...notes].sort((a, b) => rank(a.priority) - rank(b.priority) || b.mtime - a.mtime || a.title.localeCompare(b.title))
}

export type Filter = 'all' | 'high' | 'medium' | 'low'

export function filterNotes<T extends Pick<Note, 'priority'>>(notes: T[], f: Filter): T[] {
  return f === 'all' ? notes : notes.filter((n) => n.priority === f)
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "28 Nov". */
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, (now - ms) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  if (s < 172800) return 'yesterday'
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** First line of real text after the heading, for the list preview. */
export function preview(body: string): string {
  for (const line of body.split('\n')) {
    const t = line.replace(/^#+\s.*$/, '').replace(/^[-*>\s]+|\[[ x]\]\s*/gi, '').replace(/[*_`#]/g, '').trim()
    if (t) return t.slice(0, 90)
  }
  return ''
}
