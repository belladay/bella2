# Bella 2

A small desktop study helper. Each course is a folder of PDFs. Pick a PDF, ask a question, and Claude answers using only that file.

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

Courses live in the folder you pick on first launch (default `~/Bella2/Courses`). Make one folder per course and drop PDFs into it. The app watches these folders, so new courses and PDFs show up on their own. Click **Open courses folder** in the sidebar to jump there.

## What's in the app

- **Courses:** one folder per course. Click **+** next to Courses to make a new one.
- **Files:** **+ Add PDFs** or drag PDFs onto the list. Hover a file to **Open** it, **Set as syllabus**, or **Trash** it (two clicks, goes to the system Trash).
- **Screenshots:** in any course, press Cmd+V (or click **Paste screenshot**) to save the image on your clipboard into that course. It shows up in Files and you can chat about it like a PDF. Tip: Cmd+Ctrl+Shift+4 takes a screenshot straight to the clipboard.
- **Chat:** pick a PDF or screenshot and ask. Answers come only from that file. Answered questions are saved per file; **Clear chat** wipes them.
- **Homework:** add things with a due date and optional time, tick them off. Overdue items show in red.
- **Suggest tasks:** in Homework, Claude reads the syllabus plus your other course PDFs and suggests problem sets, readings, labs and exams. Review, fix dates, then **Add selected**.
- **Announcements:** post your own notes per course (room changes, exam dates) and pin the important ones.
- **Grades:** add assessments with weights and marks. Shows your current grade, and with a target set, the average you need on what's left. Click an assessment to edit it or paste in feedback. **Read grades from screenshot**: paste a screenshot of your grades page (e.g. Brightspace) in the Grades tab and Claude lists each mark, weight and feedback; matching names update what you have, new ones get added after you review them.
- **Calendar:** every course's homework on a month view, with upcoming items and recent announcements on the side.
- **Overview:** one card per course with your grade, study time this week (with a 7-day chart), questions asked, and the next thing due.
- **Study time:** counted in 15-second steps while a course is open, the window is focused, and you've used the keyboard or mouse in the last 2 minutes. Leaving it open overnight doesn't count.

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
npm run ask -- "path/to/course" "your question" --file lecture-02.pdf
```

`--file` is only needed when the folder has more than one PDF.

## Test it with a PDF

1. `npm test` runs the automated tests: PDF extraction, the API request shape (with a fake client), the text cache, the folder watcher, homework, chat history, announcements, task suggestions, course/PDF management, grades, study time, screenshots and reading grades from a screenshot. None of these need an API key.
2. Real answer check: the sample PDF in `samples/ECE-1000` contains a made-up fact ("the Puffin" has a 7 ns setup time). Run the command line example above. A correct answer mentions 7 ns, and asking something not in the file (like "Who invented the transistor?") should get a "not covered in this file" reply.
3. In the app: copy `samples/ECE-1000` into `~/Bella2/Courses`, run `npm start`, pick the PDF and ask the same questions.

## How it works

- `src/engine/pdf.ts` extracts text with pdf-parse.
- `src/engine/cache.ts` saves extracted text to a hidden `.bella` folder inside each course folder, reused until the PDF changes.
- `src/engine/ask.ts` sends the whole text plus the question to Claude in one call, with a system prompt that limits answers to the file.
- `src/engine/suggest.ts` asks Claude for recommended tasks as JSON and checks the result before showing it.
- `src/engine/gradeImport.ts` reads grades off a screenshot and matches them to your existing assessments.
- `src/engine/homework.ts`, `chats.ts`, `announcements.ts`, `grades.ts`, `study.ts`, `courseInfo.ts` each keep one JSON file per course.
- `src/main/tracker.ts` counts active study time and saves it every minute and on quit.
- `src/main/` is the Electron main process (window, IPC, folder watcher). `src/renderer/` is the window UI.

Scanned PDFs with no text layer can't be read yet (no OCR), and very large PDFs can go over the model's context limit since there's no chunking. Suggest tasks sends the syllabus first, then other PDFs until about 400k characters, and tells you which files it skipped.
# bella2
