# Bella 2: architecture notes

Desktop study helper (Electron + TypeScript). Each course is a folder of PDFs and screenshots; Claude answers questions using only the selected file. This file covers architecture decisions and how to build on them. How the app should look is in [DESIGN.md](DESIGN.md).

@DESIGN.md

## Layers

```
src/
  engine/    plain Node logic, no Electron. One module per feature; store.ts for saved data.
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
- All reads and writes go through `engine/store.ts`: `dataPath(courseDir, "x.json")` for the path, `readJson(file, fallback)` and `writeJson(file, data)`. Don't call `fs.readFile`/`fs.writeFile` on `.bella` files directly.
- `writeJson` writes a uniquely named temp file then renames it over the real one, so a crash or two saves at once can't corrupt anything.
- `readJson` returns the fallback for a missing or broken file rather than throwing.
- App settings (API key, courses folder, first-run done) live in `settings.json` in Electron's `userData` folder, handled by `main/settings.ts`. The key is encrypted with `safeStorage`; only its last 4 characters ever reach the window.
- Courses root: the folder picked in Settings, else `BELLA_COURSES_DIR`, else `~/Bella2/Courses`. It can change while the app runs, so always call `getCoursesRoot()` (never cache it); changing it restarts the watcher.

## Claude calls

- All model calls live in engine/ (`ask.ts`, `suggest.ts`, `gradeImport.ts`).
- Each takes an optional `client` matching the small `MessagesClient` interface, so tests pass a fake and never need an API key.
- Model comes from `BELLA_MODEL`, default in `DEFAULT_MODEL` (`ask.ts`).
- Answers must stay grounded in the given file; the system prompts say so. Keep that rule for new features.
- Whole document goes in one call (no chunking, no OCR). Images are shrunk to 1568px on the long side before sending (`loadImageForClaude` in main).
- Structured output (suggested tasks, grade import) is asked for as JSON and checked before it reaches the UI.

## Security

- API key only in Settings (encrypted, `main/settings.ts`) or `.env` for development (gitignored). Never log it or send it to the renderer.
- `courseDir()` rejects any course name that resolves outside the courses root. Every handler that takes a course name must go through it.
- File names from the renderer go through `resolveMaterial()` before touching disk.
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
- `npm run ask -- <courseFolder> "question" [--file name.pdf]`: CLI check (needs the key in `.env`)
- `npm run dist:mac`: build the shareable installer into `release/` (electron-builder; config in `package.json` under `build`)

## Known limits

- No OCR for scanned PDFs, no chunking for very large PDFs.
- Renderer screens import each other (e.g. courses -> files -> chat). That's fine for ES modules as long as top-level code only touches its own elements; call other screens' functions inside handlers, not at load time.
- Chat is tied to one file per conversation. The planned tutors and general Ask (see DESIGN.md) need chats that can read several course files, so that will be a new engine module next to `ask.ts`, not a change to the single-file prompt.
