# Hexnote

**Notes that link themselves. By [Hextrove](https://hextrove.pages.dev).**

Write anything. When one note mentions another note's title, Hexnote turns those words into a link, shows you why notes are related, and draws a map of everything you know.

Hexnote runs entirely on your computer. No account, no internet connection, no tracking. Every note is a plain Markdown file you own.

## Download

Get the latest version from **[hextrove.pages.dev](https://hextrove.pages.dev/#apps)** or the [Releases page](https://github.com/Sambit1110/hexnote/releases/latest).

| Platform | File |
|---|---|
| Mac (Apple silicon and Intel) | [Hexnote-mac.dmg](https://github.com/Sambit1110/hexnote/releases/latest/download/Hexnote-mac.dmg) |
| Windows 10 and 11 | [Hexnote-windows-setup.exe](https://github.com/Sambit1110/hexnote/releases/latest/download/Hexnote-windows-setup.exe) |
| Linux: Ubuntu, Debian (small) | [Hexnote-linux.deb](https://github.com/Sambit1110/hexnote/releases/latest/download/Hexnote-linux.deb) |
| Linux: any distribution | [Hexnote-linux.AppImage](https://github.com/Sambit1110/hexnote/releases/latest/download/Hexnote-linux.AppImage) |

**First launch.** Hexnote is in beta and not code-signed yet, so your computer asks once:

- **Mac:** "Apple could not verify…". Open System Settings → Privacy & Security → **Open Anyway**. Then allow access to your Documents folder when asked; that's where your notes live.
- **Windows:** "Windows protected your PC". Click **More info** → **Run anyway**.
- **Linux:** `sudo apt install ./Hexnote-linux.deb`, or make the AppImage executable (`chmod +x Hexnote-linux.AppImage`) and open it.

## What it does

- **Notes link themselves.** Mention another note's title ("Reading list") and it becomes a link. Type `[[` to link on purpose.
- **Related panel.** Every note shows what mentions it, what it mentions, and which notes share its important words. Each connection says why.
- **Map.** All your notes as dots, every link a line. Busy notes get bigger dots. Click one to open it.
- **Priority.** Mark notes High, Medium or Low. High notes stay at the top, and you can filter by priority.
- **Search everything** with ⌘K.
- **Your files.** Notes are `.md` files in `Documents/Hexnote` (changeable in Settings), readable by any other app. Writes are atomic, deletes go to the Trash, and Hexnote saves before it quits.
- **Keyboard first.** ⌘N new note · ⌘K search · ⌘M map · ⌘1/2/3 priority (⌘0 clears) · ⌘, settings. Use Ctrl on Windows and Linux.

## Notes from a chapter (new in 0.2)

- **Drop in a chapter.** A PDF, or photos of the pages (JPG, PNG, WebP), up to 120 pages. Click **From a chapter** or drag the file onto the window.
- **Revision notes in seconds.** Hexnote finds the headings, definitions, formulas, lists and key terms, and copies them into a new note. Nothing is made up: every line comes from the book.
- **Page links.** Every line ends with its page number. ⌘-click it (Ctrl-click on Windows and Linux) to see the original page, with that line highlighted.
- **Flashcards, made for you.** Each note ends with cards built from its definitions, terms and lists. Write your own anywhere: `Question :: Answer` on its own line.
- **Revise every day.** The Revise tab shows the cards due today. Press Space to see the answer, then 1 Forgot, 2 Hard or 3 Easy. Cards you know come back less often (up to every 90 days); new cards are limited to 20 a day.
- **Scans work too.** Pages without text, and photos, are read by a text reader built into the app. Still nothing leaves your computer.
- The original file is kept beside your notes in `.sources`, so page links keep working.

## Develop

Requires Node.js 20.19+ and Rust (stable).

```bash
npm install
npm run tauri dev     # run the app
npm test              # run the tests
npm run tauri build   # build an installer for this computer
```

## License

[MIT](LICENSE) © 2026 Hextrove
