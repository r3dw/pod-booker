# Pod Booker: project fair demo (Tue Dec 1, 5:30–7:30 PM)

About 6–7 minutes, plus questions; expect to run it **2–3 times**. Focus: **Systems** (rules and
privacy enforced in the database, live updates without leaking names).

**The fair is after closing (5:00 PM),** so today's calendar is closed: the demo books on
**tomorrow, Wed Dec 2** (a normal open day). Walk-ins only work today during open hours, so the
override step books *for* the student instead. Everything else is the same as during the day.

## Setup (before visitors arrive)

- **Two screens, two accounts:**
  - **Phone**, signed in as a **student** test account (shows "Student" in the header).
  - **Laptop**, signed in as **staff**, desktop view (all six spaces).
- **Both on Wed Dec 2:** tap › (next day) once on each. Both headers show **Live** in green; if one
  says Reconnecting, reload it.
- **Clean start:** the student has **no** upcoming booking (phone: My bookings), and the bell has no
  unread dot (open it once).
- **A printed door card** (`docs/room-cards/door-cards.pdf`) for Pod 215, taped to a stand or the table.
- **Supabase awake:** open the live site once during the day (free projects pause after a week idle).
- **Laptop terminal** in the project folder, for the race demo (optional, step 4b).
- **Backup screenshots** (see the end) in a folder or photo album, in case the network fails.

## Laptop only (no phone)

Run both people on the laptop, side by side:
- **Two browsers, one account each:** Chrome signed in as **staff**, Safari as the **student**
  (separate sign-ins that survive closing a window; a private window works too but needs a new email
  code each time). Sign in to both before the fair.
- **Student window as a phone:** narrow Safari to about **400–430 px wide**, full height. Anything under
  1024 px wide shows the phone layout (glass card, rings, carousel; swipe with two fingers or click the
  rings). Or use Safari's **Develop → Enter Responsive Design Mode** and pick an iPhone.
- **Staff window on the desktop view:** the six-column grid needs **1024 px** or more. Side by side on a
  laptop that's usually too narrow, so **zoom the staff window out to 80–90%** (⌘ −). An external
  monitor avoids this.
- **The QR step:** hand a visitor the card to scan with *their* phone. They land on the branded sign-in
  page ("Only @uchicago.edu accounts"); no need to sign in. Then open the same link in the student
  window: **`pod-booker.vercel.app/?space=215`**.
- Everything else is the same: book in Safari and watch it appear in Chrome; move or book-for in
  Chrome and watch the toast and bell in Safari; two Chrome tabs for "two at once"; Terminal (on its
  own desktop, swipe to it) for the race script.
- Layout: student (Safari, narrow) on the left, staff (Chrome, 80–90%) on the right, Terminal one
  desktop over. Find the sizes and zoom that work on your screen during a rehearsal.

## Script

### 1. The problem (30 s)
"The Language Center has four study pods and two rooms. Students couldn't book them; they asked the
front desk. Instructors filled out a form that took a day. Paper schedules on the doors went stale."

### 2. Scan the door (45 s), phone
- Scan the **Pod 215** card. It opens **on Pod 215**. (The phone is already signed in; mention that
  sign-in only accepts @uchicago.edu accounts, enforced in the database, not just the form.)
- It's after 5, so it says **"Closed for today."** with a button to the next open day
  (**Wed, Dec 2 →**). Tap it.
- Point out the reeded-glass card (like the pods' sliding doors), the **availability rings** at the
  bottom (green free / red in use, never color alone: check vs clock, solid vs dashed, words), and
  that the whole day fits on the screen.
- Swipe to another pod, tap a ring to jump back.

### 3. Someone books it while you're still deciding (75 s), phone + laptop
- On the laptop (staff, Wed), click a free time in **Pod 206**, e.g. **10:00**, so its booking sheet is
  open. **Don't confirm yet**: "staff are about to book this."
- On the phone (Wed, Pod 206), **tap 10:00** → the sheet opens with that time and 1 hour → **Book**.
- On the laptop, the booking appears behind the open sheet **within about a second**, with the
  student's **name** (staff see names). On the phone it says "Your booking"; other students would
  just see "Booked".
- Now press **Book** in the laptop's still-open sheet → **"That slot was just taken. Pick another
  time."** Nothing was saved twice.
- **Systems points:** live updates are a broadcast of `{space, day}` only, on a private channel; each
  browser re-reads through its own permission-checked query, so names never travel to students.
  The sheet doesn't decide anything: the database does, when you press Book.

### 4. Two at the same instant (45 s)
- **4a. Live, by hand (optional):** the student already has a booking from step 3, so use two laptop
  windows side by side (both staff). Open the same free time in both (say Pod 207, 11:00) and click
  **Book** in both at once ("3, 2, 1"). Exactly one gets it; the other gets "That slot was just
  taken." Whoever is faster, there is never a double booking.
- **4b. Proof, in the terminal** (laptop): `scripts/race-demo.sh`. Two throwaway students call the
  real booking function for the same half hour at the same millisecond. The printout shows both
  pressing Book, one getting it, and the other **waiting** until that booking is saved and then
  being refused. The winning booking then **stays on the calendar for 10 seconds** (with a
  countdown) so people can see it, and is deleted. Have the staff window open on the slot it
  prints (usually **Pod 206, Wed, 8:30**) to watch it appear. `scripts/race-demo.sh 30` holds it
  for 30 s; Ctrl-C ends early and still cleans up.
- **Systems point:** a Postgres **exclusion constraint** (`space_id =, time range overlaps`, active
  bookings only) makes overlaps impossible. When two inserts collide, Postgres makes the second wait
  for the first to commit, then refuses it. No app code can get around it: moves, imports, staff
  bookings and even direct inserts hit the same rule.

### 5. Rules hold, whatever the app does (30 s), phone
- Tap another free time → the sheet says **"You already have a booking"** (students: one at a time).
- **Systems point:** the app only warns early; the rule lives in a Postgres function. Calling the
  API directly gets the same refusal. Every write goes through checked database functions; tables are
  read-only to users (row-level security).

### 6. Staff move it, and the student is told (75 s), laptop + phone
- On the laptop, open the student's 10:00 booking → **Move…** → pick **another pod** (e.g. Pod 216,
  same time) → a **reason is required** ("Room needed for an exam") → **Move booking**.
  (Pick a pod, not Room 208/213, which students can't book.)
- On the phone, within about a second: a toast **"Your booking was moved: Pod 216. Tap to see it."**
  (it stays 8 s; otherwise tap the bell) → the **Notices** sheet shows **Now** and **Was**, the reason,
  "See the new time →" (tap it: jumps to Pod 216) and **Cancel booking instead**. It says "by staff"
  and never names who. **Don't tap Cancel booking instead** (step 7 needs the booking).
- **Systems point:** notices are written by the database (triggers and the move function), not by
  the browser, so every path sends one; each person can read only their own.

### 7. Staff can override, but never blindly (60 s), laptop + phone
- On the laptop (Wed), click a free time in **Pod 215** → in the sheet, under **For**, pick the same
  student → the sheet lists the broken rule ("Already has 1 upcoming booking…") and requires **Book
  anyway** (optional note: "Exam week exception").
- On the phone: **"A booking was made for you"**, the third kind of notice.
- **Staff tools → History**: the move and the override, with who, when and why. The Staff tools
  header shows **Live** too.

### 8. Under the hood (60 s), README or laptop
- Next.js on Vercel, Clerk for sign-in (email code), Supabase Postgres + Realtime. All free tiers.
- Clerk's signed token goes straight to Postgres; profiles are created only for `@uchicago.edu`.
- Roles live in the database; only staff can promote.
- **~125 SQL tests** run as anonymous, each role, and a user with no profile, inside a rolled-back
  transaction: privacy, every booking rule, overrides, moves and notices, the overlap constraint.
- Design: 4 rounds, 50 mockups (`design/`), chosen with CLC branding and the building's curves and
  sliding glass doors.

### Optional extras (if someone asks)
- **Registrar import** (Staff tools → Import from Registrar): a class export becomes dated bookings,
  skipping holidays and listing conflicts.
- **Closed and special days**: today after 5, Thanksgiving week closed, finals week (Dec 8–11)
  staff-only, reading-day banner (Dec 7).
- **Phone in landscape / foldables**: compact layout; the timeline scrolls only if the day can't fit.
- **Accessibility**: rings and blocks use icons and words, not just color; 44 px touch targets;
  reduced motion respected. On the desktop view every free half hour shows its own time ("+ 9:30")
  in each column, not just on the left edge, so you never have to trace a row across the grid;
  this helps people who find it hard to follow a row across a wide grid.

## Reset between runs (1 minute)

- **Phone (student): My bookings → Cancel** each upcoming booking (the moved one and the one staff
  made). Students can cancel bookings made for them; no reason needed, and no notices are sent.
- Laptop: cancel anything else left from step 4a (staff: reason "Demo").
- Phone: open the bell once so the unread dot is gone.
- Check that Pod 206 10:00, Pod 215 and Pod 216 are free again on Wed. (Or use **Thu Dec 3** for the
  next run if Wed is getting crowded; Fri Dec 4 and Mon Dec 7 also work. Not Dec 8–11: finals week
  is staff-only.)

## Backup screenshots (take them during a rehearsal)

1. Phone: Pod 215 opened from the QR code, "Closed for today." with the next-day button.
2. Phone: Wed, Pod 206 timeline with the rings.
3. Laptop: the open sheet with **"That slot was just taken."** next to the phone showing "Your
   booking".
4. Terminal: the `scripts/race-demo.sh` printout.
5. Phone: the "Your booking was moved" toast, then the Notices sheet (Now / Was).
6. Laptop: the override warning with **Book anyway**.
7. Phone: "A booking was made for you" in Notices.
8. Laptop: Staff tools → History with the move and the override.

## After the fair
- Cancel the demo bookings so the calendar is clean.
- Before/after tally: count "is anything open?" questions at the desk for a week, before and after
  the door cards go up (PLAN.md item 10).
