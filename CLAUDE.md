# Bella 2: architecture notes

Desktop study helper (Electron + TypeScript). Each course is a folder of files (PDFs, slides, notes, screenshots...); Claude answers questions from the whole course and cites the files, and the app keeps homework, grades, topics, study time and focus sessions around it. This file covers architecture decisions and how to build on them. How the app should look is in [DESIGN.md](DESIGN.md).

@DESIGN.md

## Layers

```
src/
  engine/    plain Node logic, no Electron. One module per feature; store.ts for saved data, claude.ts for the API client,
             courseDocs.ts for "every readable file in a course" and "the syllabus text" (shared by chat, flashcards, details, topics, CLI).
  main/      Electron main process.
    main.ts      app lifecycle, window, study tracker, folder watcher
    config.ts    loads .env, getCoursesRoot(), courseDir()
    settings.ts  API key, courses folder, first-run setup (settings.json in userData)
    tracker.ts   study time (active time in an open course, plus focus rounds)
    watcher.ts / organizer.ts  folder watching and the Inbox auto-sort
    images.ts    image loading/resizing (nativeImage)
    preload.ts   the sandboxed bridge that defines window.bella
    ipc/         one file per feature registering its IPC handlers; index.ts registers them all, context.ts has shared helpers
  renderer/  the window UI (HTML, CSS, TS ES modules). Browser only, no Node.
    renderer.ts  entry: loads the screens and starts the app (on Today)
    state.ts     shared app state
    ui.ts        $, el, toast (and setQuiet), formatting helpers (formatSize, formatDuration, pct), course colours
    dates.ts     date helpers (describeDue, weekStartISO...)
    tips.ts      "?" hover tips
    <screen>.ts  one module per screen or tab (today, focus, progress, courses, courseBanner, files, topics, chat, homework, grades, calendar...)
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

- No database. Each course folder holds its data in a hidden `.bella/` folder (homework, grades, chats, announcements, topics, study time, course details and settings, summaries, extracted text). Data moves with the folder.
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

## Filling things from the syllabus

- Course details and topics both read the syllabus with Claude. The pattern: `readSyllabus(dir)` (`engine/courseDocs.ts`) gives the syllabus in use and its text (or a plain "Mark a syllabus in Files first" error); a `read…` function asks Claude for JSON and a `parse…` function checks it; an `apply…` function merges it into saved data, keeping what the student changed; `fill…FromSyllabus(dir, client?)` chains the three.
- The `…load` handler calls `fillFromSyllabusOnce()` (`main/ipc/context.ts`): the first time a course's syllabus is known (or it changes), it fills in the background once (needs a key; failures aren't retried until the next launch) and then sends `libraryChanged` so the window reloads. A button redoes it on demand through the `…fill` handler.

## Course details and contacts

- `engine/courseDetails.ts` (key `"details"`): colour, description, contacts. `applySyllabusDetails()` replaces earlier syllabus contacts but keeps anything the student added or edited (`fromSyllabus` marks the difference), and only sets the description if the student hasn't written one.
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

## Topics

- `engine/topics.ts` (key `"topics"`): the syllabus schedule (filled like details, above), each topic with `asked` (a chat question matched its key words) and `manual` (your tick or untick, which wins). A refresh keeps progress for topics with the same title.
- `main/ipc/chat.ts` calls `markTopicsFromQuestion` after each answered question. Matching is plain keyword overlap (4-letter word stems, common words ignored), no extra Claude call, so it can be wrong; that's why a manual untick wins.

## Today and the course banner

- `renderer/today.ts` is the home screen (the app opens on it); `renderer/courseBanner.ts` draws the coloured header of a course and redraws whenever homework, grades or files render. Both only read data that already exists (homework, grades, study time, contacts). Homework arrives sorted by due date from the engine, so the renderer doesn't re-sort it.

## Focus mode

- `renderer/focus.ts` runs the timer in the page (it keeps going if you leave; the sidebar shows the countdown). `main/ipc/focus.ts` handles `setFocusCourse`: while a round runs, `StudyTracker` gives every tick to that course, idle or not.
- `engine/flashcards.ts` picks up to 120k characters of course text with `pickCourseContext` (the topic is the query) and asks for up to 8 JSON cards; a card's source is kept only if it's a real file name. Decks aren't saved.
- `ui.setQuiet(true)` holds toasts during a round; the latest one shows when it ends.

## Streaks, XP and badges

- `engine/progress.ts` keeps the app-wide `"progress"` key in the courses folder's own `.bella` (like no-course calendar items): total XP, XP per day, counts (homework, topics, cards, rounds, late rounds) and badges earned (they stay once earned). All the numbers (XP per action, 10 minutes for a streak day, a rest day banked every 7 days, max 2) are constants at the top.
- XP is awarded where the action is confirmed: `main/ipc/homework.ts` (a homework item's done state flips), `main/ipc/topics.ts` (a topic's studied state flips) and `main/ipc/chat.ts` (topics newly studied from a question); the window reports flashcards and focus rounds with `progress.award`. Unticking takes the XP back. Each award goes through `awardAndNotify()` (`main/ipc/progress.ts`), which never throws and sends `progressChanged` so the window shows "+N XP" and new badges.
- Streaks are computed, not stored: a day counts with any XP or 10+ minutes of study across all courses (from each course's study log). `computeStreak()` walks forward through the days; a missed day spends a banked rest day or ends the streak, and an empty today doesn't break it yet. Streak badges are checked when progress loads, since study time alone can earn them.
- `renderer/progress.ts` draws the sidebar streak chip, the progress row on Today and the "+N XP" pop.

## Claude calls

- `engine/claude.ts` has the client and shared pieces: `makeClient()`, `modelName()` (`BELLA_MODEL` or `DEFAULT_MODEL`), `replyText()`, `imageBlock()`, `DOCUMENT_SAFETY`. Each feature builds its own prompt in its own module: `courseAsk.ts` (chat), `suggest.ts`, `gradeImport.ts`, `courseDetails.ts`, `topics.ts`, `organize.ts`, `folderSummary.ts`, `flashcards.ts`.
- Each takes an optional `client` matching the small `MessagesClient` interface, so tests pass a fake and never need an API key.
- Answers must stay grounded in the course files; the system prompts say so. Keep that rule for new features.
- Big courses are cut to fit with `pickCourseContext` (whole files when they fit, best-matching chunks otherwise). No OCR. Images are shrunk to 1568px on the long side before sending (`loadImageForClaude` in main).
- Structured output (suggested tasks, grade import, details, topics, organize plans, flashcards) is asked for as JSON and checked by a `parse…` function before it reaches the UI.

## Security

- API key only in Settings (encrypted, `main/settings.ts`) or `.env` for development (gitignored). Never log it or send it to the renderer.
- `courseDir()` rejects any course name that resolves outside the courses root. Every handler that takes a course name must go through it.
- File names from the renderer go through `resolveMaterial()` (or `safeRelPath()` for paths inside `.bella`) before touching disk.
- The page CSP is strict (`script-src 'self'`, `style-src 'self'`): no inline scripts or `style` attributes in HTML, no remote fonts or CDNs. Fonts are bundled by `scripts/copy-static.js`.

## Adding a feature

1. **Engine module** in `src/engine/<feature>.ts`: types, validation, load/save of `.bella/<feature>.json` through `store.ts`, pure helpers. No Electron. Need course text? Use `loadCourseDocs()` / `readSyllabus()` from `courseDocs.ts`. Filling from the syllabus? Follow "Filling things from the syllabus" above.
2. **Test** in `src/test/<feature>.test.ts` using a temp folder (and a fake client if it calls Claude).
3. **IPC channel** name in `IPC` in `shared/types.ts` and the copy in `preload.ts`.
4. **Handler** in `main/ipc/<feature>.ts` exporting `register<Feature>Ipc()`, added to `ipc/index.ts`: `courseDir()` -> engine call. Return `failure(err)` for calls that can fail in normal use (Claude calls), throw for real bugs.
5. **Preload** method on `window.bella`, grouped under a namespace for multi-call features (`grades.*`, `homework.*`).
6. **Renderer** types in `global.d.ts`, UI in its own `renderer/<screen>.ts` (imported from `renderer.ts` if nothing else imports it), styles in their own section of `styles.css` using the `:root` variables (no new hex values; add a variable if you need a colour). Rules shared by many screens go in "Shared shapes and motion". Grab elements with `$()` at the top of the module that owns them; export only what other screens use. Help text goes in a `tip()` (or `data-tip`), not on the page.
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

- No OCR for scanned PDFs. Features that send one file whole (suggest tasks, syllabus reads) cap the text, so a huge syllabus can get cut off.
- Renderer screens import each other, sometimes both ways (courses -> files -> chat, chat <-> topics, homework <-> today). That's fine for ES modules as long as top-level code only touches its own elements; call other screens' functions inside handlers, not at load time.
- Course chat (`engine/courseAsk.ts`) sends every file whole when the course fits in `COURSE_CONTEXT_CHARS`; otherwise it ranks ~2k-character chunks with a simple TF-IDF match against the question (plus the last question, for follow-ups) and sends the best ones. No embeddings yet; if answers start missing things in big courses, that's the place to improve.
