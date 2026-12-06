# Bella 2

A small desktop study helper. Each course is a folder of PDFs. Pick a PDF, ask a question, and Claude answers using only that file.

## Setup

Needs Node 20 or newer.

```bash
npm install
cp .env.example .env
```

Open `.env` and paste your Anthropic API key after `ANTHROPIC_API_KEY=`. The `.env` file is in `.gitignore`, so the key never gets committed.

## Run the app

```bash
npm start
```

Courses live in `~/Bella2/Courses` (created on first launch). Make one folder per course and drop PDFs into it. The app watches these folders, so new courses and PDFs show up on their own. Click **Open courses folder** in the sidebar to jump there.

To use a different folder, set `BELLA_COURSES_DIR` in `.env`. To use a different model, set `BELLA_MODEL` (default `claude-sonnet-5-5`).

## Command line

```bash
npm run ask -- samples/ECE-1000 "What is the Puffin's setup time?"
npm run ask -- "path/to/course" "your question" --file lecture-02.pdf
```

`--file` is only needed when the folder has more than one PDF.

## Test it with a PDF

1. `npm test` runs the automated tests: PDF extraction, the API request shape (with a fake client), the text cache, and the folder watcher. None of these need an API key.
2. Real answer check: the sample PDF in `samples/ECE-1000` contains a made-up fact ("the Puffin" has a 7 ns setup time). Run the command line example above. A correct answer mentions 7 ns, and asking something not in the file (like "Who invented the transistor?") should get a "not covered in this file" reply.
3. In the app: copy `samples/ECE-1000` into `~/Bella2/Courses`, run `npm start`, pick the PDF and ask the same questions.

## How it works

- `src/engine/pdf.ts` extracts text with pdf-parse.
- `src/engine/cache.ts` saves extracted text to a hidden `.bella` folder inside each course folder, reused until the PDF changes.
- `src/engine/ask.ts` sends the whole text plus the question to Claude in one call, with a system prompt that limits answers to the file.
- `src/main/` is the Electron main process (window, IPC, folder watcher). `src/renderer/` is the window UI.

Scanned PDFs with no text layer can't be read yet (no OCR), and very large PDFs can go over the model's context limit since there's no chunking.
