# Hexnote v0.2 Notes from a Chapter: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn a textbook chapter (PDF or page photos) into a Hexnote note of copied key lines with page links and flashcards, then add a daily "Revise" screen.

**Architecture:**
- Readers (pdf.js, tesseract.js) turn files into `Line`s carrying size and bold/italic.
- Pure domain functions pick headings and points and write Markdown.
- Cards are `Question :: Answer` lines parsed from any note. Their progress lives in app config under `reviews`.
- The original file is copied to `.sources/` through two new Rust commands. A side panel shows the page.

**Tech Stack:** Tauri 2, React 19, TypeScript, CodeMirror 6, Vitest + Testing Library, pdfjs-dist 6 (legacy build), tesseract.js 7 with `@tesseract.js-data/eng` best_int, pdf-lib (tests only).

**Spec:** `docs/superpowers/specs/2026-12-02-hexnote-v02-chapter-notes-design.md`

## Global Constraints

- No AI, no network at runtime. Every point's text is a substring of the source text, apart from the fixed labels `Formula: ` and `<Cue> of <x>: `.
- English rules only. Max 120 pages per import. Max 12 points per topic, ordered definition > formula > list > term.
- Heading: ≤12 words, not ending in `.`, and (size ≥ body×1.15 or wholly bold).
- Card line: `Question :: Answer` (space, two colons, space), optional leading `- `, outside code fences, both sides non-empty.
- Schedule:
  - Forgot → interval 1, due tomorrow, lapses+1, re-shown in this session.
  - Hard → new 1, else max(1, round(i×1.2)).
  - Easy → new 3, else max(i+1, round(i×2.5)).
  - Cap 90.
  - New cards: 20 per day.
- Source names match `^[0-9a-f]{16}(-[0-9]{1,3})?\.(pdf|jpg|jpeg|png|webp)$` and live in `<notes folder>/.sources/`.
- Page link form: `[p. N](src:<id>.<ext>#N)`. For images, page N is file `<id>-N.<ext>`.
- Commits use the owner's git identity with no co-author trailer.
- v0.1 behaviour (saving, links, map, search, conflicts) is unchanged. The whole existing suite stays green.

## Review Focus

1. **Scanned PDF with no text layer:** pages with <20 characters of text are read by the text reader, not skipped. Test in Task 4.
2. **Two-column textbook pages:** runs at the same height but far apart (gap > 3× font size) become separate lines, so sentences don't interleave. Test in Task 4.
3. **Cards inside code blocks and lines with URLs:** ignored. Test in Task 1.
4. **Importing the same file twice:** one source copy, two notes (`…-2.md`). Test in Task 6.
5. **A whole book (>120 pages) or an unreadable file:** clear message, no note created. Test in Task 6.

---

### Task 1: Flashcards and scheduling (domain)

**Files:** Create `src/domain/cards.ts`, `src/domain/review.ts`. Test `src/domain/cards.test.ts`, `src/domain/review.test.ts`.

**Interfaces — Produces:**
```ts
// cards.ts
export interface NoteCard { id: string; question: string; answer: string; file: string; line: number }
export function cardId(question: string): string          // FNV-1a 32-bit hex (8 chars) of lower-cased, whitespace-collapsed question
export function parseCards(body: string, file: string): NoteCard[]
// review.ts
export type Grade = 'forgot' | 'hard' | 'easy'
export interface ReviewState { interval: number; due: string; reps: number; lapses: number; first: string }
export type Reviews = Record<string, ReviewState>
export function dayOf(d: Date): string                     // local YYYY-MM-DD
export function addDays(day: string, n: number): string
export function schedule(prev: ReviewState | undefined, grade: Grade, today: string): ReviewState
export function queue(cards: NoteCard[], reviews: Reviews, today: string, newLimit?: number): NoteCard[] // default 20
export function whenLabel(interval: number): string        // 1 → 'tomorrow', n<14 → 'in n days', else 'in n weeks' (round n/7)
```

- [ ] **Step 1: Write failing tests**
  - `parseCards('# T\nWhat is X? :: X is Y\n- Q2 :: A2\n', 'a.md')` → 2 cards: questions `What is X?` and `Q2`, `line` 1 and 2.
  - Ignored inputs (Review Focus 3):
    - card lines inside a ``` fence
    - `see http://x.y :: z`, which has no space before `::`, so it's fine either way; assert `a::b` gives 0 cards
    - ` :: answer` with an empty question
  - `cardId('What  is X?') === cardId('what is x?')`; length 8.
  - Schedule:
    - `schedule(undefined,'easy','2026-12-02')` → `{interval:3, due:'2026-12-05', reps:1, lapses:0, first:'2026-12-02'}`
    - hard on new → interval 1
    - easy on interval 10 → 25
    - hard on 10 → 12
    - forgot on 10 → interval 1, due tomorrow, lapses 1
    - easy on 60 → 90 (cap)
    - `first` is kept from prev
  - Queue:
    - due-seen cards come first, oldest due first; then new cards in input order, capped by newLimit minus states whose `first === today`
    - cards due in the future are excluded
  - `addDays('2026-12-31',1) === '2027-01-01'`
  - `whenLabel(1)='tomorrow'`, `whenLabel(3)='in 3 days'`, `whenLabel(21)='in 3 weeks'`
- [ ] **Step 2:** `npx vitest run src/domain/cards.test.ts src/domain/review.test.ts` → FAIL (modules missing).
- [ ] **Step 3:** Implement. Card regex per line: `/^\s*(?:[-*]\s+)?(.+?)\s::\s(.+?)\s*$/`. Track fences with `/^\s*```/`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** `git commit -m "feat: flashcards in notes and spaced revision schedule"`

### Task 2: Picking the important lines (domain)

**Files:** Create `src/domain/extract.ts`. Test `src/domain/extract.test.ts`.

**Interfaces — Produces:**
```ts
export interface Span { text: string; bold: boolean; italic: boolean }
export interface Line { page: number; text: string; size: number; spans: Span[]; gapBefore: number } // gapBefore in line-heights (0 = tight); first line on a page = 2
export type PointKind = 'definition' | 'formula' | 'list' | 'term'
export interface Point { kind: PointKind; text: string; page: number; term?: string; items?: string[]; cue?: string; subject?: string }
export interface Section { heading: string; page: number; points: Point[] }
export interface Chapter { title: string; pages: number; chars: number; sections: Section[] }
export function cleanLines(lines: Line[], pages: number): Line[]
export function bodySize(lines: Line[]): number
export function isHeading(line: Line, body: number): boolean
export function splitSentences(text: string): string[]
export function classify(sentence: string, emphasis: string[]): Omit<Point, 'page'> | null
export function buildChapter(lines: Line[], pages: number, fileName: string): Chapter
```

- [ ] **Step 1: Write failing tests** (helper `L(text, {page, size=10, bold=false, gap=0})`)
  - `cleanLines`:
    - drops `Science 47` repeated on ≥ half of 4 pages, and lone `12`
    - joins `photo-` + `synthesis is…` into `photosynthesis is…`
  - `bodySize` picks 10 when most characters are at size 10 and a few at 16.
  - `isHeading`:
    - true for `5.2 Plasma Membrane` at size 12 with body 10
    - true for a wholly bold 10pt line `Cell Wall`
    - false for a bold line ending in `.`
    - false for a 14-word large line
  - `splitSentences('Cells are small, e.g. bacteria. Fig. 5.1 shows them. They grow.')` → 2 sentences: the first two sentences join because `Fig.` doesn't end a sentence (assert exact strings).
  - `classify`:
    - `Osmosis is the movement of water…` with emphasis `['Osmosis']` → definition, term `Osmosis`
    - `The organelles are called plastids.` → definition, term `plastids`
    - `Mitochondria are known as the powerhouses of the cell.` → definition, term `Mitochondria`
    - `v = u + at` → formula
    - `There are two types of plastids: chromoplasts and leucoplasts.` → list, cue `Types`, subject `plastids`, items `['chromoplasts','leucoplasts']`
    - sentence with emphasis `['nucleus']` and no definition phrase → term `nucleus`
    - plain sentence → null
  - `buildChapter`:
    - title = largest heading on page 1; sections follow headings with the right page
    - list cue followed by bullet lines `• Chromoplasts`, `(b) Leucoplasts` → items from bullets (max 8)
    - a section with 15 candidate points keeps 12 (definitions first)
    - no headings → one section with heading = title
    - every point's `text` (and every list item) is a substring of the joined source text
- [ ] **Step 2:** `npx vitest run src/domain/extract.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
  - Paragraphs break on: a heading, `gapBefore ≥ 1`, a page change, or a bullet start `/^(?:[•▪●◦\-–*]|\(?[a-z0-9ivx]{1,4}[.)])\s+/i`.
  - Abbreviations that don't end a sentence: `e.g. i.e. etc. fig. no. vs. dr. mr. mrs. st. approx.` and single capital initials.
  - Definition term order: emphasis span inside the sentence, else the words after `called|known as|termed|defined as` up to punctuation, else the subject before `is|are|refers|means` (≤6 words).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** `git commit -m "feat: pick headings, definitions, formulas, lists and key terms from chapter text"`

### Task 3: The note and its flashcards (domain)

**Files:** Create `src/domain/chapterNote.ts`. Test `src/domain/chapterNote.test.ts`.

**Interfaces:**
- Consumes: `Chapter`, `Point` (Task 2); `parseCards` (Task 1) in tests.
- Produces:
```ts
export interface Card { question: string; answer: string }
export interface SourceInfo { target: string; name: string }   // target e.g. '3f9a0c1e5b7d2a46.pdf'; name = original file name
export function cardsFor(ch: Chapter): Card[]
export function chapterMarkdown(ch: Chapter, src: SourceInfo, today: Date): string
export function sourceFileFor(target: string, page: number): string // pdf → target; image → `${id}-${page}.${ext}`
export interface SourceLink { from: number; to: number; target: string; page: number }
export function sourceLinks(body: string): SourceLink[]         // finds [p. N](src:target#N) spans
```

- [ ] **Step 1: Write failing tests**
  - Cards:
    - definition with term `Osmosis` → `What is osmosis? :: <sentence>`; plural verb `are` → `What are …?`
    - term point → `Fill in the blank: ____ <rest> :: <term>`, with the term's first occurrence blanked
    - list → `Name the types of plastids. :: chromoplasts; leucoplasts`
    - formulas give no card
    - ` :: ` inside text becomes ` : `
  - `chapterMarkdown` output:
    - starts with front matter `source: <target>` / `source-name: <name>`, then `# <title>`
    - has a `> Notes from **<name>** (<n> pages), made 2 Dec 2026. …` line and `## <heading>` per section
    - bullets: definitions bold the term; formulas render as ``Formula: `…` ``; lists as `<Cue> of <subject>: a; b`
    - each bullet ends with `[p. N](src:<target>#N)`
    - ends with `## Flashcards` and card lines that `parseCards` reads back, in the same count
  - Zero points → no `## Flashcards`, plus the line `Hexnote found no definitions or key terms here. It works best with textbook chapters.`
  - `sourceFileFor('ab12…cd.jpg', 3) === 'ab12…cd-3.jpg'`; pdf unchanged.
  - `sourceLinks` finds both links in a two-link body with correct offsets.
- [ ] **Step 2:** `npx vitest run src/domain/chapterNote.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Date format `d MMM yyyy`, English month short names.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat: write chapter notes with page links and flashcards"`

### Task 4: Reading PDFs and photos

**Files:**
- Create `src/chapter/readPdf.ts`, `src/chapter/ocr.ts`, `scripts/vendor.mjs`. Test `src/chapter/readPdf.test.ts` (`// @vitest-environment node`).
- Modify `package.json` (deps: `pdfjs-dist@^6.5.438`, `tesseract.js@^7`, `@tesseract.js-data/eng@^1`; dev `pdf-lib`; scripts `"vendor": "node scripts/vendor.mjs"`, `"predev"`/`"prebuild"` run vendor), `.gitignore` (`public/vendor`).
- Modify `src-tauri/tauri.conf.json`: CSP = Hexdrop's CSP, `dragDropEnabled: false` on the main window.

**Interfaces:**
- Consumes: `Line`, `Span` (Task 2).
- Produces:
```ts
export interface TextRun { str: string; x: number; y: number; size: number; width: number; bold: boolean; italic: boolean }
export function linesFromRuns(runs: TextRun[], page: number): Line[]      // pure
export interface OcrLine { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }
export function linesFromOcr(lines: OcrLine[], page: number): Line[]      // pure; size = bbox height
export interface ReadOptions { progress?(done: number, total: number): void; signal?: AbortSignal; ocr?(canvas: HTMLCanvasElement): Promise<OcrLine[]> }
export interface ReadResult { lines: Line[]; pages: number }
export async function readPdf(bytes: Uint8Array, opts?: ReadOptions): Promise<ReadResult>   // throws Error('TOO_LONG') over 120 pages; password → friendly message
export async function readImages(images: Uint8Array[], opts?: ReadOptions): Promise<ReadResult>
// ocr.ts
export async function recogniseLines(canvas: HTMLCanvasElement): Promise<OcrLine[]>
export async function imageToCanvas(bytes: Uint8Array, maxSide?: number): Promise<HTMLCanvasElement>
```

- [ ] **Step 1: Write failing tests**
  - `linesFromRuns`:
    - runs at y 700 and 699 → one line, ordered by x
    - two runs at the same y with a gap > 3×size → two lines (Review Focus 2)
    - `gapBefore` ≈ 1.5 for a paragraph gap; spans keep bold
  - `linesFromOcr`: size = bbox height; `gapBefore` from the vertical gap.
  - `readPdf` (node environment), on a pdf-lib PDF with a 18pt `Helvetica-Bold` heading and 10pt Helvetica body: the heading line has size≈18 and `spans[0].bold === true`; body bold false; `pages === 1`.
  - A 2-page PDF with page 2 blank calls the `ocr` option once for page 2 (Review Focus 1). Supply a fake that returns one `OcrLine`, and drawing is stubbed through an injectable `draw` in node: give `readPdf` an internal `opts.drawPage` hook used only by tests.
  - A 121-page PDF rejects with `TOO_LONG`.
- [ ] **Step 2:** `npx vitest run src/chapter/readPdf.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
  - Bold and italic: call `page.getOperatorList()`, then `page.commonObjs.get(item.fontName)`. Use its `bold`/`black`/`italic` flags or a name match `/bold|black|heavy|semibold|demi/i` and `/italic|oblique/i`.
  - Run size: `Math.hypot(t[2], t[3])`.
  - Pages with <20 characters of text: draw at scale 2 and run `opts.ocr ?? recogniseLines`.
  - OCR setup: copy Hexdrop's tesseract worker setup.
  - Vendor script: same files as Hexdrop minus mediapipe.
- [ ] **Step 4:** PASS, and `npm run build` succeeds.
- [ ] **Step 5:** `git commit -m "feat: read chapter text with size and bold from PDFs and photos, offline"`

### Task 5: Keeping the original file (Rust + adapter)

**Files:**
- Create `src-tauri/src/sources.rs` (with `#[cfg(test)]`).
- Modify:
  - `src-tauri/src/notes.rs`: commands `source_save(request)` and `source_read(name)`, using the folder from `NotesState`
  - `src-tauri/src/lib.rs`: register
  - `src/storage/adapter.ts`: interface + memory
  - `src/storage/tauriAdapter.ts`
- Test: `src/storage/adapter.test.ts` (extend) and the Rust tests.

**Interfaces — Produces:**
```rust
pub fn valid_source_name(name: &str) -> bool
pub fn save(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<()>   // dir = notes folder; writes .sources/name atomically, creates .sources
pub fn read(dir: &Path, name: &str) -> std::io::Result<Vec<u8>>
```
```ts
// NotesAdapter additions
saveSource(name: string, bytes: Uint8Array): Promise<void>
readSource(name: string): Promise<Uint8Array | null>   // null when missing
// MemoryAdapter: sources: Map<string, Uint8Array>
```

- [ ] **Step 1: Write failing tests**
  - Rust `valid_source_name`:
    - true: `3f9a0c1e5b7d2a46.pdf`, `3f9a0c1e5b7d2a46-12.jpg`
    - false: `../x.pdf`, `3F9A….pdf` (uppercase), `abc.pdf`, `…exe`, `…-1234.png`
  - Rust `save` then `read` round-trips, and `.sources` doesn't appear in `notes_fs::list`.
  - TS: memory adapter `saveSource` then `readSource` returns the same bytes; a missing name returns null.
- [ ] **Step 2:** `cd src-tauri && cargo test` and `npx vitest run src/storage` → FAIL.
- [ ] **Step 3:** Implement.
  - `source_save` reads the raw body (`InvokeBody::Raw`) and a percent-decoded `x-name` header, as Hexdrop's `save_output` does.
  - `source_read` returns `tauri::ipc::Response`. A missing file errors with `"missing"`, which tauriAdapter maps to null.
  - `tauriAdapter.saveSource` = `invoke('source_save', bytes, { headers: { 'x-name': encodeURIComponent(name) } })`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat: keep a copy of each imported chapter in .sources"`

### Task 6: Import flow (orchestration, dialog, sidebar, drop)

**Files:**
- Create:
  - `src/chapter/importChapter.ts`
  - `src/components/ChapterDialog.tsx`
- Modify:
  - `src/app/useHexnote.ts`: add `addNote(text: string): string`, which returns the new file name
  - `src/components/Sidebar.tsx`: "From a chapter" button
  - `src/App.tsx`: dialog overlay, window drop
- Test:
  - `src/chapter/importChapter.test.ts`
  - `src/components/chapterDialog.test.tsx`
  - extend `src/app/App.test.tsx`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces:
```ts
export interface PickedFile { name: string; bytes: Uint8Array }
export interface ImportDeps { adapter: Pick<NotesAdapter, 'saveSource'>; readPdf: typeof readPdf; readImages: typeof readImages; today?: Date }
export async function sourceId(bytes: Uint8Array): Promise<string>   // first 16 hex of SHA-256 (crypto.subtle)
export async function importChapter(files: PickedFile[], deps: ImportDeps, opts?: ReadOptions): Promise<{ text: string; title: string }>
// errors (Error.message, shown as-is):
// 'Pick one chapter rather than the whole book (120 pages at most).'
// 'Hexnote couldn’t read any text in this file.'          (chars < 200)
// 'Choose a PDF, or photos of pages (JPG, PNG or WebP).'
// addNote(text): parses with parseNote, picks fileNameFor(title), selects it and saves it
```

- [ ] **Step 1: Write failing tests**
  - `importChapter` with fake readers returning fixture lines:
    - result text starts with `---\nsource: <16hex>.pdf`
    - `adapter.saveSource` called once with `<id>.pdf`
    - photos → `<id>-1.jpg`, `<id>-2.jpg`
    - `TOO_LONG` → the book message (Review Focus 5)
    - fewer than 200 chars → the no-text message
    - a `.docx` name → the type message
  - Same bytes twice → same id (Review Focus 4).
  - App test: two imports of the same file produce two notes (`<slug>.md`, `<slug>-2.md`) and the memory adapter holds one source.
  - Dialog test:
    - "Choose file" input accepts `.pdf,image/png,image/jpeg,image/webp` with `multiple`
    - while running it shows `Reading page 3 of 14`; Cancel aborts (the `signal` is aborted)
    - an error message is shown in `role="alert"`
  - Sidebar: the button "From a chapter" opens the dialog.
- [ ] **Step 2:** `npx vitest run src/chapter src/components/chapterDialog.test.tsx src/app/App.test.tsx` → FAIL.
- [ ] **Step 3:** Implement. App root handles `dragover` (preventDefault) and `drop`, which opens the dialog with the dropped files. `importChapter` gets the real readers injected from App.
- [ ] **Step 4:** PASS, plus the full `npm test`.
- [ ] **Step 5:** `git commit -m "feat: make notes from a chapter by picking or dropping a file"`

### Task 7: Revise today

**Files:**
- Create:
  - `src/app/useReviews.ts`
  - `src/components/ReviseView.tsx`
- Modify:
  - `src/App.tsx`: `View` gets `'revise'`; nav tab "Revise" with the due count
  - `src/storage/welcome.ts`: add `how-to-revise.md` with 3 cards
- Test: `src/components/revise.test.tsx`.

**Interfaces:**
- Consumes: Task 1; `Item[]` from `useHexnote`.
- Produces:
```ts
export function useReviews(adapter: NotesAdapter): { reviews: Reviews; ready: boolean; grade(id: string, g: Grade): void } // persists JSON under config key 'reviews'
export function ReviseView(props: { cards: NoteCard[]; reviews: Reviews; today: string; titleOf(file: string): string; onGrade(id: string, g: Grade): void; onOpen(file: string): void }): JSX.Element
```

- [ ] **Step 1: Write failing tests**
  - With 2 due cards:
    - shows question 1 and its note title
    - Space (or the "Show answer" button) reveals the answer
    - the buttons read `Forgot · tomorrow`, `Hard · tomorrow`, `Easy · in 3 days` for a new card
    - pressing `3` grades easy and shows card 2
    - forgot puts the card back at the end of the session
    - after the last card: `Done for today` with `Reviewed 2`
  - No cards: text containing `Question :: Answer`.
  - `useReviews` persists to `config.get('reviews')` as JSON after grading.
  - The App nav shows `Revise` with the count of the queue.
- [ ] **Step 2:** `npx vitest run src/components/revise.test.tsx` → FAIL.
- [ ] **Step 3:** Implement. Cards come from `items` sorted by mtime desc → `parseCards`. The session queue is computed once on entering the view.
- [ ] **Step 4:** PASS, plus the full `npm test`.
- [ ] **Step 5:** `git commit -m "feat: Revise today screen with Forgot, Hard and Easy"`

### Task 8: Page links and the source panel

**Files:**
- Create `src/components/SourcePanel.tsx`.
- Modify:
  - `src/components/Editor.tsx`: new prop `sources: SourceLink[]`, decorated `cm-hx-src` with `data-src`/`data-page`; ⌘/Ctrl-click calls `onSource(target, page)`
  - `src/App.tsx`: when a source is open, it replaces the RelatedPanel
- Test: `src/components/sourcePanel.test.tsx`.

**Interfaces:**
- Consumes: `sourceLinks`, `sourceFileFor` (Task 3); `readSource` (Task 5); `openPdf`-style drawing.
- Produces:
```ts
export function bestMatch(pageLines: { text: string }[], wanted: string): number   // index of the line sharing the most words with wanted's first 12 words; -1 if none share ≥3
export function SourcePanel(props: { target: string; page: number; quote: string; load(name: string): Promise<Uint8Array | null>; onPage(p: number): void; onClose(): void }): JSX.Element
```

- [ ] **Step 1: Write failing tests**
  - `bestMatch` picks the right line, and returns -1 with no overlap.
  - SourcePanel with `load` → null shows `The original file isn’t in .sources any more.`
  - Header reads `<target> · page 3`, with prev/next buttons calling `onPage(2)`/`onPage(4)`.
  - Editor: rendering a body with a page link adds an element with `data-src` (jsdom).
- [ ] **Step 2:** `npx vitest run src/components/sourcePanel.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
  - PDF: draw with pdf.js at fit width. Highlight: draw a translucent amber rectangle over the matched text items' boxes; get them from `getTextContent` at panel time, group into lines with `linesFromRuns`-style positions, then use `bestMatch`.
  - Images: show the photo, then OCR and highlight lazily. If OCR is slow, the photo shows without a highlight.
  - Quote = the bullet text before the link.
- [ ] **Step 4:** PASS, plus the full `npm test`.
- [ ] **Step 5:** `git commit -m "feat: open the book page behind any line"`

### Task 9: Version, docs, real-app check

**Files:** Modify `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (version `0.2.0`), `README.md` (feature section).

- [ ] **Step 1:** `npm test` and `cd src-tauri && cargo test` → all pass. Then `npx tauri build --debug --no-bundle` succeeds.
- [ ] **Step 2:** Real-app check with a generated textbook-like PDF:
  - import it → the note opens with headings, points and flashcards
  - ⌘-click a page link → the page is shown, highlighted
  - Revise → grade a card
- [ ] **Step 3:** `git commit -m "chore: Hexnote 0.2.0"`. Release (merge, tag, site text) only after the owner says so.
