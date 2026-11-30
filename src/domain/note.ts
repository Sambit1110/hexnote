export { STOP_WORDS } from './stopwords'

export type Priority = 'high' | 'medium' | 'low' | null
export const PRIORITIES = ['high', 'medium', 'low'] as const

export interface Note {
  /** File name inside the notes folder, e.g. "thesis-plan.md". */
  file: string
  title: string
  /** Note text without front matter. */
  body: string
  priority: Priority
  /** Last modified, ms since epoch. */
  mtime: number
  /** Front-matter lines other than `priority`, kept verbatim so we never drop someone's data. */
  extra: string
}

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export function parseNote(file: string, text: string, mtime: number): Note {
  let body = text
  let priority: Priority = null
  let extra = ''
  const m = FRONT.exec(text)
  if (m) {
    body = text.slice(m[0].length)
    const kept: string[] = []
    for (const line of m[1].split(/\r?\n/)) {
      const p = /^priority:\s*(\S+)\s*$/i.exec(line)
      if (p) {
        const v = p[1].toLowerCase()
        priority = (PRIORITIES as readonly string[]).includes(v) ? (v as Priority) : null
      } else {
        kept.push(line)
      }
    }
    extra = kept.join('\n')
  }
  return { file, title: titleOf(body, file), body, priority, mtime, extra }
}

export function serializeNote(n: Pick<Note, 'body' | 'priority'> & { extra?: string }): string {
  const lines: string[] = []
  if (n.priority) lines.push(`priority: ${n.priority}`)
  if (n.extra) lines.push(n.extra)
  if (!lines.length) return n.body
  return `---\n${lines.join('\n')}\n---\n${n.body}`
}

export function titleOf(body: string, file: string): string {
  const h = /^#[ \t]+(.+?)[ \t#]*$/m.exec(body)
  if (h && h[1].trim()) return h[1].trim()
  const stem = file.replace(/\.md$/i, '').trim()
  return stem || 'Untitled'
}

export function fileNameFor(title: string, taken: Set<string>): string {
  let slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
  if (!slug) slug = 'untitled'
  let name = `${slug}.md`
  for (let i = 2; taken.has(name); i++) name = `${slug}-${i}.md`
  return name
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function renameLinks(body: string, from: string, to: string): string {
  return body.replace(new RegExp(`\\[\\[${escapeRe(from)}\\]\\]`, 'gi'), `[[${to}]]`)
}
