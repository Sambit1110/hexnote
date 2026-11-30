# Hexnote v0.1: design

*Notes that link themselves.* Hextrove's second app.

## Intent

Hextrove's website already promises Hexnote: "Write anything. Hexnote spots the connections between your notes and builds a map of what you know." v0.1 delivers that as a free, offline desktop app for Mac, Windows and Linux.

Why it matters for Hextrove:
- A second polished, shipped app makes Hextrove look like a real studio. Visitors to the new Commission section judge Hextrove by what it has shipped.
- It reuses the stack and release pipeline proven by Hexflow, so it ships fast.

**Who it's for:** students, writers and people who think in notes and want them connected without manual filing. No account, no cloud, no learning curve.

**Success:**
- Someone downloads Hexnote from hextrove.pages.dev and writes a few notes.
- Within minutes they see the notes link on their own (automatic links, a Related panel, a map), and they understand why each link exists.

## Goals

1. **Write.** A clean editor with live Markdown styling for headings, bold, italics, lists, checkboxes, quotes and code.
2. **Notes link themselves (offline, no AI):**
   - **Title mentions:** if a note's text contains another note's title, that phrase renders as a link automatically.
   - **Manual links:** typing `[[` opens a picker of note titles, and `[[Title]]` is a link.
   - **Related panel:** notes that mention this one, notes this one mentions, and notes sharing significant key words. Each comes with its reason ("mentions *Thesis plan*" or "shares: chapter, deadline").
3. **Map.** All notes drawn as dots joined by their links (mentions plus manual links, not keyword similarity). Dot size grows with link count, dot colour follows priority. Click a dot to open the note. Drag to pan, scroll to zoom.
4. **Priority.** Each note is High, Medium, Low or unset.
   - A coloured dot shows in the list and in the editor header.
   - Sidebar filters: All / High / Medium / Low.
   - The list sorts by priority (High first), then by last edited.
   - ⌘/Ctrl+1/2/3 set High/Medium/Low, and ⌘/Ctrl+0 clears it.
5. **Search.** ⌘/Ctrl+K opens instant search over titles and text. Results update as you type, and Enter opens a note.
6. **Your files.**
   - Each note is a plain `.md` file in a folder: `Documents/Hexnote` by default, changeable in Settings.
   - Priority lives in front matter (`priority: high`), so files open cleanly in any Markdown app.
7. **First run.** Three short welcome notes that link to each other, so the map and Related panel aren't empty and teach the idea by example. Users can delete them.
8. **Settings.** Notes folder (with "Show in Finder/Explorer"), theme (System/Light/Dark), and a shortcuts list.
9. **Shortcuts.** ⌘N new note · ⌘K search · ⌘M map · ⌘1/2/3/0 priority · ⌘, settings · Esc closes overlays. Ctrl replaces ⌘ on Windows and Linux.
10. **Brand.** Hextrove look (the colours and Marcellus + Geist type used by Hexflow), light and dark, "Beta" label, hexagon icon with a distinct accent from Hexflow.
11. **Downloads.** Installers on GitHub Releases and live Hexnote download buttons on hextrove.pages.dev.

## Non-goals (v0.1)

Sync between devices, mobile apps, AI or semantic linking, images and attachments, sharing and collaboration, plugins, nested folders or tags (priority is the only metadata), version history, auto-update, code signing.

## Anti-goals (failure even if it "works")

- **Losing a note.** Any write that can leave a half-written file, or a crash that drops typed text, is a failure.
- **Any network request.**
- **Linking that feels random.** Every link and related note must show its reason. Bad matches (common words, very short titles) are worse than none.
- **Slow typing.** Linking and indexing must never lag the editor, even with 1,000 notes.
- **Lock-in.** Notes must stay readable Markdown files.
- Over 20 MB for the Mac and Windows installers (Linux AppImage excepted, as with Hexflow), or a generic look.

## Constraints

- Stack: Tauri 2 + React + TypeScript + Vite + Tailwind, as in Hexflow.
- App id `com.hextrove.hexnote`, version 0.1.0, MIT, public repo `Sambit1110/hexnote`.
- Unsigned builds, with the same first-launch help as Hexflow.
- Release through GitHub Actions with the same draft → build → publish flow as Hexflow. Assets: `Hexnote-mac.dmg` (universal), `Hexnote-windows-setup.exe`, `Hexnote-linux.deb`, `Hexnote-linux.AppImage`.
- CSP allows no network; file access is limited to the chosen notes folder.
- Commits carry no AI co-author lines (the user's rule).

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **Automatic, offline matching** (title mentions + `[[links]]` + shared key words) | Tiny, instant, explainable; matches words, not meaning | **Chosen by the user** |
| On-device AI embeddings | Understands meaning; 100+ MB download, slower, much longer to build | Rejected for v0.1 |
| Manual links only | Simplest, but doesn't deliver "notes that link themselves" | Rejected |

Storage: **one `.md` file per note in a user folder** (chosen: portable, no lock-in) over a single app-managed JSON file (simpler, but traps notes inside the app).

## Decided details

**Linking rules**
- **Title mention:** case-insensitive, whole-word match of another note's title.
  - Titles shorter than 3 characters, or consisting only of common words, never auto-link.
  - Longer titles win over shorter overlapping ones.
  - No matching inside code spans or blocks.
  - A note never links to itself.
- **Note title:** the first `# ` heading if present, otherwise the file name without `.md`. New notes start as "Untitled".
- **File name:** follows the title (slugified, unsafe characters removed, `-2`, `-3` suffixes on clashes). Renaming a title renames the file and updates `[[Old title]]` links in other notes.
- **Shared key words:** each note's significant words, with English stop words removed, weighted by how rare they are across all notes. Two notes are "related" if they share at least 2 significant words. Show at most 8 related notes, strongest first.

**Saving**
- Debounced save while typing (about 0.5 s) and an immediate save on switching notes, closing or quitting.
- Writes are atomic (write a temp file, then rename).
- Saving finishes before the app quits, using Hexflow's proven save-before-quit pattern.

**Outside edits**
- The folder is re-read when the window regains focus.
- If a note open in the editor changed on disk and has no unsaved edits, it reloads silently.
- If it has unsaved edits, the user's version wins and the disk version is kept as `Title (conflict).md`.

**Bad files**
- Unreadable files, or files that aren't UTF-8, are skipped with a quiet notice. They are never overwritten or deleted.
- Non-`.md` files are ignored.

**Delete:** deleting a note moves it to the system Trash, not a permanent delete, after a confirm.

**Priority colours:** High uses a warm red, Medium amber, Low the brand's quiet grey-blue. All are readable in light and dark themes.

## Review focus (what tests must cover)

1. Two notes with overlapping titles ("Plan" and "Thesis plan"), so the longest match wins.
2. Renaming a note updates `[[links]]` everywhere, and its file is renamed without losing content.
3. Editing a file in another app while Hexnote is open, with and without unsaved edits.
4. Quitting mid-typing never loses the last keystrokes.
5. 1,000 notes: typing stays smooth and the map stays usable.
6. Titles with characters that are illegal in file names (`/ : * ? " < > |`), duplicate titles, and empty notes.

## Left to the builder

Editor library (CodeMirror 6 suggested), map rendering (a small force layout on canvas), exact spacing and copy, the welcome-note text, and the stop-word list.
