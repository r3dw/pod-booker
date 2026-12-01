# Pod Booker: v2 plan

**v2 is due Tue Dec 1 (project fair).** Work runs Nov 18 → Dec 1. Thanksgiving week (Nov 23–27)
is mostly off, so plan for about 1.5 working weeks.

v1 (shipped Nov 17) and its decisions, schema, RLS design and day-by-day history are in
[`PLAN-v1.md`](PLAN-v1.md). The rules in `CLAUDE.md` still hold.

Items are listed in priority order (the visual revamp's place can move). Each database change comes with SQL tests in
`supabase/tests/`.

**Status (Nov 29):** done and live: item 1 (who cancelled and why), item 2b (staff overrides,
including walk-in rules), item 3 (visual revamp) and the after-5 PM notice from item 9.
Also done (Nov 29): item 11 (role shown, room QR codes, branded sign-in, staff tools in the v2 look),
pod photos, the past-time notice, and the demo script (`docs/DEMO.md`).
**Status (Nov 30):** item 2 done (in-app notices for cancelled, moved and booked-for-you
bookings, and staff moves), built on the `notices` branch and merged before the fair. Also fixed:
the phone timeline's hour labels in the afternoon layout.
Still open, after the fair: items 4, 5, 6, 7, 8 and the rest of 9.

**Order after the fair (decided Nov 29; item 2 moved up and done Nov 30):**
1. ~~Item 2: staff move a booking with a reason, and notify the person (in-app only).~~ *(done Nov 30)*
2. Item 4: warnings log and blocking.
3. Item 5: instructor priority (rule to be defined; builds on item 2's move + notify).
4. Item 8: usage tracking (after a few weeks of real use; feeds the before/after tally).
5. Item 7: staff tab for next year's closed days (2026–27 is seeded through Sept 2027).

**After v2 (further action):** item 6, account hygiene (re-sign-up lockout, email-change check,
deactivate). Deferred on Nov 29 so sign-in isn't touched before the fair.
Any time: the dashboard items in 9 (usage alerts, Supabase rename).

---

## 1. Accountability: who cancelled and why *(from the Nov 17 security review; done Nov 29)*

*Built:* `bookings.cancelled_by/cancelled_at/cancel_reason`, a staff-only `booking_changes` history,
reasons required when staff cancel someone else's booking, a class or a series, booking history in
staff booking details, Staff tools → History, and "cancelled by staff · reason" in My bookings.
Migration `20261129000000_cancel_audit_staff_overrides.sql`.

Today a cancellation only sets `status = 'cancelled'`. Nobody can tell who did it, when, or why,
and staff can cancel anything, including past bookings.

- Add `cancelled_by`, `cancelled_at` and `cancel_reason` to `bookings`. `cancel_booking` and
  `cancel_series` fill them in.
- A reason is required for staff and optional for students and instructors.
- A staff-only `booking_changes` history for cancels and moves (booking, old/new time or space,
  reason, who, when).
- In the app, staff see "Cancelled by … on …: reason" in booking details and under My bookings →
  Past & cancelled.

## 2. Move or cancel with a reason, and notify the person *(done Nov 30)*

*Built:* a `notifications` table (each person reads only their own) and a bell with an unread
count, a toast you can tap, and a Notices sheet. Three kinds:
- **Cancelled** (phase A): a trigger on `bookings` sends one whenever someone else cancels your
  booking, with the reason. Notices say "by staff" and never name who.
- **Moved** (phase B): staff use **Move…** in booking details (new space and/or time, reason
  required, the person's rules checked for the new slot with the same override as booking). The
  move applies right away and is logged in History; the notice shows Now / Was, "See the new time"
  and "Cancel booking instead".
- **Booked for you** (phase C): a trigger sends one when staff reserve a space on someone's behalf
  (not walk-ins, classes or sessions), with "View that day" and "Cancel booking".
Migrations `20261201000000_notifications.sql`, `20261201010000_staff_move_booking.sql`,
`20261201020000_booked_for_you.sql`.

*Later:* clearing notices. Today the sheet shows the latest 30, and notices older than 90 days
are deleted only when a new cancelled/booked-for-you notice is created for that person. Ideas: a
"Clear read" button, and a nightly cleanup (pg_cron) so the 90-day rule applies to everyone.

*Original plan:*
- `staff_move_booking`: changes the time and/or space. The overlap constraint checks the new slot
  automatically. Each move writes to `booking_changes`.
- Notify the person: an in-app `notifications` table, shown on their next sign-in.
- ~~**Decide:** email as well?~~ **In-app only for now** (Nov 29); email (e.g. Resend) can come later.

## 2b. Staff overrides, never blind *(added and done Nov 29)*

*Built:* `booking_policy_check`, the override warning with "Book anyway" (+ optional note) in the
booking and walk-in sheets, database refusal without `p_override`, overrides logged in
`booking_changes`. **Decided:** walk-ins count toward the upcoming-booking limit; walk-ins are for
today only; "Walk-in now" ends on a half hour. Migrations `20261129000000_…` and
`20261130000000_walkins_count_today_only.sql`.

*Original plan:*

Today the booking limits in `create_booking` (length, upcoming bookings, how far ahead) only apply
when a student or instructor books **for themselves**. When staff book for someone (a walk-in or
a reservation "for" a person), none of that person's limits are checked and staff get no warning.
Also, walk-ins don't count toward a student's "1 upcoming" limit later; only reservations do.
Staff should be able to override most policies, but not blindly.

- A staff-only check function, e.g. `booking_policy_check(p_for, p_space, p_start, p_end)`, that
  returns which of the person's rules this booking would break (already has an upcoming booking,
  longer than their maximum, too far ahead, finals week, …).
- The booking and walk-in sheets call it when staff pick a person and show a warning
  ("Alex already has a booking: Pod 215, 1:30–2:30") with an explicit **Book anyway** button.
- `create_booking` / `staff_walkin` take `p_override boolean` (and an optional note). If the
  booking breaks the person's rules and `p_override` isn't set, the database refuses with the list
  of reasons, so the warning can't be skipped by calling the function directly.
- Record overrides: who overrode which rule, when, and the note (on the booking or in
  `booking_changes` from item 1), visible to staff in the booking details.
- ~~**Decide:** should walk-ins count toward a student's upcoming-booking limit?~~ Yes (Nov 29).

## 3. Visual revamp: phone-first, modern look *(done Nov 29, live)*

Make the site more appealing and modern. It's likely used most on phones, so design for the
phone first and let tablet and desktop grow from there. Front end only: no changes to the
database, the rules or the privacy model.

**Explore first**
- Like Assignment 1: have Claude generate about 25 very different visual styles as static
  mockups of the day view (same fake data), to find ideas.
- Combine the best 2–3 with my own ideas below, then pick one direction before building.

**One room at a time on phones (a "spinner")**
- The phone view shows one space at a time with its day as a vertical timeline. Swipe
  sideways, or turn a wheel/strip of room names, to move to the next space.
- The current room's photo, name and capacity sit at the top. Dots or the strip show which
  space you're on and how many there are (students see 4, instructors 5, staff 6).
- Remember the last room viewed. A "next free" hint per room would help ("free until 2:30").
- Swipe can't be the only way: prev/next buttons, keyboard support, and no motion when the
  phone asks for reduced motion.
- Tablet and desktop keep the side-by-side grid of all spaces (or show 2–3 at once).
- Booking on phones opens a bottom sheet instead of a centered dialog.

**Liquid Glass-style look**
- Inspired by Apple's Liquid Glass: translucent, blurred panels with soft highlights, floating
  rounded controls, and depth. Use it for the header, the day navigation, the room spinner
  and the booking sheet.
- On the web this is approximated with CSS (`backdrop-filter` blur, gradients, borders and
  shadows); Apple's own effects and assets aren't available or reused.
- Keep the calendar itself solid and high-contrast so times and bookings stay easy to read.
  Glass sits on top, not behind the text people need.
- Fallbacks: a solid background when blur isn't supported or the user asks for reduced
  transparency, and a check that text meets contrast guidelines in light and dark mode.
- Watch performance on older phones; blur over large scrolling areas is expensive.

**Also**
- Booking colors stay distinguishable for color-blind users (shape or label, not color only).
- Touch targets at least 44 px.

**Done when:** a student can find a free pod and book it on a phone in a few taps, it looks
right in iPhone Safari and Android Chrome (light and dark), and the desk computer view still
works. Screenshots with `scripts/screenshots.mjs` need Clerk test mode on temporarily, or are
taken by hand.

## 4. Conduct tools (staff only)

- **Warnings log:** a `warnings` table (person, issued by, reason, category, date). It has no RLS
  policy for non-staff, so other users can't see it at all. Staff see each person's history and
  can add a warning.
- **Blocking:** `profiles.blocked_at` and `blocked_reason`. `create_booking` rejects blocked users
  with a clear message. Block and unblock actions are logged.

## 5. Instructor priority

- **Decide the rule first.** Proposal: instructors can book further ahead (for example 21 days
  instead of 7), and can request a slot held by a student. Staff approve the request, which runs
  the move/cancel flow from item 2.
- Current instructor limits (set Nov 17): 3 hours per booking, 3 upcoming bookings, 7 days ahead.

## 6. Account hygiene *(from the Nov 17 security review; deferred until after v2)*

*Partly done Dec 1 (security pass, `docs/Security_Pass.md`):* a person whose sign-in token email no
longer matches their `@uchicago.edu` profile now gets no role, so leaving UChicago or switching to a
non-UChicago email ends access everywhere. Bookings are also rate limited (20 new per hour for
students and instructors). The items below are still open.

- **Re-sign-up lockout:** `profiles.email` is unique, so someone deleted in Clerk and signed up
  again gets a new Clerk id, and profile creation fails. Fix: let `ensure_profile` move the
  existing profile (role, bookings) to the new id when the verified email matches.
- **Email changes:** if an account's primary email is no longer `@uchicago.edu`, the existing
  profile keeps working for direct database calls. Fix: store the email check in the profile,
  updated on each sign-in, and treat a failing profile as "no profile" in `app.my_role()`.
- **Deactivate:** a staff action for people who leave. It could reuse blocking from item 4.

## 7. Next year's calendar

- A Staff tools tab to add, edit and delete `calendar_days` (closed, staff-only, note), so
  2027–28 needs no migration. Staff-only writes through a SECURITY DEFINER function, like
  everything else.

## 8. Usage tracking *(if time allows)*

- SQL views: bookings per space per day, walk-ins (`booked_by ≠ booked_for`), peak hours.
- A simple staff page with tables, not a dashboard.

## 9. Smaller items

- ~~**Branded sign-in page**~~ *(done Nov 29: sand background, CLC logo, serif "Pod Booker", a short
  description, and a note that only `@uchicago.edu` accounts can sign in)*.

- ~~**Tapping a past time does nothing.**~~ *(done Nov 29: "That time has passed. Pick a later
  time." on phone and desktop)*. Show a short notice instead (for example "That time has
  passed. Pick a later time.").
- ~~**After closing (5:00 PM) on a workday**~~ *(done in v2: a "Closed for today" notice with a
  button to the next open day)*.
- ~~Photos of Pods 206, 207 and 215~~ *(done Nov 29: each pod has its own photo)*.
- Free-tier usage limits and alerts on Supabase, Vercel and Clerk.
- ~~Rename the placeholder labels in the test file~~ *(done Nov 29; spaces stay "Pod 2xx" / "Room 2xx")*.
- Check that the Supabase project hasn't paused (free projects pause after a week without
  activity), especially after Thanksgiving week.
- Rename the Supabase project to `pod-booker` (dashboard only).

## 11. Added Nov 29 (from staff testing) *(all done Nov 29)*

- **Show the person's role** (student / instructor) in the header or account menu; today only staff
  get a visible cue (the Staff tools link).
- **Room QR codes on the doors:** each code opens the calendar on that room (after sign-in). If the
  person can't book that room, show a message and links to the rooms they can book.
- **Branded sign-in page** (see item 9).
- **Staff tools in the v2 look:** done. Five mockups in `design/explore5/`; "Glass Tabs" (01) was
  chosen: the calendar's header, a floating glass tab bar with a sliding highlight and counts, and
  one reeded-glass panel per tool.

## 10. For the fair (Dec 1)

- **Demo script:**
  - two browsers, with a booking appearing live in the other
  - the student view next to the staff view (names only for staff)
  - a double-booking attempt failing
  - a Registrar import
- Before/after tally of "is anything open?" interruptions at the desk.
- **Optional:** Clerk production keys, which need a custom domain. Otherwise keep it under known
  limitations.

---

## Open questions

1. ~~Email notifications (Resend) or in-app only?~~ In-app only for now (Nov 29).
2. What exactly should instructor priority do?
3. Should students and instructors also have to give a cancellation reason, or only staff?
4. Visual revamp: which style direction, after the exploration round?
