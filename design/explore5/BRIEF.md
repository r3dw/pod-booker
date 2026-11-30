# Brief: Staff tools in the v2 look (5 mockups)

The live calendar (`src/components/day-view.tsx`, `src/components/pod-calendar.css`) has the
approved v2 look: warm sand background with soft arcs, a solid light header bar with the CLC logo
and a serif "Pod Booker", frosted **reeded glass** panels (`backdrop-filter` blur + fine vertical
ribs + a steel rail), serif headings, maroon primary buttons, green/red only for availability,
goldenrod for "your booking". The reference mockup is `design/explore4/05-glass-sand-editorial.html`
(read its CSS and look at `design/explore4/thumbs/05-*`). The real staff page today
(`src/components/staff-tools.tsx`, `src/components/import-tab.tsx`) is plain v1 Tailwind, which
looks like an oversight. Make 5 different, polished mockups of the Staff tools page in the v2 look.

## Files and data
- Write `design/explore5/NN-slug.html` (number/slug in your assignment). One file, inline CSS + JS,
  no external resources, system fonts (`ui-serif`/"New York"/Georgia for serif; -apple-system stack
  for sans). Load `<script src="staff-data.js"></script>` and render from `window.STAFF`.
- Logo: `<img src="../../public/brand/clc-logo.svg">`, used unmodified on a solid light surface.
- `<title>NN · Name</title>` and `<meta name="description" content="…">` (the contact sheet reads them).
- Screenshot from the repo root: `node design/explore5/shoot.mjs NN-slug.html` → `design/explore5/thumbs/`.
  View the PNGs and iterate. No console errors.

## Must have
- **The same header as the calendar:** the light bar with the CLC logo, divider, serif
  "Pod Booker", a "Staff tools" title or label, a clear **← Calendar** link back, and the avatar
  (initials "JT"). Same sand background and arcs.
- **All five tools, really switchable:** 1 Add class or session (the series form: type, name, space,
  weekdays, start/end time on the quarter hour, first/last date, submit, plus a mock "conflicts"
  state with "Back to editing" / "Add the other dates"), 2 Classes & sessions (list with View),
  3 Import from Registrar (choose file → preview table with problems → Import → per-row results),
  4 People and roles (search + role select per person; you can't demote yourself), 5 History
  (cancellations and overrides with who/when/why and the broken rules; filter All/Cancellations/
  Overrides). Mock interactions are fine; nothing is saved.
- Frosted reeded glass for panels; form fields, tables and lists sit on solid-enough white so they
  stay readable. Maroon primary buttons; badges: Cancelled (red tint), Override (amber tint).
- **Desktop first** (1440×900, the desk computer), but it must work on a phone (390×844): no
  horizontal page overflow except intentional table scrollers; touch targets ≥ 44 px.
- Accessible: real buttons/inputs/labels, visible focus, keyboard-usable tabs, contrast.
- First frame complete within 1 s. Start on the tab named in your assignment.

## Don'ts
Don't edit anything outside `design/explore5/` (don't touch `staff-data.js`, the scripts or this
brief). Don't run `npm run dev`/`build` or read `.env*` files. Don't commit.
