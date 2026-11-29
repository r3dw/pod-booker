# Round 4 brief: converge on 02 (Glass Lake) and 07 (Editorial glass)

Earlier rounds: `design/explore/`, `design/explore2/`, `design/explore3/`. **Don't edit them.**
Read `design/explore3/BRIEF.md` and the briefs it points to; all rules still apply except as
changed here. Load data and the shared ring from round 3:

```html
<script src="../explore/data.js"></script>
<script src="../explore3/ring.js"></script>
```

Write `design/explore4/NN-slug.html`. Screenshot from the repo root
(`/Users/rod/projects/pod-booking`): `node design/explore4/shoot.mjs NN-slug.html`.

## Sources
- `design/explore3/02-glass-lake.html` ("02"): frosted glass cards over a blurred photo,
  floating glass switcher pill with rings at the bottom, proportional timeline.
- `design/explore3/07-editorial-glass.html` ("07"): warm sand background, reeded glass card,
  serif pod number + one-line status, ring tabs at the top, serif header. **The user finds 07
  prettier and really likes 07's desktop layout.**
View both pages' HTML and thumbs (`design/explore3/thumbs/02-*`, `07-*`).

## The user's feedback (apply to all round-4 concepts)
1. **The whole day must be visible on the phone without scrolling** (390×844 viewport, from
   the header down to the bottom controls). 07 scrolled; fix it.
2. **One "+ Book" per free stretch.** No rows of start-time buttons inside a free slot
   (07 had "+ 11:30 + 12:00 + 12:30 …"). Tapping "+ Book" (or the free block) opens a bottom
   sheet where the student picks the start time and the length (30 min – 2 h, capped by the
   next booking and closing). Implement the sheet (mock confirm).
3. **Times as numbers, never words.** "In use until 11:30", "Free until 1:30" — not "half
   past eleven". Applies to the big status line too.
4. **Desktop (≥ 1024 px) uses 07's desktop layout** in every concept: header across the top,
   6 columns each with its serif number + ring + status, a shared time grid with 8:30–5:00,
   free half-hours clickable. Adapt it to each concept's styling where needed, but keep the
   structure. It too should fit 1440×900 without page scrolling.
5. Keep from round 3: shared rings for availability (green/red, not theme colors; caption
   or not as space allows), "your booking" in **goldenrod with the star** (not maroon),
   other bookings grey with a lock, classes neutral with their name (wrap to 2 lines),
   past muted, now line that doesn't run through text, CLC logo rules (full-color logo on
   a light solid surface), swipe **and** buttons between pods, reduced motion, no console
   errors, no external resources.

## Ways to fit the day on the phone (pick what your assignment says)
- **Block list:** one row per block, not per half-hour. Everything before now collapses into
  one "Earlier today · 3 bookings" row (tap to expand); then one row per booking or free
  stretch to closing. ~6 rows.
- **Proportional timeline:** the day as a vertical time axis scaled to fit the available
  height (e.g. collapse the past into a thin strip, then ~75 px per hour from now to 5:00).
  Free stretches shorter than 44 px still need a ≥ 44 px tap target (e.g. extend the hit area
  or label them in a side gutter).
