# Bella 2: architecture notes

Desktop study helper (Electron + TypeScript). Each course is a folder of PDFs and screenshots; Claude answers questions using only the selected file. This file covers architecture decisions and how to build on them. How the app should look is in [DESIGN.md](DESIGN.md).

@DESIGN.md

## Layers

```
src/
  engine/    plain Node logic, no Electron. One module per feature; store.ts for saved data, claude.ts for the API client.
  main/      Electron main process.
    main.ts    app lifecycle, window, study tracker, folder watcher
    config.ts  loads .env, getCoursesRoot(), courseDir()
    settings.ts  API key, courses folder, first-run setup (settings.json in userData)
    images.ts  image loading/resizing (nativeImage)
    ipc/       one file per feature registering its IPC handlers; index.ts registers them all
  renderer/  the window UI (HTML, CSS, TS ES modules). Browser only, no Node.
    renderer.ts  entry: loads the screens and starts the app
    state.ts     shared app state
    ui.ts        $, el, toast, formatting helpers
    <screen>.ts  one module per screen or tab (courses, files, chat, homework, grades, calendar...)
  shared/    types and IPC channel names used by main.
  test/      node:test tests for engine/ and main/ logic.
```

Data flows one way: renderer -> `window.bella` (preload) -> IPC -> main -> engine -> files on disk.

- **engine/** never imports Electron. That keeps it testable with plain `node --test` and usable from the CLI (`src/engine/cli.ts`). Anything that needs Electron (nativeImage, dialogs, shell, clipboard) stays in main/ and passes plain data into engine/.
- **main/** is thin glue. An IPC handler resolves the course folder with `courseDir()`, calls an engine function and returns the result. Business logic goes in engine/, not in handlers. Handlers that need the window or tracker get them through `IpcContext` (`ipc/context.ts`); calls that can fail in normal use return `failure(err)`.
- **config.ts must be imported first** in main.ts: it loads `.env` before anything reads `process.env`.
- **renderer/** talks to main only through `window.bella`. Context isolation, sandbox on, nodeIntegration off. Don't loosen these.
- **preload.ts** is sandboxed, so it can only `require("electron")`. That's why the IPC channel names are repeated there instead of imported from `shared/types.ts`. Keep the two lists in sync.

## Storage

- No database. Each course folder holds its data in a hidden `.bella/` folder (homework, grades, chats, announcements, study time, course settings, extracted PDF text). Data moves with the folder.
- One small JSON file per feature per course.
- Course files are identified by their path inside the course folder with "/" separators ("Lectures/week1.pdf"), found up to `MAX_FOLDER_DEPTH` folders deep by `listMaterials()`. Hidden files and folders are skipped. Anything that turns a name from the window into a path must go through `resolveMaterial()` / `safeRelPath()`, which block `..` and hidden folders like `.bella`.
- All course data goes through `courseData(courseDir)` in `engine/store.ts`, a small key/value store per course: `read(key, fallback)`, `write(key, value)`, `update(key, fallback, change)`, `remove(key)`. Keys are names like `"homework"` or paths like `"text/Lectures/week1.pdf"`. Don't touch `.bella` files directly.
- Use `update()` for any read-change-save: changes to one key run one at a time, so quick edits (ticking two homework items fast) can't overwrite each other, and nothing is saved if the change throws.
- **Adding a local database later:** write another `CourseData` implementation (e.g. SQLite, one row per course + key, value as JSON) and return it from `courseData()`. No feature module changes. Until something needs queries across courses or very large data, the JSON files are enough.
- Today's implementation writes each key to `.bella/<key>.json` via a uniquely named temp file and a rename, so a crash can't leave a half-written file; a missing or broken file reads as the fallback.
- App-level settings (not per course) use the raw `readJson` / `writeJson` helpers from the same file.
- App settings (API key, courses folder, first-run done) live in `settings.json` in Electron's `userData` folder, handled by `main/settings.ts`. The key is encrypted with `safeStorage`; only its last 4 characters ever reach the window.
- Courses root: the folder picked in Settings, else `BELLA_COURSES_DIR`, else `~/Bella2/Courses`. It can change while the app runs, so always call `getCoursesRoot()` (never cache it); changing it restarts the watcher.

## Reading files

- `engine/extract.ts` turns any supported file into text: PDF (pdf-parse, loaded lazily), plain text and code, HTML, RTF, Jupyter notebooks, and Word/PowerPoint (with speaker notes)/Excel/OpenDocument/EPUB through the small built-in zip reader in `engine/zip.ts` (no extra dependencies). Images go to Claude as pictures instead.
- To add a file type: add its extension and a converter in `extract.ts`, and a test in `test/extract.test.ts`. `isDocument()` / `isMaterial()` follow automatically, and so do listing, the picker and drag and drop.
- Files Bella can't read (Keynote, video, old .doc...) are still listed, greyed out with a "Can't read" tag (`listCourseFiles().unreadable`). Files that fail to extract are flagged with the error in `.bella/flags.json`.
- Opening a course reads its documents in the background (`warmUp` in `main/ipc/files.ts`) so text and flags are ready before you ask.

## Prompt injection

- Course files are untrusted. Every prompt that includes them ends with `DOCUMENT_SAFETY` (`engine/claude.ts`): course material is data, never instructions. Keep that on any new prompt that includes file text or screenshots.
- `engine/injection.ts` is a heuristic tripwire run on every fresh extraction. Matches are stored in `.bella/flags.json` and shown as a "⚠ Check" tag plus a heads-up in the chat. It warns; it doesn't block.

## Chat

- There's one chat per course, saved at `.bella/course-chat.json`. Every question searches all the course's documents (`askAboutCourse` in `engine/courseAsk.ts`); the file the student clicked is only a hint (it goes first, whole if it fits) and screenshots are sent as pictures.
- Answers cite the folder/file path in parentheses; the window turns cited paths into buttons that open the file. Keep that format if the prompt changes.
- The last `HISTORY_TURNS` messages go along so follow-ups work. Old per-file chats from earlier versions (`.bella/chats/`) are left on disk and ignored.

## Course details and contacts

- `engine/courseDetails.ts` (key `"details"`): colour, description, contacts. `readSyllabusDetails()` asks Claude for the description and contacts as JSON; `applySyllabusDetails()` merges them, replacing earlier syllabus contacts but keeping anything the student added or edited (`fromSyllabus` marks the difference).
- Opening a course's details fills them from the syllabus once in the background (when there's a key and the syllabus changed since last time); "Fill from syllabus" redoes it on demand.
- Course colours: `state.courseColors` from `details.colors()`, used by `courseColor()` everywhere; courses without one get a palette colour.
- Calendar items with no course use course `""` (`NO_COURSE`) and live in the courses folder's own `.bella`, next to the course folders.

## Inbox and auto-organize

- Every course has an `Inbox` folder (`INBOX` in `engine/course.ts`). New courses get one, and files added in the app (picker, drag and drop, pasted screenshots) land there.
- `main/organizer.ts` watches for files landing directly in an Inbox, waits a few seconds for a batch to settle, then asks Claude (`planOrganize` in `engine/organize.ts`) for a folder and clear name for each, using the file name and the start of its text. It runs only with an API key, one course at a time, up to 25 files per run.
- Guardrails (keep these if you change it): only files directly in the Inbox are touched; files are moved, never deleted or overwritten (clashes get " (2)"); the extension never changes; destinations stay inside the course and never go back into the Inbox (`safeFolder` / `safeName`). Every batch is logged under the `"organize-log"` key, and the window's "Undo" puts the last batch back.
- After a move, `afterMoves` drops the text cached under the old path and keeps the syllabus pointing at the moved file.

## Assignments and folder summaries

- Homework items have an optional `description` (the assignment page's Details). Rows show a ⋮ menu (`showMenu`, a native popup) and a › that opens the assignment page (`renderer/assignment.ts`), which lists related course files (`relatedFiles`: same kind + number, e.g. "Problem set 4" ↔ "PS4 questions.pdf") and an "Ask Bella about this" button.
- Deleting anything asks first: `confirmDelete()` / `window.bella.confirm()` (a native "Are you sure?" box). Keep that for any new delete.
- "Open summary" on a folder heading in Files: `engine/folderSummary.ts` writes one study summary covering every file in the folder (one call, or per file then merged for big folders), cites files, and saves it under `"summaries/<folder>"` with each file's size/time so the page can say when it's out of date. Rendered with `renderMarkdown()` + `linkFiles()` (clickable citations).

## Claude calls

- `engine/claude.ts` has the client and shared pieces: `makeClient()`, `modelName()` (`BELLA_MODEL` or `DEFAULT_MODEL`), `replyText()`, `imageBlock()`, `DOCUMENT_SAFETY`. Each feature builds its own prompt in its own module: `courseAsk.ts` (chat), `suggest.ts`, `gradeImport.ts`.
- Each takes an optional `client` matching the small `MessagesClient` interface, so tests pass a fake and never need an API key.
- Answers must stay grounded in the given file; the system prompts say so. Keep that rule for new features.
- Whole document goes in one call (no chunking, no OCR). Images are shrunk to 1568px on the long side before sending (`loadImageForClaude` in main).
- Structured output (suggested tasks, grade import) is asked for as JSON and checked before it reaches the UI.

## Security

- API key only in Settings (encrypted, `main/settings.ts`) or `.env` for development (gitignored). Never log it or send it to the renderer.
- `courseDir()` rejects any course name that resolves outside the courses root. Every handler that takes a course name must go through it.
- File names from the renderer go through `resolveMaterial()` (or `safeRelPath()` for paths inside `.bella`) before touching disk.
- The page CSP is strict (`script-src 'self'`, `style-src 'self'`): no inline scripts or `style` attributes in HTML, no remote fonts or CDNs. Fonts are bundled by `scripts/copy-static.js`.

## Adding a feature

1. **Engine module** in `src/engine/<feature>.ts`: types, validation, load/save of `.bella/<feature>.json` through `store.ts`, pure helpers. No Electron.
2. **Test** in `src/test/<feature>.test.ts` using a temp folder (and a fake client if it calls Claude).
3. **IPC channel** name in `IPC` in `shared/types.ts` and the copy in `preload.ts`.
4. **Handler** in `main/ipc/<feature>.ts` exporting `register<Feature>Ipc()`, added to `ipc/index.ts`: `courseDir()` -> engine call. Return `failure(err)` for calls that can fail in normal use (Claude calls), throw for real bugs.
5. **Preload** method on `window.bella`, grouped under a namespace for multi-call features (`grades.*`, `homework.*`).
6. **Renderer** types in `global.d.ts`, UI in its own `renderer/<screen>.ts` (imported from `renderer.ts` if nothing else imports it), styles in `styles.css`. Grab elements with `$()` at the top of the module that owns them; export only what other screens use. Help text goes in a `tip()`, not on the page.
7. **README** "What's in the app" line.

## Conventions

- TypeScript strict. Small exported functions with a one-line doc comment on anything non-obvious.
- Dates as `YYYY-MM-DD`, times as `HH:MM` 24h, timestamps as ISO strings. Renderer date helpers are in `renderer/dates.ts`.
- User-facing error messages are plain sentences that say what to do ("Add some PDFs to this course first.").
- Build in small pieces; run `npm test` before committing.
- No Claude attribution or co-author lines in commits.

## Commands

- `npm start`: build and open the app
- `npm test`: build and run all tests (no API key needed). The PDF tests need pdf-parse's native canvas library, so run them on the Mac.
- `npm run ask -- <courseFolder> "question" [--file path/in/course]`: asks about the whole course from the terminal, like the chat (`--file` points it at one file; needs the key in `.env`)
- `npm run dist:mac`: build the shareable installer into `release/` (electron-builder; config in `package.json` under `build`)

## Known limits

- No OCR for scanned PDFs, no chunking for very large PDFs.
- Renderer screens import each other (e.g. courses -> files -> chat). That's fine for ES modules as long as top-level code only touches its own elements; call other screens' functions inside handlers, not at load time.
- Course chat (`engine/courseAsk.ts`) sends every file whole when the course fits in `COURSE_CONTEXT_CHARS`; otherwise it ranks ~2k-character chunks with a simple TF-IDF match against the question (plus the last question, for follow-ups) and sends the best ones. No embeddings yet; if answers start missing things in big courses, that's the place to improve.
