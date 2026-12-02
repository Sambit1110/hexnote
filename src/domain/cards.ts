/** Flashcards live inside notes as plain lines: `Question :: Answer`. */
export interface NoteCard {
  id: string
  question: string
  answer: string
  file: string
  /** Line number in the note body, from 0. */
  line: number
}

const CARD = /^\s*(?:[-*]\s+)?(.+?)\s::\s(.+?)\s*$/
const FENCE = /^\s*```/

/** A short, stable id from the question, so editing the answer (or its spacing) keeps the card's progress. */
export function cardId(question: string): string {
  const s = question.toLowerCase().replace(/\s+/g, ' ').trim()
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

export function parseCards(body: string, file: string): NoteCard[] {
  const out: NoteCard[] = []
  let inCode = false
  body.split(/\r?\n/).forEach((text, line) => {
    if (FENCE.test(text)) { inCode = !inCode; return }
    if (inCode) return
    const m = CARD.exec(text)
    if (!m) return
    const question = m[1].trim()
    const answer = m[2].trim()
    if (!question || !answer) return
    out.push({ id: cardId(question), question, answer, file, line })
  })
  return out
}
