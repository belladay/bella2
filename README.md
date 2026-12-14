# Bella 2

A desktop study helper. Each course is a folder of your course files (PDFs, slides, notes, screenshots). Ask a question and Claude answers from the whole course, citing the files. Around that: a Today screen, homework and a calendar, grades, week-by-week topics, a focus timer with flashcards, and study time tracking.

## Setup

Needs Node 20 or newer.

```bash
npm install
cp .env.example .env
```

The first time the app opens it asks for your Anthropic API key and where to keep your courses. The key is saved encrypted in the app's own data folder (change either one later in **Settings** at the bottom of the sidebar). For development you can instead put the key in `.env` after `ANTHROPIC_API_KEY=`; a key saved in Settings takes priority. `.env` is in `.gitignore`, so the key never gets committed.

## Run the app

```bash
npm start
```

Courses live in the folder you pick on first launch (default `~/Bella2/Courses`). Make one folder per course and drop your files into it. The app watches these folders, so new courses and PDFs show up on their own. Click **Open courses folder** in the sidebar to jump there.

## What's in the app

- **Today:** the screen the app opens on. A ring for this week's homework that fills as you tick things off, study time today (with a 7-day chart), what's next, anything overdue, everything due in the next week, and a card per course. Ticking something off gets a little cheer.
- **Focus:** a round timer (15, 25 or 50 minutes, breaks in between) for a course you pick. Focus time counts as study for that course even if you're reading paper notes, the sidebar shows the countdown if you leave the page, and Bella holds notifications until the round ends. **Make flashcards** has Bella write up to 8 cards from the course files (or one topic); Space flips, 1 = Again, 2 = Got it.
- **Streaks, XP and badges:** ticking off homework (+25), studying a topic (+10), getting a flashcard right (+5) and finishing a focus round (+20) earn XP and levels; unticking takes it back. A day with any XP or 10+ minutes of study keeps your streak going, and every 7 days in a row banks a rest day (up to 2) that covers a missed day. Nine badges to collect. The streak sits at the bottom of the sidebar; the details are on Today.
- **Courses:** one folder per course. Click **+** next to Courses to make a new one. Each course opens with a coloured banner showing who teaches it, your grade, study time this week and what's due next.
- **Topics:** the week-by-week topics from the syllabus, with a progress bar. A topic gets ticked when you ask Bella about it, or when you tick it yourself (and you can untick it). Hover a topic for **Quiz me**.
- **Folder summaries:** **Open summary** on any folder in Files writes one study summary covering everything in it, citing the files.
- **Files:** **+ Add files** or drag them onto the list; they land in the course's **Inbox**, and Bella renames them and sorts them into folders (Lectures, Assignments, Labs, Exams, Admin...) in the background. A message lets you undo a sort. Bella reads PDFs, Word, PowerPoint (including speaker notes), Excel, HTML, Markdown and text, code, Jupyter notebooks, OpenDocument, EPUB and RTF, including files in subfolders. Files it can't read are greyed out, and files with text that looks like it's trying to instruct an AI get a ⚠ Check tag. Hover a file to **Open** it, **Set as syllabus**, or **Trash** it (two clicks, goes to the system Trash).
- **Screenshots:** in any course, press Cmd+V (or click **Paste screenshot**) to save the image on your clipboard into that course. It shows up in Files and you can chat about it like a PDF. Tip: Cmd+Ctrl+Shift+4 takes a screenshot straight to the clipboard.
- **Chat:** one chat per course. Every question searches all of the course's files (subfolders too), and answers say which folder/file each part came from; click a cited file to open it. Click a file to point Bella at it. Follow-up questions work, chats are saved per course, and **Clear chat** wipes them.
- **Homework:** add things with a due date and optional time, tick them off. Overdue items show in red. The ⋮ menu edits or deletes; › opens the assignment's own page for details, related files and a shortcut to ask Bella about it.
- **Suggest tasks:** in Homework, Claude reads the syllabus plus your other course PDFs and suggests problem sets, readings, labs and exams. Review, fix dates, then **Add selected**.
- **News:** post your own announcements per course (room changes, exam dates) and pin the important ones.
- **Grades:** add assessments with weights and marks. Shows your current grade, and with a target set, the average you need on what's left. Click an assessment to edit it or paste in feedback. **Read grades from screenshot**: paste a screenshot of your grades page (e.g. Brightspace) in the Grades tab and Claude lists each mark, weight and feedback; matching names update what you have, new ones get added after you review them.
- **Calendar:** every course's homework on a month view, with upcoming items and recent announcements on the side. Click a day to see just that day; **+** adds something for a course, or for no course (a meeting, say).
- **Course details:** click a course's name in its banner to set its colour, add a description and keep its contacts (profs, TAs, office hours). Bella fills these in from the syllabus. **Contacts** in the sidebar lists everyone.
- **Overview:** one card per course with your grade, study time this week (with a 7-day chart), questions asked, and the next thing due.
- **Study time:** counted in 15-second steps while a course is open, the window is focused, and you've used the keyboard or mouse in the last 2 minutes (leaving it open overnight doesn't count), plus every minute of a focus round.

Everything is saved as small JSON files in a hidden `.bella` folder inside each course folder, so it moves with the folder. No database.

**Font:** the app uses Rondo if it's installed on your Mac (Font Book), otherwise the bundled Nunito. To change it, edit `--font` near the top of `src/renderer/styles.css`.

To use a different folder, pick one in **Settings** (or set `BELLA_COURSES_DIR` in `.env` as the default). To use a different model, set `BELLA_MODEL` (default `claude-sonnet-5-5`).

## Build an installer to share

```bash
npm install
npm run dist:mac    # .dmg for Apple Silicon and Intel Macs, in release/
npm run dist:win    # Windows installer (best built on Windows or in CI)
```

Send people the `.dmg` (for example from a GitHub Release). They open it, drag Bella 2 to Applications, paste their own API key and pick a courses folder. No account, no repo.

The app isn't code-signed yet, so macOS warns the first time it's opened: right-click the app and choose **Open**, or allow it in System Settings > Privacy & Security. Signing and notarizing needs an Apple Developer account.

## Command line

```bash
npm run ask -- samples/ECE-1000 "What is the Puffin's setup time?"
npm run ask -- "path/to/course" "your question" --file "Lectures/lecture-02.pdf"
```

It searches every file in the course, like the app's chat. `--file` points it at one file. The key comes from `.env`.

## Test it with a PDF

1. `npm test` runs the automated tests: reading every file type, the text cache, the folder watcher and Inbox sorting, the chat and every other Claude feature (with a fake client), homework, grades, announcements, course details, topics, flashcards, summaries, study time, focus rounds, streaks and XP. None of these need an API key.
2. Real answer check: the sample PDF in `samples/ECE-1000` contains a made-up fact ("the Puffin" has a 7 ns setup time). Run the command line example above. A correct answer mentions 7 ns, and asking something not in the file (like "Who invented the transistor?") should get a "not covered in this file" reply.
3. In the app: copy `samples/ECE-1000` into `~/Bella2/Courses`, run `npm start`, pick the PDF and ask the same questions.

## How it works

- `src/engine/` is plain Node (no Electron), one module per feature, tested with `node --test`:
  - `extract.ts` and `zip.ts` read every supported file type; `cache.ts` saves the text in `.bella` until the file changes; `injection.ts` flags text that looks like it's trying to instruct an AI.
  - `courseAsk.ts` answers questions from the whole course (whole files when they fit, best-matching excerpts otherwise) and cites the folder/file. `courseDocs.ts` loads a course's text and its syllabus for every feature that needs them. `claude.ts` is the API client.
  - Other Claude features, each asking for JSON and checking it: `suggest.ts` (tasks), `gradeImport.ts` (grades from a screenshot), `courseDetails.ts` (description and contacts from the syllabus), `topics.ts` (weekly topics), `organize.ts` (Inbox sorting), `folderSummary.ts`, `flashcards.ts`.
  - `progress.ts` works out streaks, XP, levels and badges (saved once for the whole courses folder).
  - `homework.ts`, `grades.ts`, `chats.ts`, `announcements.ts`, `study.ts`, `courseInfo.ts` keep their data per course through `store.ts` (small JSON files in `.bella`, ready to swap for a database).
- `src/main/` is the Electron main process: the window, IPC handlers (one file per feature in `ipc/`), the folder watcher and Inbox organizer, settings, and `tracker.ts`, which counts study time and saves it every minute and on quit.
- `src/renderer/` is the window UI, one module per screen.

More detail for developers is in [CLAUDE.md](CLAUDE.md) (architecture) and [DESIGN.md](DESIGN.md) (look and feel).

Scanned PDFs with no text layer can't be read yet (no OCR). Big courses are cut to the parts that best match your question. Suggest tasks sends the syllabus first, then other files until about 400k characters, and tells you which files it skipped.
