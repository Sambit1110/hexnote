import type { Chapter, Point } from './extract'

export interface Card { question: string; answer: string }

/** Where a chapter's original file lives in `.sources/` (the PDF, or the first photo's id and type). */
export interface SourceInfo { target: string; name: string }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** One line, and never a second ` :: ` that would split a card in two. */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/\s::\s/g, ' : ').trim()
const termRe = (term: string) => new RegExp(`(^|[^\\w])(${escapeRe(term)})(?=$|[^\\w])`)

/** "Osmosis" → "osmosis", but "DNA" and "Newton's law" keep their capitals. */
function asked(term: string): string {
  if (/^(The|A|An)\s/.test(term)) return term[0].toLowerCase() + term.slice(1)
  return /^[A-Z][a-z]/.test(term) && !/\s[A-Z]/.test(term) ? term[0].toLowerCase() + term.slice(1) : term
}

function cardFor(p: Point): Card | null {
  if (p.kind === 'definition' && p.term) {
    const after = p.text.slice(p.text.indexOf(p.term) + p.term.length)
    const verb = /\bare\b/i.test(/\b(is|are)\b/i.exec(p.text)?.[0] ?? '') || /^\s+are\b/i.test(after) ? 'are' : 'is'
    return { question: `What ${verb} ${asked(p.term)}?`, answer: oneLine(p.text) }
  }
  if (p.kind === 'list' && p.items?.length && p.cue && p.subject) {
    return { question: `Name the ${p.cue.toLowerCase()} of ${p.subject}.`, answer: oneLine(p.items.join('; ')) }
  }
  if (p.kind === 'term' && p.term) {
    const blanked = p.text.replace(termRe(p.term), '$1____')
    if (blanked === p.text) return null
    return { question: oneLine(`Fill in the blank: ${blanked}`), answer: oneLine(p.term) }
  }
  return null
}

export function cardsFor(ch: Chapter): Card[] {
  return ch.sections.flatMap((s) => s.points.map(cardFor).filter((c): c is Card => !!c))
}

function bullet(p: Point, target: string): string {
  let text: string
  if (p.kind === 'formula') text = `Formula: \`${p.text.replace(/`/g, "'")}\``
  else if (p.kind === 'list') text = `${p.cue} of ${p.subject}: ${(p.items ?? []).join('; ')}`
  else text = p.term ? p.text.replace(termRe(p.term), '$1**$2**') : p.text
  return `- ${oneLine(text)} [p. ${p.page}](src:${target}#${p.page})`
}

export function chapterMarkdown(ch: Chapter, src: SourceInfo, today: Date): string {
  const date = `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`
  const pages = ch.pages === 1 ? '1 page' : `${ch.pages} pages`
  const out = [
    '---',
    `source: ${src.target}`,
    `source-name: ${oneLine(src.name)}`,
    '---',
    `# ${oneLine(ch.title)}`,
    '',
    `> Notes from **${oneLine(src.name)}** (${pages}), made ${date}. Every line is copied from the book; ⌘-click a page number to see it there.`,
    '',
  ]
  const cards = cardsFor(ch)
  if (!ch.sections.some((s) => s.points.length)) {
    out.push('Hexnote found no definitions or key terms here. It works best with textbook chapters.', '')
  }
  for (const s of ch.sections) {
    out.push(`## ${oneLine(s.heading)}`)
    for (const p of s.points) out.push(bullet(p, src.target))
    out.push('')
  }
  if (cards.length) {
    out.push('## Flashcards')
    for (const c of cards) out.push(`${c.question} :: ${c.answer}`)
    out.push('')
  }
  return out.join('\n')
}

/** The file in `.sources/` holding page `page`: the PDF itself, or that page's photo. */
export function sourceFileFor(target: string, page: number): string {
  const m = /^([0-9a-f]{16})\.([a-z]+)$/.exec(target)
  if (!m || m[2] === 'pdf') return target
  return `${m[1]}-${page}.${m[2]}`
}

export interface SourceLink { from: number; to: number; target: string; page: number }

export function sourceLinks(body: string): SourceLink[] {
  const out: SourceLink[] = []
  const re = /\[p\. (\d+)\]\(src:([0-9a-f]{16}\.[a-z]+)#(\d+)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) out.push({ from: m.index, to: m.index + m[0].length, target: m[2], page: Number(m[3]) })
  return out
}
