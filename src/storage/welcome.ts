/** Written into an empty notes folder on first launch, so the map and Related panel teach by example. */
export const WELCOME_NOTES: Record<string, string> = {
  'welcome-to-hexnote.md': `---
priority: high
---
# Welcome to Hexnote

Write anything here. Hexnote links your notes by itself: when one note mentions another note's title, the words turn into a link.

Read How linking works next, then try Priorities and the map.

- ⌘N makes a new note
- ⌘K searches everything
- ⌘M opens the map

These notes are yours to edit or delete.
`,
  'how-linking-works.md': `# How linking works

Mention a note's title and it links itself, like this: Welcome to Hexnote.

To link on purpose, type two square brackets and pick a note: [[Priorities and the map]].

The Related panel on the right lists notes that mention this one, notes this one mentions, and notes that share important words with it. It always says why.
`,
  'priorities-and-the-map.md': `---
priority: low
---
# Priorities and the map

Mark any note High, Medium or Low with ⌘1, ⌘2 or ⌘3 (⌘0 clears it). High notes stay at the top of the list.

Press ⌘M to see the map: every note is a dot, and every link is a line. Busy notes get bigger dots.

Go back to Welcome to Hexnote whenever you like.
`,
  'how-to-revise.md': `# How to revise

Write a flashcard on its own line: the question, two colons, then the answer. Open Revise at the top to go through the cards due today.

What does ⌘K do in Hexnote? :: It searches all your notes.
How do you link to a note on purpose? :: Type two square brackets and pick the note.
What does a High priority do? :: Keeps the note at the top of the list.

Got a textbook chapter as a PDF? Click From a chapter at the bottom left. Hexnote copies its headings, definitions, formulas and key terms into a note, with flashcards, and every line links back to its page.

Start again from Welcome to Hexnote whenever you like.
`,
}
