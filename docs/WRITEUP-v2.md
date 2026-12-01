# Pod Booker: v2 write-up

**Live site:** https://pod-booker.vercel.app (UChicago accounts only)
**Code:** https://github.com/r3dw/pod-booker
**Focus:** Systems
**v1 write-up:** [`WRITEUP-v1.md`](WRITEUP-v1.md) · **Fair demo:** [`DEMO.md`](DEMO.md)

## Summary

v1 (Nov 17) put one live calendar in front of everyone, with the Language Center's booking rules
and privacy enforced in Postgres. v2 (Dec 1) did four things:

1. **Redesigned the app for phones**, where most students use it, after four rounds of design
   exploration.
2. **Made staff actions accountable**: every cancellation records who, when and why, and staff can
   override a person's booking rules only explicitly, with the override logged.
3. **Kept people informed**: staff can move a booking with a reason, and people get an in-app
   notice when staff cancel, move or make a booking for them.
4. **Fixed what testing found**: a walk-in loophole in the limits, a layout bug on short screens,
   and two gaps from a security review.

## What's new in v2

- **Phone-first interface:** one space at a time on a sliding "reeded glass" card (echoing the pods'
  sliding glass doors), a floating switcher with availability rings, and a day timeline that fits the
  screen without scrolling. Desktop shows all six spaces side by side.
- **Availability ring:** green = free, red = in use, never color alone (check vs clock icon, solid vs
  dashed ring, words and times); the arc shows how long that lasts; a star marks your booking.
- **Two-tap booking:** tap a time inside a free stretch, then Book. If you're already at your limit,
  the sheet says so first and links to My bookings.
- **Accountability:** reasons required when staff cancel someone else's booking, a class or a series;
  a staff-only History of cancellations and overrides; students see "cancelled by staff · reason".
- **Staff overrides, never blind:** booking for someone checks their rules; breaking them needs an
  explicit "Book anyway", which is logged with the broken rules and an optional note.
- **Staff move a booking:** **Move…** in booking details picks a new space and/or time; a reason is
  required, the person's rules are checked for the new slot (with the same override), and the move is
  logged in History.
- **Notices:** a bell with an unread count, a toast you can tap, and a Notices sheet. Three kinds:
  *cancelled* (with the reason), *moved* (Now / Was, "See the new time", or "Cancel booking instead")
  and *booked for you* (when staff reserve a space on your behalf, with "Cancel booking"). Notices
  say "by staff" and never name who.
- **Walk-ins:** start now, end on a half hour, are for today only, and count toward the limits.
- **Door QR codes:** a printable card per space; scanning opens that space's calendar after sign-in
  (or explains which spaces you can book). The CLC avatar sits in the center of each code.
- **Smaller things:** each pod has its own photo; spaces in room-number order; the role shown for
  students and instructors; connection status as a colored word (Live / Connecting / Reconnecting)
  with a Local / Preview badge during development, on the calendar and in Staff tools; a branded sign-in page; short-screen support;
  staff tools in the same glass look (chosen from five mockups).

## The systems work

The v1 foundation is unchanged: Clerk's signed token goes straight to Postgres; profiles only for
`@uchicago.edu`; row-level security makes tables read-only; every write goes through a
`SECURITY DEFINER` function; an exclusion constraint prevents double-booking; live updates broadcast
only `{space, day}` on a private channel. v2 built on it:

- **Audit trail in the database.** `bookings` gained `cancelled_by`, `cancelled_at` and
  `cancel_reason`; a new `booking_changes` table records cancellations and overrides. It has a
  staff-only read policy, so students can't see it by any route. The reason requirement is enforced
  in `cancel_booking`/`cancel_series`, not just the form.
- **Moves in place.** `staff_move_booking` updates the booking's space and time (same id), so the
  exclusion constraint checks the new slot and a taken slot is refused. It applies the same time
  rules as booking, checks the person's rules without counting the booking being moved, needs a
  reason, and logs the old and new slot in `booking_changes`.
- **Notices the app can't forget.** A `notifications` table that each person can only read, and only
  their own rows. Nobody writes it directly: triggers on `bookings` add a notice whenever someone
  else cancels your booking or staff reserve one for you, and `staff_move_booking` adds the "moved"
  one, so every path (including future ones) sends a notice. Each notice keeps a snapshot of space,
  time and reason. New notices arrive within about a second, because the calendar already reloads on
  the live `{space, day}` broadcast; no names travel on the channel.
- **Overrides the API can't skip.** `booking_policy_check` (staff-only) lists the rules a booking
  would break for a person: space not open to their role, too long, already at their upcoming limit
  (with that booking named), more than 7 days ahead, finals week. `create_booking` and `staff_walkin`
  refuse such a booking unless `p_override` is set, so calling the API directly gets the same refusal
  as the app, and every override is logged.
- **Consistent limits.** One rule set counts reservations *and* walk-ins toward the upcoming limit,
  for self-booking, the staff check and the in-app notice. Walk-ins outside today are refused, and
  "Walk-in now" rounds its end to the half-hour grid so later reservations line up.
- **Front end without new trust.** The redesign changed no database rules. The day view keeps the
  same data loading and private realtime channel; a pure `day-model` module does the timeline math
  (blocks, "free until" status, a proportional layout capped at 90 px per hour, and a scrolling
  fallback when a day can't fit at tappable sizes).

## Design process

Four rounds of static mockups (50 in `design/`), each round narrowing on the user's feedback:

1. **25 very different styles** (all four pods at once vs one at a time). Favorites: glass carousels,
   3D flow, stories, peek; plus the "free now" orbs.
2. **12 refinements** with the CLC's place and brand: sliding reeded-glass doors, the building's curves,
   the CLC palette and logo (used unmodified on a light surface).
3. **8 refinements** sharing one availability ring, after the decision to use green/red for
   availability (not theme colors) and circles over dots because they carry more information.
4. **5 convergence options** between the two favorites; the chosen design adds a scale cap after a
   test showed the last 15 minutes of a day filling the whole screen.

## Testing

- **SQL tests:** about 125 assertions run as anonymous, each role, and a user without a profile, inside
  a rolled-back transaction. v2 added checks for cancellation records, the History's privacy, the
  policy check, overrides (refused without, logged with), staff-made bookings counting toward limits,
  walk-ins counting and being today-only, walk-in ends on the half hour (that one runs during open
  hours), staff moves (reason required, taken slots refused, the person's rules checked, logged), and
  notices (who gets one and who doesn't, nobody can write them directly, people see only their own).
- **Layout checks:** scripted screenshots of a dev-only preview with sample data
  (`/dev/preview?now=…&role=…`) at phone, landscape, short and desktop sizes, measuring that the page
  never scrolls and no block spills out of its card; the door QR codes were decoded from rendered
  screenshots at two sizes.
- **Real-device and staff testing found real bugs:**
  - On a **foldable phone**, bookings spilled out of the card in portrait and the timeline collapsed in
    landscape. Cause: short screens, not the device. Fix: a compact layout under 640 px tall and a
    scrolling timeline when a day can't fit.
  - **Staff testing** showed staff could book several walk-ins for one student with no warning:
    walk-ins didn't count toward limits. Fix: walk-ins count, walk-ins are today-only, and the
    override warning covers them.
  - On a **phone in the afternoon**, the hour labels sat about two hours below their lines and 4 and
    5 PM fell off, so the day looked like it ended at 3. Cause: the afternoon layout added the
    morning strip's height twice when placing labels. Fix: one offset in the layout math; hour lines
    in free time are now solid and half hours dashed, so labels match visibly.
  - A desktop crash on first load (a hidden phone element measured as zero width) was caught in local
    testing before release.

## Security review (Nov 17) and follow-ups

- **Instructors had no booking limits** → 3 hours and 3 upcoming bookings, enforced in the database.
- **Realtime public channels** → turned off in Supabase.
- **Clerk test mode** (a fixed sign-in code) → turned off, and the test user deleted.
- **No record of who cancelled** → the audit trail above.
- **Staff could exceed a person's limits silently** → overrides that are explicit and logged.

## Known limitations

- Clerk runs on development keys (production keys need a custom domain), so its form shows
  "Development mode".
- Clerk's bot protection can block sign-ups from VPNs or public Wi-Fi; staff can create the account
  in Clerk.
- Supabase free projects pause after a week without activity.

## What's next

Clearing old notices (a "Clear read" button and a nightly cleanup); instructor priority (rule to be defined); a staff-only warnings log and blocking; account hygiene (re-sign-up, email changes, deactivation); a Staff tools tab for next year's closed days; usage tracking; a before/after tally of "is anything open?" questions at the desk once the door cards are up. Details in `PLAN.md`.
