# Round 2 brief: Pod Booker, one pod at a time, CLC identity

Round 1 (25 concepts) is in `design/explore/`. Open its pages for reference; **don't edit
anything there**. Read `design/explore/BRIEF.md` first: every rule in it still applies (files,
required content, desktop ≥ 1024 px shows all 6 spaces, no external resources, system fonts,
first frame complete within 1 s, touch targets, contrast, screenshot-check and fix console
errors, don'ts), **except** the differences below.

## What changed from round 1
- Write your files in `design/explore2/` as `NN-slug.html`.
- Data: `<script src="../explore/data.js"></script>` (same `window.POD`). Photo paths in the
  data are relative to the page folder and work unchanged here (`../../public/spaces/…`).
- Screenshots: `node design/explore2/shoot.mjs NN-slug.html` (run from the repo root
  `/Users/rod/projects/pod-booking`), PNGs in `design/explore2/thumbs/`.
- Every concept shows **one pod at a time on the phone**, with the others sliding, rotating
  or turning into focus (really working: swipe/drag **and** buttons or tappable labels;
  respect `prefers-reduced-motion`). Desktop (≥ 1024 px) shows all 6 spaces at once in the
  same design language.
- Round 2 is more refined and closer to buildable: fewer gimmicks, clear hierarchy, readable.

## What the user liked in round 1
- Favorites: **12 Glass Carousel, 13 3D Flow, 18 Stories, 23 Peek** (carousels, focus, depth).
- Liked the styling of **01 Glass Grid**, **02 Swiss Timetable** and **21 Editorial**, but
  unsure 02/21 can be made practical.
- Liked **05 Departure Board** and **24 Terminal** as styles, but they were hard to read
  (and 05's horizontal layout was hard to navigate).
- Liked the **"free now" orbs of 20 Neon Night**: glanceable status for every pod at once.
  **Every round-2 concept must include a glanceable "free now" indicator for all pods**
  (orbs, rings, dots), even though the timeline shows one pod at a time.

## The place: Chicago Language Center (CLC)
- **Sliding glass doors** on all 4 pods and elsewhere: tall panels of *reeded/fluted* glass
  (fine vertical ribs, frosted), stainless steel floor tracks and rails. The glass effects
  and the sliding/rotating carousels should echo this. A reeded texture can be made with
  `repeating-linear-gradient` over a blurred backdrop; keep text on solid-enough surfaces.
- **Architecture:** circles, arcs and curves: a curved wall at the pod entrance, curved
  bench seating, round tables, curved glass corners.
- **Interior colors (2007–08, a bit dated):** butter/ochre walls, peach on curved walls,
  honey maple wood, sage/olive green upholstery and carpet, maroon baseboards, charcoal
  carpet and chalkboards, a multicolor woven bench fabric. Look at the photos:
  `public/spaces/pod-216.jpg`, `room-208.jpg`, `room-213.jpg`.

## Brand (from design/brand/UChicago_CLCGuidelines.pdf)
- **Primary:** Maroon `#800000`, Signature Grey `#58595B`.
  **Secondary:** Lake `#007396`, Goldenrod `#EAAA00`. Don't alter these values when you use
  them as brand colors; tints/shades for surfaces are fine as additional UI colors.
- **Logo files** (in `design/brand/`, use them exactly as supplied, as `<img>`):
  - Horizontal: `../brand/Chicago_Language_Center_Horizontal_Color%20RGB.svg`
    (note the space in the file name, encoded as `%20`). Minimum width **81 px**.
  - Avatar (round mark): `../brand/Chicago_Language_Center_Avatar_RGB.png`.
- **Logo rules:** never redraw, recolor, crop, distort, rotate, add effects to, or
  animate the logo. Keep clear space around it (roughly the height of one text line of the
  logo) with nothing overlapping. Only the **full-color** files exist, so the logo must sit
  on a **white or very light, solid** surface. On dark or glass designs, put the avatar on a
  plain white disc (the guide shows the avatar this way) or place the horizontal logo on a
  solid white bar/card. Don't imitate the mark's swirl shapes elsewhere in the UI; general
  circles and arcs from the architecture are fine.
- Brand type: the guide uses a geometric sans for the logotype and Helvetica/Arial for
  documents. System fonts only here; pick what suits the concept.
- Show the app name **Pod Booker** alongside the CLC logo (the logo identifies the center;
  Pod Booker is the app).

## Color direction (assigned per concept)
- **Brand:** maroon + grey with Lake and Goldenrod accents.
- **Interior, faithful:** the 2007–08 palette as it is (ochre, peach, maple, sage, maroon).
- **Interior, modernized:** the same family, updated: softer, desaturated, more neutral
  sand/stone surfaces, sage and maple as accents, maroon as the signal color.
Status colors still need to be clearly distinguishable (free / in use / class / yours /
past), with labels or icons, not color only.
