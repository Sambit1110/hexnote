# Hexnote v0.2: Notes from a chapter, flashcards, daily revision

Status: approved by the owner on 2 Dec 2026 ("yes build"), after the "no AI" decision.

## Intent

Hexnote v0.1 is a plain-text notes app that links notes by itself. v0.2 gives students a reason to install it:
drop in a textbook chapter and get revision notes and flashcards in seconds, then revise a few cards every day.
Hextrove's promise holds: offline, free, nothing uploaded.

The owner ruled out AI ("ai not needed"). So nothing is generated or reworded. Every line Hexnote shows is copied
from the book, and each line links back to its page. That is the selling point: instant, works on any laptop, no
download, and it cannot invent facts.

## Goals

1. **Notes from a chapter.** The student picks or drops a chapter PDF, or photos of printed pages. Hexnote makes a
   normal Hexnote note: an outline of the chapter's topics, with the important lines under each topic. Each line ends
   with a page link.
2. **Page links.** ⌘/Ctrl-clicking `p. 12` opens the original page in a side panel with that line highlighted.
3. **Flashcards.** Made automatically from definitions, key terms and lists. Students can also write their own in
   any note as `Question :: Answer` on one line.
4. **Revise today.** A screen showing the cards due today. The student reveals the answer and marks it Forgot, Hard
   or Easy, which sets when the card comes back (1 day to a few weeks).

## Non-goals

- AI, rewording, summarising in new words, "explain simpler".
- Handwritten notes. The bundled text reader can't read handwriting reliably. Printed pages only.
- Languages other than English. The definition rules are English phrases. Hindi-medium books are out of scope.
- Sync of revision progress between computers.
- Images or diagrams from the book in the note.

## Anti-goals (failure even if it "works")

- Any line in a generated note that isn't in the source. Copying only, apart from the fixed labels Hexnote adds
  ("Formula:", "Types of …").
- Anything leaving the computer, or any download at runtime.
- Breaking v0.1: existing notes, links, the map, search and saving behave exactly as before.
- A flood of 200 new cards on day one. New cards are capped per day.

## Constraints

- Same stack as v0.1: Tauri 2, React 19, Vite, Tailwind 4, CodeMirror 6, Vitest. TDD.
- The text reader and PDF engine are bundled in the app, copied from node_modules at build time. This is the same
  approach as Hexdrop: `pdfjs-dist` (legacy build) and `tesseract.js` with English `best_int` data.
- Notes stay plain Markdown files a person can read and edit in any editor. Cards are plain text inside notes.
- All file access goes through Rust commands that stay inside the notes folder.

## Approaches considered

1. **Offline AI model (rejected by the owner).** Best wording, but a 1 GB download, slow on 8 GB laptops, and it
   can make up facts.
2. **Rules on the book's layout and wording (chosen).** Read the text plus its font size, bold and italic. Find
   headings by size and weight. Pick out sentences by definition phrases, formulas, list cues and bold terms. It's
   instant and exact. It works best on well-laid-out textbooks (NCERT and similar) and less well on messy scans.
3. **Flashcards only, no chapter import.** Smallest build, but loses the "drop a chapter" pitch that makes it
   stand out.

## What gets built

### Reading a chapter
- PDF: pdf.js text with each run's font size and bold/italic. Bold and italic come from the font's flags or
  name (`Bold`, `Black`, `Semibold`, `Heavy`, `Italic`, `Oblique`). Runs are grouped into lines by position.
- Pages with almost no text (scanned PDFs): draw the page and read it with the text reader. Photos of pages are read
  the same way. Text-reader lines have a size (line height) but no bold or italic.
- Limit: 120 pages per import. Longer files get "Pick one chapter rather than the whole book."

### Picking the important lines (pure functions, fully tested)
- Clean-up: drop running headers and footers (the same text on at least half the pages), bare page numbers, and
  join words broken across lines with a hyphen.
- Body text size is the most common size, weighted by characters.
- Heading: at most 12 words and doesn't end in a full stop; and either larger than body text by 15% or more, or
  wholly bold. The largest heading on the first page is the chapter title; otherwise use the file name.
- Lines between headings are joined into paragraphs, split at vertical gaps and bullet starts, then split into
  sentences. Abbreviations (e.g., i.e., Fig., etc., No., single initials) don't end sentences.
- Each sentence may become one point:
  - **Definition:** "is/are called", "is/are known as", "is/are defined as", "is/are termed", "refers to", "means",
    "is the process/study/…", or a bold term followed by is/are. The term is the bold span, else the words after
    called/known as/termed, else the subject (at most 6 words).
  - **Formula:** a short line (≤120 characters) with `=` between letter/number expressions, or with ∝, shown as code.
  - **List:** "types/kinds/features/advantages/disadvantages/properties/characteristics/functions/examples/steps/
    stages/uses/causes/effects of …" plus the bullet or numbered items right after it (up to 8).
  - **Key term:** a sentence containing a bold or italic word or phrase (not the whole sentence).
- At most 12 points per topic, keeping definitions first, then formulas, then lists, then terms; duplicates removed.

### The note it makes
```
---
source: 3f9a0c1e5b7d2a46.pdf
source-name: Chapter 5 - Cell.pdf
---
# The Fundamental Unit of Life

> Notes from **Chapter 5 - Cell.pdf** (14 pages), made 2 Dec 2026. Every line is copied from the book; ⌘-click a page number to see it there.

## 5.2.1 Plasma membrane
- **Osmosis** is the movement of water molecules through a selectively permeable membrane. [p. 3](src:3f9a0c1e5b7d2a46#3)
- Formula: `…` [p. 4](src:3f9a0c1e5b7d2a46#4)
- Types of plastids: chromoplasts; leucoplasts [p. 6](src:…#6)

## Flashcards
What is osmosis? :: Osmosis is the movement of water molecules through a selectively permeable membrane.
Fill in the blank: ____ are known as the powerhouses of the cell. :: Mitochondria
Name the types of plastids. :: chromoplasts; leucoplasts
```
- It is a normal note: it can be edited, linked and searched, and appears on the map.
- When no points are found, the note has the topic outline and says this works best with textbook chapters.
- When almost no text could be read at all, nothing is created and the message says so.

### The original file
- Copied into `<notes folder>/.sources/<id>.<ext>`. The id is the first 16 hex characters of the SHA-256 of the
  bytes, so importing the same file twice keeps one copy. Several photos are saved as `<id>-1.jpg`, `<id>-2.jpg`,
  and so on, with the id taken from the first photo's bytes.
- Deleting a note leaves its source in place (my call: sources are small and other notes may share them).
- The source panel draws the page (PDF) or the photo and highlights the line that best matches the bullet's text.
  It has buttons for the previous and next page. If the file is missing, it says so.

### Flashcards and revision
- A card is any line `Question :: Answer` (space, two colons, space) outside code blocks, with a leading `- `
  allowed. Both sides must be non-empty.
- Card identity: a hash of the lower-cased, whitespace-collapsed question, so editing an answer keeps the progress.
- Progress is stored in Hexnote's settings under `reviews`. Per card it keeps the interval in days, the due date, the
  number of reviews, the number of times forgotten, and the date first seen.
- Scheduling:
  - **Forgot:** the card comes back tomorrow, its interval resets to 1, and it is shown again at the end of
    today's session.
  - **Hard:** a new card comes back in 1 day; otherwise the interval becomes max(1, round(interval × 1.2)).
  - **Easy:** a new card comes back in 3 days; otherwise the interval becomes max(interval + 1,
    round(interval × 2.5)).
  - The interval is never more than 90 days.
- Today's queue: cards already seen and due (oldest first), then up to 20 cards never seen before (from the most
  recently edited notes first).
- Revise screen:
  - It's a third tab, "Revise", next to Notes and Map, with a count of cards due.
  - It shows the question and the note it comes from. "Show answer" (Space) reveals the answer. Then the
    student picks Forgot (1), Hard (2) or Easy (3); each button shows when the card will come back.
  - When the queue is done, it shows how many cards were reviewed and when the next ones are due.
  - With no cards, it explains how to get some.

### Importing
- The sidebar has a "From a chapter" button under New. Dropping a PDF or images anywhere on the window opens the
  same dialog with them. This needs the window's native drag-drop turned off so the web page gets the files.
- The dialog shows a drop area and "Choose file" (PDF, or one or more JPG/PNG/WebP photos), and progress
  ("Reading page 3 of 14"). Cancel stops the import.
- When the import finishes, the new note opens.

### Rust
- `source_save` takes raw bytes with the name in an `x-name` header and writes them atomically into `.sources/`.
- `source_read(name)` returns the bytes.
- Names must match `^[0-9a-f]{16}(-[0-9]{1,3})?\.(pdf|jpg|jpeg|png|webp)$`.
- `.sources/` is a hidden subfolder, so the notes list never shows it.

## Calls I made (the owner can overrule)
- Revision progress lives in app settings, not the notes folder. A synced folder won't carry progress.
- New cards are capped at 20 per day.
- Page links use the `src:` link form and open with ⌘/Ctrl-click, the same way note links open.
- A welcome note "How to revise" with three example cards is added for new users only.
- Version 0.2.0. The site's Hexnote text is updated when it's released.

## Left to the builder
- Exact visual styling within Hexnote's existing look.
- The fuzzy-match method for highlighting a line on the page.
