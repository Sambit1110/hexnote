import { describe, expect, it } from 'vitest'
import { cardId, parseCards } from './cards'

describe('parseCards', () => {
  it('reads Question :: Answer lines, with or without a bullet', () => {
    const cards = parseCards('# T\nWhat is X? :: X is Y\n- Q2 :: A2\n', 'a.md')
    expect(cards.map((c) => [c.question, c.answer, c.line, c.file])).toEqual([
      ['What is X?', 'X is Y', 1, 'a.md'],
      ['Q2', 'A2', 2, 'a.md'],
    ])
    expect(cards[0].id).toBe(cardId('What is X?'))
  })

  it('ignores code blocks, lines without spaces around ::, and empty sides', () => {
    const body = ['```', 'In :: code', '```', 'a::b', ' :: answer', 'question ::  ', 'std::vector is C++'].join('\n')
    expect(parseCards(body, 'a.md')).toEqual([])
  })
})

describe('cardId', () => {
  it('ignores case and extra spaces, so editing spacing keeps progress', () => {
    expect(cardId('What  is X?')).toBe(cardId('what is x?'))
    expect(cardId('What is X?')).toHaveLength(8)
    expect(cardId('What is X?')).not.toBe(cardId('What is Y?'))
  })
})
