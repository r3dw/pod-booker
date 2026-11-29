# Pod Booker: v1 write-up

*Record of the v1 write-up draft (Nov 17, 2026). The v2 write-up is [`WRITEUP-v2.md`](WRITEUP-v2.md).*

**Live site:** https://pod-booker.vercel.app (UChicago accounts only)
**Code:** https://github.com/r3dw/pod-booker
**Focus:** Systems

## What it is

The Language Center has six spaces (Room 208, Room 213 and Pods 206, 207, 215, 216). Before
Pod Booker, students had to ask the front desk what was free, instructors filled out a request
form that took up to a day, and the paper schedules on the doors went stale almost immediately.
Pod Booker is one live, login-only calendar for everyone: students book the pods themselves,
instructors can also book Room 208, and staff manage everything, including classes imported
straight from the Registrar's export.

## What works in v1

- Sign-in with an emailed code, limited to `@uchicago.edu` and enforced in the database.
- A live day calendar. When anyone books or cancels, every open calendar updates within about a second.
- Students book pods: half-hour steps, up to 2 hours, one upcoming booking, up to 7 days ahead.
- Instructors can also book Room 208: up to 3 hours, three upcoming bookings.
- Staff can:
  - see who booked what
  - book for others, including one-click walk-ins
  - add classes and recurring sessions
  - import a Registrar class export (.xlsx/.csv)
  - cancel one date or "this and later dates" of a series
  - change people's roles
- Closed days (holidays, Thanksgiving week, breaks), staff-only finals weeks and reading-day
  banners, from the 2026–27 academic calendar.
- "My bookings" (upcoming, past and cancelled), room photos, and a phone layout.

## The systems work

The rules that matter are enforced in Postgres, not in the UI, so they hold no matter how someone calls the API:

- **Identity:** Clerk issues the session token and Supabase accepts it directly. A profile is
  created only if the *signed* token's email ends in uchicago.edu. Roles live in the database,
  everyone starts as a student, and only staff can promote.
- **Authorization:** Row Level Security makes the tables read-only. Every write goes
  through a database function that checks the caller's role and the booking rules in one place.
- **No double-booking:** a Postgres exclusion constraint makes overlapping bookings impossible,
  even for two clicks at the same instant.
- **Privacy in real time:** this was the hardest design problem. Supabase's row-change feed would
  send whole rows, including who booked. Instead:
  - students and instructors read a view with no identity columns
  - a trigger broadcasts only `{space, day}` on a private channel
  - each browser refetches through its own permission-checked query
- **Reliability:** Clerk tokens last only 60 seconds, which broke the live connection at first
  (expired tokens, background tabs dropping). The client now does all of the following:
  - refreshes tokens before they expire
  - keeps a heartbeat in a Web Worker so background tabs aren't throttled
  - rejoins automatically
  - falls back to refreshing every 15 seconds while the connection is down
- **Tests:** about 80 SQL checks run as anonymous, as each role and as a user without a
  profile. They run in a transaction that is rolled back, so real data is never touched.

## Testing with real users

Testers signed in with their own UChicago accounts on Nov 16 and were promoted to their roles in
Staff tools. The tests were successful.

## Changes from the proposal

- **Names:** only staff see who booked. Instructors see the same calendar as students. I
  changed this for privacy; instructors can ask staff.
- **Registrar import (built):** class times are rounded out to the quarter hour, so staff
  bookings use quarter hours while students and instructors keep half hours.
- **Additions:**
  - closed, finals and reading days
  - "My bookings"
  - cancelling the rest of a series
  - students see only the spaces they can book
  - room photos (pulled forward from v2)

## Security decisions

- The database password stays on my machine only. It's never in Vercel or in the browser bundle.
- Clerk runs on development keys (production keys need a custom domain). Test mode is off, so
  every sign-in needs a code sent to a real uchicago.edu inbox.
- Clerk's bot protection can block sign-ups from VPNs or public Wi-Fi. I kept it on; the
  workaround is for staff to create the account in Clerk.

## What's next (v2, Dec 1)

- Move or cancel with a reason, and notify the person.
- Instructor priority.
- A staff-only warnings log and blocking.
- A staff tab for entering next year's closed days.
- Usage tracking, if time allows.
