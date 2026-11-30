# Pod Booker: project fair demo (Dec 1)

About 6–7 minutes, plus questions. Focus: **Systems** (rules and privacy enforced in the database,
live updates without leaking names).

## Setup (before visitors arrive)

- **Two screens, two accounts:**
  - **Phone**, signed in as a **student** test account (shows "Student" in the header).
  - **Laptop**, signed in as **staff**, desktop view (all six spaces).
- **A printed door card** (`docs/room-cards/door-cards.pdf`) for Pod 215, taped to a stand or the table.
- **Check the day:** it's a Tuesday, so the calendar is open. Clear any leftover test bookings for the
  student account (My bookings → Cancel), so the student starts with **no** upcoming booking.
- **Supabase awake:** open the live site once in the morning (free projects pause after a week idle).
- **Fallback:** if the network fails, use the screenshots in `docs/` and the README.
- Both screens show **Live** in green next to "Pod Booker". If one says Reconnecting, reload it.

## Script

### 1. The problem (30 s)
"The Language Center has four study pods and two rooms. Students couldn't book them; they asked the
front desk. Instructors filled out a form that took a day. Paper schedules on the doors went stale."

### 2. Scan the door (45 s), phone
- Scan the **Pod 215** card. → The branded sign-in page: "Only @uchicago.edu accounts" (enforced in the
  database, not just the sign-in form).
- After sign-in it opens **on Pod 215**. Point out the reeded-glass card (like the pods' sliding doors),
  the **availability rings** at the bottom (green free / red in use, never color alone: check vs clock,
  solid vs dashed, words), and that the whole day fits on the screen.
- Swipe to another pod, tap a ring to jump back.

### 3. Book in two taps, watch it appear live, and try to double-book (75 s), phone + laptop
- On the laptop, click the free half hour you're about to book on the phone, so its sheet is open
  (don't confirm yet).
- On the phone, **tap that time** in the free stretch → the sheet opens with that time and 1 hour →
  **Book**.
- On the laptop, the booking appears **within about a second**, with the student's **name** (staff see
  names). On the phone it says "Your booking"; other students would just see "Booked".
- Now press **Book** in the laptop's still-open sheet → **"That slot was just taken."**
- **Systems points:** live updates are a broadcast of `{space, day}` only, on a private channel; each
  browser re-reads through its own permission-checked query, so names never travel to students.
  Double-booking is impossible because of a Postgres exclusion constraint, even for two clicks at the
  same instant.

### 4. Rules hold, whatever the app does (45 s), phone
- Tap another free time → the sheet says **"You already have a booking"** (students: one at a time).
- **Systems point:** the app only warns early; the rule lives in a Postgres function. Calling the
  API directly gets the same refusal. Every write goes through checked database functions; tables are
  read-only to users (row-level security).

### 5. Staff move it, and the student is told (75 s), laptop + phone
- On the laptop, open the student's booking → **Move…** → pick another pod or time → a **reason is
  required** ("Room needed for an exam") → **Move booking**.
- On the phone, within about a second: a toast **"Your booking was moved: Pod … Tap to see it."** →
  the **Notices** sheet shows **Now** and **Was**, the reason, "See the new time →" (jumps to the new
  day and room) and **Cancel booking instead**. It says "by staff" and never names who.
- Staff cancelling someone's booking works the same way (reason required, "Your booking was
  cancelled" notice), and so does booking for someone ("A booking was made for you").
- **Systems point:** notices are written by the database (a trigger and the move function), not by
  the browser, so every path sends one; each person can read only their own.

### 6. Staff can override, but never blindly (45 s), laptop
- Pod 215 → **+ Walk-in now**, choose the same student → the sheet lists the broken rule ("Already has
  1 upcoming booking…") and requires **Book anyway** (optional note: "Exam week exception").
  The walk-in ends on a half hour.
- **Staff tools → History**: the move and the override, with who, when and why.

### 7. Under the hood (60 s), README or laptop
- Next.js on Vercel, Clerk for sign-in (email code), Supabase Postgres + Realtime. All free tiers.
- Clerk's signed token goes straight to Postgres; profiles are created only for `@uchicago.edu`.
- Roles live in the database; only staff can promote.
- **~115 SQL tests** run as anonymous, each role, and a user with no profile, inside a rolled-back
  transaction: privacy, every booking rule, overrides, moves and notices, the overlap constraint.
- Design: 4 rounds, 50 mockups (`design/`), chosen with CLC branding and the building's curves and
  sliding glass doors.

### Optional extras (if someone asks)
- **Registrar import** (Staff tools → Import from Registrar): a class export becomes dated bookings,
  skipping holidays and listing conflicts.
- **Closed and special days**: Thanksgiving week closed, finals week staff-only, reading-day banner.
- **Phone in landscape / foldables**: compact layout; the timeline scrolls only if the day can't fit.
- **Accessibility**: rings and blocks use icons and words, not just color; 44 px touch targets;
  reduced motion respected.

## After the demo
- Cancel the demo bookings (staff: give a reason "Demo") so the calendar is clean.
- Before/after tally: count "is anything open?" questions at the desk for a week, before and after
  the door cards go up (PLAN.md item 10).
