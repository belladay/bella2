// Contacts page: everyone from every course's details, grouped by course.
import { state } from "./state.js";
import { $, courseColor, el } from "./ui.js";
import { selectCourse } from "./courses.js";
import { openDetails } from "./details.js";

export async function loadContacts() {
  const all = await window.bella.details.allContacts();
  if (state.view !== "contacts") return;
  const list = $("contacts-list");
  list.innerHTML = "";
  const withContacts = all.filter((g) => g.contacts.length);
  if (withContacts.length === 0) {
    list.appendChild(
      el(
        "div",
        "empty",
        "No contacts yet. Click a course's name at the top of the course to add them, or mark its syllabus and Bella fills them in."
      )
    );
    return;
  }
  for (const group of withContacts) {
    const section = el("section", "contacts-group");
    const head = el("button", "contacts-course");
    head.title = "Open this course's details";
    const dot = el("span", "course-dot");
    dot.style.background = courseColor(group.course);
    head.append(dot, document.createTextNode(group.course));
    head.addEventListener("click", async () => {
      await selectCourse(group.course);
      await openDetails();
    });
    section.appendChild(head);
    const grid = el("div", "contacts-grid");
    for (const c of group.contacts) {
      const card = el("div", "contact-view");
      card.appendChild(el("div", "contact-view-name", c.name));
      if (c.role) card.appendChild(el("div", "contact-view-role", c.role));
      for (const [label, value] of [["Email", c.email], ["Phone", c.phone], ["Office", c.office], ["Office hours", c.officeHours]] as const) {
        if (!value) continue;
        const line = el("div", "contact-view-line");
        line.append(el("span", "k", label), el("span", "v", value));
        card.appendChild(line);
      }
      grid.appendChild(card);
    }
    section.appendChild(grid);
    list.appendChild(section);
  }
}
