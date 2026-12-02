/**
 * Picks the important lines out of a chapter, using only the book's own layout and wording.
 * Nothing here writes new text: every point is a piece of the source.
 */

export interface Span { text: string; bold: boolean; italic: boolean }

export interface Line {
  page: number
  text: string
  /** Font size (PDF) or line height (photos), in the source's own units. */
  size: number
  spans: Span[]
  /** Space above this line, in line heights (0 = tight). The first line on a page is 2. */
  gapBefore: number
}

export type PointKind = 'definition' | 'formula' | 'list' | 'term'

export interface Point {
  kind: PointKind
  text: string
  page: number
  /** The word or phrase being defined or highlighted. */
  term?: string
  /** List items, copied from the book. */
  items?: string[]
  /** "Types", "Features"… for lists. */
  cue?: string
  /** What the list is about ("plastids"). */
  subject?: string
}

export interface Section { heading: string; page: number; points: Point[] }
export interface Chapter { title: string; pages: number; chars: number; sections: Section[] }

export const MAX_POINTS = 12
const ORDER: Record<PointKind, number> = { definition: 0, formula: 1, list: 2, term: 3 }
const BULLET = /^(?:[•▪●◦‣\-–*]|\(?(?:[a-z]|[ivx]{1,4}|\d{1,2})[.)])\s+/i
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean)
const hasWord = (sentence: string, term: string) => new RegExp(`(^|[^\\w])${escapeRe(term)}($|[^\\w])`).test(sentence)

// ---------- clean-up

export function cleanLines(lines: Line[], pages: number): Line[] {
  let out = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text)
  // bare page numbers
  out = out.filter((l) => !/^(?:page\s+)?\d{1,4}$/i.test(l.text))

  // running headers and footers: the same short text (numbers aside) at the top or bottom of many pages
  const need = Math.max(3, Math.ceil(pages / 2))
  if (pages >= need) {
    const key = (t: string) => t.toLowerCase().replace(/\d+/g, '#')
    const byPage = new Map<number, Line[]>()
    for (const l of out) byPage.set(l.page, [...(byPage.get(l.page) ?? []), l])
    const seenOn = new Map<string, Set<number>>()
    for (const [page, ls] of byPage) {
      const edge = new Set([...ls.slice(0, 2), ...ls.slice(-2)])
      for (const l of edge) {
        const k = key(l.text)
        seenOn.set(k, (seenOn.get(k) ?? new Set()).add(page))
      }
    }
    const repeated = new Set([...seenOn].filter(([, ps]) => ps.size >= need).map(([k]) => k))
    if (repeated.size) {
      const isEdge = new Set<Line>()
      for (const ls of byPage.values()) for (const l of [...ls.slice(0, 2), ...ls.slice(-2)]) isEdge.add(l)
      out = out.filter((l) => !(isEdge.has(l) && repeated.has(key(l.text))))
    }
  }

  // "photo-" + "synthesis" → "photosynthesis"
  const joined: Line[] = []
  for (const l of out) {
    const prev = joined[joined.length - 1]
    if (prev && prev.page === l.page && /[a-z]-$/.test(prev.text) && /^[a-z]/.test(l.text)) {
      const spans = prev.spans.map((s) => ({ ...s }))
      const last = spans[spans.length - 1]
      if (last) last.text = last.text.replace(/-\s*$/, '')
      joined[joined.length - 1] = { ...prev, text: prev.text.slice(0, -1) + l.text, spans: [...spans, ...l.spans] }
    } else {
      joined.push(l)
    }
  }
  return joined
}

// ---------- sizes and headings

export function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>()
  for (const l of lines) {
    const s = Math.round(l.size * 2) / 2
    weight.set(s, (weight.get(s) ?? 0) + l.text.length)
  }
  let best = 0
  let most = -1
  for (const [s, w] of weight) if (w > most) { most = w; best = s }
  return best
}

const isBold = (l: Line) => l.spans.some((s) => s.bold && s.text.trim()) && l.spans.every((s) => s.bold || !s.text.trim())

export function isHeading(line: Line, body: number): boolean {
  const t = line.text.trim()
  if (!/[A-Za-z]/.test(t) || BULLET.test(t)) return false
  if (words(t).length > 12 || /[.,;]$/.test(t)) return false
  return line.size >= body * 1.15 || isBold(line)
}

// ---------- sentences

const ABBREVIATIONS = new Set(['e.g', 'i.e', 'etc', 'fig', 'figs', 'no', 'vs', 'dr', 'mr', 'mrs', 'ms', 'st', 'approx', 'eq', 'ch', 'vol', 'p', 'pp', 'viz', 'cf'])

export function splitSentences(text: string): string[] {
  const out: string[] = []
  const re = /[.!?]["”')\]]?\s+(?=["“(]?[A-Z0-9])/g
  let start = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const upto = text.slice(start, m.index)
    const word = /(\S+)$/.exec(upto)?.[1] ?? ''
    if (ABBREVIATIONS.has(word.toLowerCase()) || /^[A-Z]$/.test(word)) continue
    const end = m.index + m[0].trimEnd().length
    out.push(text.slice(start, end).trim())
    start = m.index + m[0].length
  }
  const rest = text.slice(start).trim()
  if (rest) out.push(rest)
  return out.filter(Boolean)
}

// ---------- what kind of line is this?

const CUES = 'types|kinds|features|advantages|disadvantages|properties|characteristics|functions|examples|steps|stages|uses|causes|effects|parts|methods|sources'
const LIST = new RegExp(`\\b(${CUES})\\s+of\\s+([a-z][\\w -]{0,40}?)(?=\\s*[:.,;]|\\s+(?:are|is|include|includes|can|have|has)\\b|$)`, 'i')
const CALLED = /^(.+?)\s+(?:is|are)\s+(?:also\s+)?(called|known as|termed|referred to as|defined as)\s+(.+?)[.;]?$/i
const MEANS = /^(.+?)\s+(?:refers? to|means|is the (?:process|study|movement|force|rate|measure|unit|property|ability|amount|branch|transfer|change|science|tendency|capacity)\b)/i

function isFormula(s: string): boolean {
  if (s.length > 120 || !/[=∝]/.test(s)) return false
  const [l, r] = s.split(/[=∝]/, 2)
  if (!l || !r || !/[A-Za-z0-9]/.test(l) || !/[A-Za-z0-9]/.test(r)) return false
  return l.trim().length <= 40 && words(s).length <= 16
}

function listItems(s: string): string[] {
  const colon = s.indexOf(':')
  let rest = colon >= 0 ? s.slice(colon + 1) : ''
  if (!rest.trim()) {
    const m = /\s(?:are|include|includes|namely)\s+(.+)$/i.exec(s)
    rest = m && m[1].includes(',') ? m[1] : ''
  }
  return rest.replace(/[.;]\s*$/, '').split(/\s*(?:,|;|\band\b)\s*/).map((x) => x.trim()).filter((x) => x.length > 1)
}

function emphasisIn(s: string, emphasis: string[]): string | undefined {
  const whole = s.replace(/[.:;]\s*$/, '').trim()
  return emphasis.find((e) => e.length >= 2 && e.length <= 60 && /[A-Za-z]/.test(e) && e !== whole && hasWord(s, e))
}

function definitionTerm(s: string, emphasis: string[]): string | undefined {
  const em = emphasisIn(s, emphasis)
  const called = CALLED.exec(s)
  if (called) {
    if (em) return em
    const [, subject, verb, after] = called
    const afterTerm = after.split(/[,(]/)[0].trim()
    const useSubject = /^defined as$/i.test(verb) || /^(the|a|an)\s/i.test(afterTerm) || words(afterTerm).length > 6
    const term = useSubject ? subject.trim() : afterTerm
    return words(term).length <= 6 ? term : undefined
  }
  const means = MEANS.exec(s)
  if (means) {
    if (em) return em
    const subject = means[1].trim()
    return words(subject).length <= 6 ? subject : undefined
  }
  // a bold term opening the sentence: "Osmosis is …"
  const lead = emphasis.find((e) => s.startsWith(e) && /^\s+(?:is|are)\b/i.test(s.slice(e.length)))
  return lead
}

export function classify(sentence: string, emphasis: string[]): Omit<Point, 'page'> | null {
  const s = sentence.trim()
  if (isFormula(s)) return { kind: 'formula', text: s }
  if (s.length < 15 || s.length > 400) return null

  const list = LIST.exec(s)
  if (list) {
    const cue = list[1][0].toUpperCase() + list[1].slice(1).toLowerCase()
    return { kind: 'list', text: s, cue, subject: list[2].trim(), items: listItems(s) }
  }

  const term = definitionTerm(s, emphasis)
  if (term) return { kind: 'definition', text: s, term }

  const em = emphasisIn(s, emphasis)
  if (em && s.length >= 25) return { kind: 'term', text: s, term: em }
  return null
}

// ---------- the whole chapter

interface Block { text: string; page: number; emphasis: string[]; bullet: boolean }
interface RawSection { heading: string; page: number; blocks: Block[]; isDefault: boolean }

function emphasisOf(l: Line): string[] {
  const out: string[] = []
  let run = ''
  for (const s of l.spans) {
    if (s.bold || s.italic) run += s.text
    else { if (run.trim()) out.push(run.trim()); run = '' }
  }
  if (run.trim()) out.push(run.trim())
  return out
}

export function buildChapter(lines: Line[], pages: number, fileName: string): Chapter {
  const clean = cleanLines(lines, pages)
  const body = bodySize(clean)
  const heads = clean.map((l) => isHeading(l, body))
  const firstPage = clean[0]?.page ?? 1

  let titleIdx = -1
  clean.forEach((l, i) => {
    if (heads[i] && l.page === firstPage && (titleIdx < 0 || l.size > clean[titleIdx].size)) titleIdx = i
  })
  const stem = fileName.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || 'Chapter'
  const title = titleIdx >= 0 ? clean[titleIdx].text : stem

  const raw: RawSection[] = []
  let block: Block | null = null
  let afterFormula = false
  clean.forEach((l, i) => {
    if (i === titleIdx) { block = null; return }
    if (heads[i]) {
      raw.push({ heading: l.text, page: l.page, blocks: [], isDefault: false })
      block = null
      afterFormula = false
      return
    }
    if (!raw.length) raw.push({ heading: title, page: l.page, blocks: [], isDefault: true })
    const sec = raw[raw.length - 1]
    const bullet = BULLET.test(l.text)
    const em = emphasisOf(l)
    // a formula on its own line (a display equation) is a block of its own, and so is what follows it
    const formula = isFormula(l.text)
    const fresh = formula || afterFormula
    afterFormula = formula
    if (!block || fresh || bullet || l.gapBefore >= 1 || l.page !== block.page) {
      block = { text: l.text, page: l.page, emphasis: em, bullet }
      sec.blocks.push(block)
    } else {
      block.text += ` ${l.text}`
      block.emphasis.push(...em)
    }
  })

  const sections: Section[] = []
  for (const sec of raw) {
    const points: Point[] = []
    const used = new Set<number>()
    sec.blocks.forEach((b, j) => {
      if (used.has(j)) return
      const sentences = b.bullet ? [b.text.replace(BULLET, '').trim()] : splitSentences(b.text)
      for (const s of sentences) {
        let p = classify(s, b.emphasis.filter((e) => hasWord(s, e)))
        if (p?.kind === 'list' && !p.items?.length) {
          const items: string[] = []
          for (let k = j + 1; k < sec.blocks.length && sec.blocks[k].bullet && items.length < 8; k++) {
            items.push(sec.blocks[k].text.replace(BULLET, '').trim())
            used.add(k)
          }
          if (items.length) p = { ...p, items }
          else {
            const em = emphasisIn(s, b.emphasis)
            p = em && s.length >= 25 ? { kind: 'term', text: s, term: em } : null
          }
        }
        if (p) points.push({ ...p, page: b.page })
      }
    })
    const seen = new Set<string>()
    const unique = points.filter((p) => !seen.has(p.text) && seen.add(p.text))
    unique.sort((a, b) => ORDER[a.kind] - ORDER[b.kind])
    if (sec.isDefault && !unique.length) continue
    sections.push({ heading: sec.heading, page: sec.page, points: unique.slice(0, MAX_POINTS) })
  }

  return { title, pages, chars: clean.reduce((n, l) => n + l.text.length, 0), sections }
}
