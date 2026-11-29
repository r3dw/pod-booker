# Design exploration brief: Pod Booker, student view on a phone

Pod Booker is a live booking calendar for study spaces at the UChicago Language Center. A
student signs in and books one of **4 pods** (Pod 206, 207, 215, 216, 5 seats each). We're
generating **25 very different visual concepts** of the main screen to find ideas for a
redesign. Each concept is one self-contained static HTML page.

## Files
- Write `design/explore/NN-slug.html` (the number and slug are given in your assignment).
- Load the shared data with `<script src="data.js"></script>` and read `window.POD`. Read
  `design/explore/data.js` first: it has the spaces, bookings, the "now" time (11:10 AM) and
  helpers (`status`, `freeWindows`, `slots`, `fmt`, `range`, `forSpace`). Don't hard-code
  booking data; render from `POD` so all concepts show the same day.
- Photos: each space has `photo` (relative path, works from this folder). Use them where it fits.
- `<title>NN · Concept name</title>` and `<meta name="description" content="one sentence on the idea">`
  (the contact sheet reads both).
- One file per concept: HTML + `<style>` + `<script>`. Vanilla JS only. **No external
  resources** (no CDNs, web fonts, remote images). Use system font stacks
  (`-apple-system, BlinkMacSystemFont, "SF Pro", "Segoe UI", Roboto, …`, `ui-monospace`,
  `ui-serif`, `Georgia`, etc.) and inline SVG for icons.
- Must work opened directly from disk (file://).

## What every concept must show (phone, student view)
- The day ("Thursday, November 19") and a way to change day (prev / next / today), even if
  it's non-functional.
- The 4 pods only (on the phone; students can't book the two rooms).
- For each pod's day, 8:30 AM–5:00 PM: free time, booked time, class/session names (students
  see names of classes and sessions, but personal bookings only as "Booked"), and the
  student's **own** booking (Pod 215, 1:30–2:30 PM) clearly marked as theirs.
- Past time (before 11:10 AM) looks past/disabled; "now" is visible.
- A clear way to start a booking on a free slot (tapping it can open a simple mock sheet or
  just highlight; it doesn't have to save).
- A small live indicator (the real app updates live), the user's avatar/initials, and
  somewhere for "My bookings".
- Distinguish: class/session, booked, yours, free, past. Don't rely on color alone where
  practical (labels, patterns, icons).

## Desktop translation
At widths **≥ 1024 px** the same concept must expand to show **all 6 spaces at once**
(`POD.spaces`: Room 208, Room 213, and the 4 pods), the way staff see it on the desk computer.
Use a media query (and JS if needed). It should clearly be the same design language, not a
different page. Between phone and desktop widths, do something sensible.

## Interaction
- Concepts that show **one pod at a time** must actually move between pods: swipe/drag
  (pointer events or CSS scroll-snap) **and** buttons or tappable labels, so swipe isn't the
  only way. Animations should feel smooth; respect `prefers-reduced-motion`.
- The first frame must look complete within ~1 second with no interaction (we screenshot at
  1.5 s): no blank loading states, no animation that starts empty. Start focused on **Pod 207**
  or **Pod 215** if a starting pod is needed, whichever shows the concept better.

## Quality bar
- Make each concept **distinct** and committed: a real visual direction, not a reskin of a
  generic table. Polish counts: spacing, type scale, alignment, contrast.
- Phone viewport is 390×844. Nothing should overflow horizontally unless it's an intentional
  scroller. Touch targets ≥ 44 px where they're interactive.
- Text must be readable (contrast), including over glass or photo backgrounds.
- Original designs only: inspired-by is fine (e.g. "glass" materials, split-flap boards), but
  don't copy a specific product's UI, logos or assets.

## Check your work
Screenshot your pages and look at them (Read the PNGs), then fix problems:

```sh
node design/explore/shoot.mjs NN-slug.html MM-other.html
```

It writes `design/explore/thumbs/NN-slug-phone.png` and `-desktop.png` and prints console
errors. Fix every console error. Iterate until both views look intentional.

## Don'ts
- Don't edit `data.js`, `shoot.mjs`, this brief, or anything outside `design/explore/`.
- Don't run `npm run dev`, `npm run build`, or anything that reads `.env*` files. Don't read `.env*` files.
- Don't commit or push.
