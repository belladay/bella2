# Bella 2: design notes

How the app should look and feel. Architecture decisions are in [CLAUDE.md](CLAUDE.md).

## Feel

Calm, warm, papery, soft. A muted sage-green sidebar that fades into warm paper panels (no hard edge), one green accent, and gentle shadows for depth. Controls stay small. It should feel like a tidy notebook, not a dashboard.

## Colour

All colours live as CSS variables in `:root` at the top of `src/renderer/styles.css`. Use the variables; don't add new hex values in rules.

| Variable | Use |
|---|---|
| `--bg` `#f4efe4` | window background, input bars |
| `--panel` `#f9f6ee` | side panels, calendar days |
| `--card` `#fdfbf6` | raised cards, inputs and small buttons on panels |
| `--hover` `#efe8d9` | hover on light panels, neutral tags |
| `--sidebar` `#34514a` / `--sidebar-edge` `#3f5f56` | sidebar, with a lighter band at its right edge |
| `--sidebar-text` / `--sidebar-muted` / `--sidebar-active` | sidebar text, labels, selected item |
| `--accent` `#4b8a6d` | buttons, active tab underline, today, focus borders |
| `--accent-soft` `#e2ece0` | selected list rows, citation chips |
| `--text` / `--muted` | main and secondary text |
| `--line` `#e6decd` | borders and dividers |
| `--error` `#b4442f` | errors, overdue |
| `--shadow` / `--shadow-sm` | soft depth for cards / rows and buttons |

Course colours come from the `COURSE_COLORS` list in `renderer/ui.ts` (soft, muted tones that still read with white text) and are used for course tags and calendar chips.

## Type

- Font: Rondo if installed, otherwise bundled Nunito (`--font`). Weights 400 and 700 only.
- Base size 15px.
- Section labels: 11px, uppercase, 0.8px letter spacing, muted.
- Meta text (sizes, due dates, timestamps): 12 to 12.5px, muted.
- Placeholder (hint) text is a muted colour and can be smaller than the typed text (the new-course box uses 0.85em). Keep hints short, e.g. "e.g. ECE 8400" rather than a full sentence.

## Layout

- Sidebar 220px, then the main view.
- Course view: 330px left pane (tabs: Files, Homework, Grades, Announcements) and the chat on the right.
- Calendar view: month grid with a 300px side column.
- Clicking a calendar day highlights it and shows that day's items in the side column in place of Upcoming, with an X to go back. Clicking the same day again also goes back.
- Panes scroll on their own; the window itself doesn't scroll.

## Grades summary

- Two numbers side by side, styled like the Overview stats: "Current grade" and "Needed" (the average you need on the rest for your target). Small uppercase labels, each with a "?" tip; no sentences on the card.
- "Aiming for" sits under the numbers, divided by a thin line. No progress bar.
- "Needed" shows "Locked in" (green) when the target is already secured, the number in red when it's over 100%, and "—" until a target is set.

## First launch and Settings

- First launch shows one centered card over the whole window: paste your API key, pick a courses folder (with a sensible default), then "Get started". No account. "Get started" stays disabled until there's a key.
- Settings (bottom of the sidebar) has the same two things as separate cards: the key (status shows only the last 4 characters, two-click remove) and the courses folder with "Change…".

## Files list

- Course files are grouped under folder headings (small uppercase, like section labels); files in folders are indented slightly.
- Non-PDF documents get a small type tag ("Slides", "Word", "HTML"...). PDFs get none.
- Files Bella can't read are greyed out with an outlined "Can't read" tag whose tip says why and what to do (usually "export it as a PDF"). They can still be opened or trashed, not chatted about.
- Files with possible prompt injection get a soft yellow "⚠ Check" tag; its tip shows the suspicious lines. The chat for that file starts with a yellow heads-up note.

## Chat

- One conversation per course, titled "Ask about <course>". You can ask without picking a file.
- Clicking a file shows a small "Looking at <folder/file> ×" line above the question box; × closes it. Questions still search the whole course.
- File paths Bella cites show as soft green chips you can click to open the file.

## Course details and contacts

- Click the course name (with its colour dot) at the top of a course to open its details in place of the chat; × goes back. Sections are cards: Overview (grade, next due), Colour (8 swatches, a custom picker, "Automatic"), About (description), Contacts (editable cards; "From syllabus" tag on ones Bella filled).
- Sidebar course rows show their colour dot.
- Contacts page (sidebar, under Calendar): one section per course, read-only cards; the course name opens its details.
- Calendar "+" offers "No course" for things like meetings; those show in grey with an "Other" tag.

## Inbox

- In Files, the Inbox shows right after the course folder's own files, with a green "INBOX" heading and a "?" tip explaining that Bella sorts these in the background.
- When Bella sorts files, a message at the bottom says "Sorted N files out of <course>'s Inbox" with an Undo button for a few seconds.

## Assignment page and folder summaries

- The assignment page (from ›) is a centred column of cards: an editable title with course tag, due date/time and a Done checkbox; a big Details box (blank with a hint until you add something); Related files; "Ask Bella about this". "‹ Back" returns to where you were.
- Each folder heading in Files has a small green "Open summary" link. The summary page shows when it was written and from how many files, a yellow note if files changed since, Refresh, and the summary as headings and bullets with clickable file citations.

## Shapes and states

- Rounded corners: 6px for rows, buttons and calendar days; 8px for cards; 10px for chat bubbles and error boxes.
- Hover: a slightly darker beige on light panels, faint white on the sidebar.
- Selected: `--accent-soft` on light panels, faint green on the sidebar.
- Secondary actions (delete, pin, file actions) stay hidden until the row is hovered.
- Homework rows (Homework tab and calendar) have a ⋮ menu on hover (Open page, Edit…, Delete…) and an always-visible › that opens the assignment page. Edit turns the row into a small form.
- Deleting anything asks "Are you sure?" in a native dialog (courses, assignments, files, grades, announcements, contacts, the chat, the saved key).
- Calendar Upcoming lists open items first, then a "Done this week" group (ticked off, due since Sunday) at the bottom, so the week is visible at a glance.
- Destructive actions ask "Are you sure?" first; files and courses go to the system Trash.
- Courses in the sidebar: a "⋯" on hover, or right-click, opens a native menu (Rename…, Show in Finder, Move to Trash…). Rename happens in place in the sidebar; trashing a whole course asks with a native confirm dialog.
- New items flash a soft yellow briefly.
- Disabled controls fade to 50% opacity.

## Copy

- Short, plain, friendly. Buttons are verbs ("Add", "Paste screenshot", "Clear chat").
- Empty states say what to do next.
- Errors say what went wrong and how to fix it.

## Hints and help text

- Keep the page itself light. Explanations, how-tos and "why" text go in a "?" hover tip (`tip()` in `renderer/tips.ts`, or `data-tip` on any element), not as a line of text on the page.
- On the page, show only the number or status the user acts on (current grade, what you need on the rest, a short warning).
- Empty states that tell you what to do next stay on the page as text (e.g. "Nothing coming up. Add homework from a course's Homework tab.").
- Text sizes overall are fine; don't shrink the whole app.

## Ideas (not built yet)

- **Assignment detail from the calendar:** click an assignment (e.g. one due Dec 10) to see its course and a link to the assignment file, if it's already uploaded.
- **Start working from an assignment:** a shortcut from the assignment into a new chat with that course's tutor, to start working on it.
- **Tutors, both kinds:** a tutor inside each course, plus a general "Ask" item in the sidebar after Overview and Calendar. General Ask handles cross-course questions like "what should I do this week?". When a question gets course-specific, it suggests continuing with that course's tutor.
- **Grades tab, the rest:** the summary card is redone; the add form and assessment list below it may still need work.
