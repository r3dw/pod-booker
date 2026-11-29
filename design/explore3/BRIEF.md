# Round 3 brief: refine the favorites with one shared availability ring

Rounds 1 and 2 are in `design/explore/` and `design/explore2/`. **Don't edit anything
there.** Read, in order: `design/explore2/BRIEF.md` (CLC place, brand, logo rules) and
`design/explore/BRIEF.md` (base rules). Everything there still applies except as changed
below. Round 3 refines each round-2 favorite; your assignment names the source page.

## Files
- Write `design/explore3/NN-slug.html` (number and slug given in your assignment).
- Load, in this order:
  `<script src="../explore/data.js"></script>` then `<script src="ring.js"></script>`.
- Logo paths from this folder are the same as round 2 (`../brand/…`).
- Screenshots: `node design/explore3/shoot.mjs NN-slug.html` from the repo root
  (`/Users/rod/projects/pod-booking`); PNGs land in `design/explore3/thumbs/`.
- Start from the round-2 source page's HTML (copy it into your new file and refine); don't
  rebuild from scratch unless the assignment says so.

## The user's feedback on round 2 (apply to every concept)
1. **Room availability uses green and red, not theme colors.** Green = free, red = in use,
   in every concept regardless of its palette (dark concepts use the dark variants).
2. **Use the shared availability ring** (`design/explore3/ring.js`) for the "free now"
   indicator of every pod, instead of dots, orbs, stamps, seats or globes:
   `el.innerHTML = PodRing.html(spaceId, { size, theme: "light" | "dark", label: true|false })`.
   Read `ring.js`. Don't restyle or redraw the ring; choose its size, placement and whether
   to show the caption. It already avoids color-only signals (solid vs dashed track, check
   vs clock icon, the words "Free"/"In use" and the time). If you put pod names next to it
   yourself, pass `name: false`. Rings are tappable to jump to that pod (wrap them in a
   `<button>` with a visible focus style). Desktop shows rings for all 6 spaces.
3. **Within the timeline, free time and booked time also follow green/red-ish logic**, but
   calmly: free slots in a light green tint or outline with a "+ Book" affordance; other
   people's bookings neutral grey ("Booked", lock icon); classes/sessions neutral or a
   soft palette color with the name; the student's own booking stands out with the star
   and "Your booking" (use the concept's accent, e.g. goldenrod). Never color alone:
   keep labels/icons. Past time muted.
4. Keep everything that made the source page a favorite. Fix the issues listed in your
   assignment. Readable text (≥ 13 px on phone for anything that matters), touch targets
   ≥ 44 px, no cut-off class names on the phone where it can be avoided (wrap to 2 lines).
5. First frame complete within 1 s; swipe/drag **and** buttons between pods; reduced motion;
   desktop ≥ 1024 px shows all 6 spaces; no console errors; no external resources.

## Deadline note
These may be implemented in the real app (Next.js + Tailwind) within days, so prefer
techniques that translate directly: CSS scroll-snap for carousels, CSS variables for
themes, simple SVG, no heavy custom physics unless it's the point of the concept.
