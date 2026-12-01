# Pod Booker

A live, login-only booking calendar for six study spaces (2 rooms, 4 pods) at UChicago Language Center.
Course project for *Design, Build, Ship* (MPCS 51238, Autumn 2026). Focus: **Systems**.

**Live site:** https://pod-booker.vercel.app (UChicago accounts only)

<p>
  <img src="docs/v2-phone.png" alt="Pod Booker on a phone: Pod 215's day on a frosted glass card, free time in green with Book buttons, and availability rings for the four pods at the bottom" width="260">
  &nbsp;
  <img src="docs/v2-desktop.png" alt="Pod Booker on a desktop: all six spaces side by side, each with its name, availability ring and status, over a shared time grid" width="560">
</p>

*Sample data from the dev preview (`/dev/preview`). Left: a student's phone. Right: the staff view on the desk computer.*

## The problem

The Language Center has six rooms that it can book at its discretion. We need to 
track the rooms' usage but using the university's system requires staff time and is clunky. Four of the rooms can be used by students for study rooms but students are not allowed to book the rooms in the university system, so they 
must ask someone at the front desk for help to determine what is available. Instructors can request to book the rooms, but the process requires submission of a request form which takes up to 24 hours to be processed. Additionally, students, instructors and staff can't easily tell which of the six spaces are available and for how long, though we post paper schedules on the doors. Staff keep answering "is anything open?", and printed weekly schedules go stale almost immediately. 

Pod Booker puts one live calendar in front of everyone.

## What it does

| | Students | Instructors | Staff |
|---|---|---|---|
| Sign in with an emailed code, `@uchicago.edu` only | ✓ | ✓ | ✓ |
| Live day calendar (students see the 4 pods, instructors also Room 208, staff all six) | ✓ | ✓ | ✓ |
| "Free now" availability ring for every space they can book | ✓ | ✓ | ✓ |
| Book in two taps: tap a time, then Book | ✓ | ✓ | ✓ |
| See class/session names and booked/free | ✓ | ✓ | ✓ |
| See **who** booked and who made the booking | | | ✓ |
| Book the pods | ✓ | ✓ | ✓ |
| Book Room 208 | | ✓ | ✓ |
| Book Room 213 | | | ✓ |
| Cancel own upcoming bookings; "My bookings" list and history | ✓ | ✓ | ✓ |
| Book for someone else, quick walk-ins (start now, end on a half hour) | | | ✓ |
| Warned before booking someone over their limits; override is explicit and logged | | | ✓ |
| Add classes and recurring sessions (expanded to dated bookings) | | | ✓ |
| Import classes from a Registrar export (.xlsx/.csv) | | | ✓ |
| Cancel any booking, one date or "this and later" of a series (with a reason) | | | ✓ |
| Move a booking to another time or space (with a reason; the person is told) | | | ✓ |
| History of cancellations, moves and overrides (who, when, why) | | | ✓ |
| See who cancelled your booking and why | ✓ | ✓ | ✓ |
| Notices (bell): staff cancelled, moved or made a booking for you; cancel from the notice | ✓ | ✓ | ✓ |
| Change people's roles | | | ✓ |

**Booking rules** (enforced in the database): Monday–Friday, 8:30 AM–5:00 PM, America/Chicago;
nothing in the past. Students and instructors book in half-hour steps, up to 7 days ahead; staff
and imported classes can use quarter hours. Students: at most 2 hours per booking and one upcoming
booking at a time. Instructors: at most 3 hours per booking and three upcoming bookings. Walk-ins
count toward these limits, are for today only, and end on a half hour. Staff can book for someone
past their limits only with an explicit, logged override, and must give a reason when cancelling
someone else's booking. The spaces are closed on University holidays, Thanksgiving week and between
quarters; during finals week only staff and classes can book; reading days show a banner.

## The interface (v2)

Redesigned for v2 after four rounds of design exploration (50 static mockups in `design/`; the chosen
one is `design/explore4/05-glass-sand-editorial.html`). It echoes the Language Center itself: the
reeded sliding-glass doors on the pods, the building's curves, and the CLC colors.

- **Phone (most use):** one space at a time on a frosted, reeded-glass card; swipe sideways or tap a
  ring in the floating switcher to change space. The day fits the screen without scrolling: the past
  folds into one "Earlier" row, the rest of the day is drawn to scale, and in the afternoon the
  morning comes back in miniature (the upcoming part never gets more than 90 px per hour, so the last
  half hour doesn't fill the screen).
- **Desktop / desk computer:** every space side by side over one time grid, each with its name,
  ring and status; click any free half hour. Each free half hour shows its own time ("+ 9:30") in
  every column, not only on the left edge, as a visual aid: nobody has to follow a row across six
  columns to know what time they're clicking.
- **Availability ring:** green = free, red = in use, in every theme, and never color alone: free is a
  solid ring with a check, in use is dashed with a clock, and the words and time are always there.
  The arc shows how long that lasts (full ring = 3 hours or more); a star marks a space where you
  have a booking.
- **Booking:** tap a time inside a free stretch and the sheet opens with that half hour and 1 hour
  preselected; tap **Book**. Start and length can be changed (30 min–2 h for students, capped by the
  next booking and closing). If you're already at your limit (students 1 upcoming booking,
  instructors 3), the sheet says so before you try and links to My bookings.
- **Short screens** (phones in landscape, foldables, small windows): compact header and switcher;
  if the day still can't fit at a tappable size, the timeline scrolls inside the card.
- **Branding:** the official CLC logo, used unmodified on a solid light surface, and the CLC palette
  (Maroon `#800000`, Signature Grey `#58595B`, Lake `#007396`, Goldenrod `#EAAA00`) with warm sand,
  sage and maple from the building's interior. System fonts only (a serif for headings).
- **Staff tools** use the same look (chosen from five mockups in `design/explore5/`): the calendar's
  header with a link back, a floating glass tab bar with counts (classes ahead, people, overrides this
  week), and one reeded-glass panel per tool.
- **Dev preview:** `/dev/preview?now=11:10&role=student` (or `instructor`, `staff`) renders the
  calendar with sample data at any time of day, without signing in. It returns 404 in production.

## Architecture

```
Browser (Next.js 16, React 19)
   │  Clerk session token (JWT, includes sub + email)
   ▼
Supabase Postgres ── RLS policies + SECURITY DEFINER functions (all writes)
   │  trigger on bookings → realtime.send({space_id, day})  (private topic, no names)
   ▼
Supabase Realtime ──► every open calendar refetches that day
```

- **Hosting:** Vercel. **Auth:** Clerk (email code). **Data, rules, live updates:** Supabase. All free tiers.
- **Clerk → Supabase:** Supabase's Clerk third-party auth accepts the Clerk token directly, so
  Postgres sees `auth.jwt()->>'sub'` (the Clerk user id) and RLS can use it. No webhook, no second login.
- **Roles live in the database** (`profiles.role`: `student | instructor | staff`), not in Clerk.
  Everyone starts as a student; only staff can promote.

### Security model

- **UChicago only, enforced in Postgres.** A profile is created on first sign-in by
  `ensure_profile()`, which takes the email from the *signed* token (a custom Clerk session claim),
  never from the browser, and rejects anything that isn't `@uchicago.edu`. A Clerk account without
  a profile sees an empty calendar and can't book.
- **No direct writes.** Signed-in users can only `SELECT`, and RLS limits that to their own rows
  (staff: all rows). Every write goes through a `SECURITY DEFINER` function (`create_booking`,
  `cancel_booking`, `staff_walkin`, `staff_move_booking`, `create_series`, `cancel_series`, `set_user_role`) that checks the
  caller's role and the booking rules in one place. Anonymous users get nothing.
- **Accountability.** Every cancellation records who, when and why (`cancelled_by`, `cancelled_at`,
  `cancel_reason`), and cancellations, moves and staff overrides go into `booking_changes`, a history only
  staff can read. The person affected gets an in-app notice, written by the database (triggers and
  `staff_move_booking`), never by the browser; notices say "by staff" and never name who. Staff booking for someone get that person's rules checked
  (`booking_policy_check`); the database refuses a booking that breaks them unless staff confirm the
  override, so the warning can't be skipped by calling the API directly.
- **No double-booking.** A Postgres exclusion constraint (`btree_gist`, `space_id WITH =, during WITH &&`,
  active bookings only) makes overlaps impossible, even for two clicks at the same instant.
  A per-user advisory lock stops two quick clicks from both passing the "one upcoming booking" rule.

### The privacy + realtime problem

RLS hides rows, not columns, and Realtime "Postgres Changes" would send whole rows, including who
booked. So:

1. Students and instructors read **`calendar_public`**, a view with time, space, kind and a title
   that is the class/session name or just "Booked". It has no identity columns.
2. Live updates are a **broadcast** sent by a trigger: `{space_id, day}` only, on a *private*
   Realtime topic that only users with a profile can join. Clients refetch that day through their
   normal, RLS-protected query.

Making this reliable with Clerk tokens (which last 60 s) took some care: the client fetches a fresh
token before each channel join, never hands Realtime a nearly expired or empty token, refreshes on a
15 s heartbeat in a Web Worker (so background tabs aren't throttled), rejoins automatically, and
falls back to refreshing every 15 s while the live connection is down.

## Data model

- `profiles(id = Clerk user id, email, display_name, role)`
- `spaces(id, name, kind room|pod, capacity, bookable_by role[])`
- `bookings(space_id, starts_at, ends_at, during tstzrange, kind class|recurring|reservation|walkin,
  title, booked_for, booked_by, series_id, status active|cancelled, cancelled_by, cancelled_at, cancel_reason)`
- `booking_changes(booking_id, action cancel|override|move, reason, details, changed_by, changed_at)`:
  staff-only history
- `notifications(user_id, kind cancelled|moved|booked_for_you, booking_id, space_name, starts_at,
  ends_at, reason, details, created_at, read_at)`: each person reads only their own
- `calendar_days(day, kind closed|staff_only|note, label)`: holidays, breaks, finals week and
  reading days, seeded from the 2026–27 academic calendar

Recurring classes/sessions are expanded into one row per date sharing a `series_id`, so the overlap
constraint keeps working and a series can be cancelled by id.

## Tests

`supabase/tests/01_rls_and_rules.sql`: about 115 SQL assertions run as anonymous, each role, and a
user with no profile: the uchicago.edu check, RLS on every table, the privacy of `calendar_public`,
every booking rule, the overlap constraint, series conflicts, closed and finals-week days,
quarter-hour rules, the Registrar import, role changes, cancellation records, staff overrides,
walk-in rules, staff moves and notices, and that broadcast
payloads contain no names. It runs inside a transaction that is rolled back, so it never changes
real data.

```sh
scripts/db.sh test
```

## Running locally

Requirements: Node 20+, a Clerk app, a Supabase project, and `psql` (`brew install libpq`) for
migrations and tests.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the Clerk keys and the Supabase URL +
   **publishable** key. For migrations/tests, also add `SUPABASE_DB_URL` (Supabase → Connect →
   Session pooler). That one contains the database password: keep it out of Vercel and never
   prefix it with `NEXT_PUBLIC_`.
3. Clerk: enable the Supabase integration; add session-token claims
   `{"email": "{{user.primary_email_address}}", "name": "{{user.full_name}}"}`.
   Supabase: Authentication → Third-Party Auth → add Clerk with your Clerk domain.
4. Apply migrations in order: `scripts/db.sh apply supabase/migrations/<file>.sql`
5. `npm run dev` → http://localhost:3000. The first account starts as a student; promote it once
   with `scripts/db.sh sql "update public.profiles set role = 'staff' where email = '…'"`.

## Repository layout

```
src/app/              pages: calendar (/), staff tools (/staff), sign-in, dev preview (/dev/preview)
src/components/       day view + its stylesheet, availability ring, booking sheet, My bookings, staff tools
src/lib/              day model (blocks, status, timeline layout), Supabase clients, Chicago-time helpers, types
public/brand/         CLC logo files (official, unmodified)
src/proxy.ts          Clerk middleware (Next 16 calls middleware "proxy")
supabase/migrations/  schema, RLS, functions, data changes (applied in order)
supabase/tests/       SQL test suite
scripts/db.sh         apply migrations / run tests / one-off SQL without printing the DB URL
design/               v2 design explorations: calendar rounds 1–4, staff tools (explore5), briefs, contact sheets
                      (view with `node design/serve.mjs` → http://127.0.0.1:4321/design/explore4/)
docs/                 README screenshots, door cards (room-cards/), fair demo (DEMO.md),
                      write-ups (WRITEUP-v1.md, WRITEUP-v2.md)
PLAN.md               v2 plan (Dec 1)
PLAN-v1.md            v1 plan: decisions, schema, RLS design, schedule
```

## Changes from the proposal

- **Instructors see the same calendar as students** (class names, booked/free). Only staff see names.
  Instructors who need to know who booked a space can ask staff.
- **Registrar import is built:** Staff tools → Import from Registrar reads the export in the browser,
  rounds class times out to the quarter hour, merges duplicate rows, skips past meetings and closed
  days, and lists any conflicts.
- **Additions:** "My bookings" (upcoming, past and cancelled), cancel "this and later dates" for series;
  closed, finals-week and reading days from the academic calendar; students and instructors see only
  the spaces they can book; room photos (tap a space's name).
- **v2:** the redesigned interface above; instructor limits (3 hours, 3 upcoming bookings), added
  after a security review found instructors had no limits.

## Known limitations

- Clerk is on development keys (fine for this course; production keys need a custom domain).
  Test mode is off, so every sign-in needs a code sent to a real inbox.
- Clerk's bot protection can block sign-ups from VPNs or public Wi-Fi. It stays on; the workaround
  is for staff to create the account in Clerk → Users.
- Supabase free projects pause after a week without activity.

## v2 (Dec 1) and next

**Done for v2:** the visual revamp (phone-first carousel, availability rings, two-tap booking,
short-screen support, CLC branding); instructor booking limits; who cancelled and why, with a
staff-only history; staff overrides that are never blind; walk-ins that count toward limits, are for
today only and end on a half hour; door QR codes; a branded sign-in page; the person's role in the
header; each pod's own photo; staff tools in the same glass look; staff moves with a reason, and
in-app notices when staff cancel, move or make a booking for someone.

**Next** (see `PLAN.md`): instructor priority; clearing old notices; a staff-only warnings log and blocking; account hygiene; a Staff tools tab for next year's
closed days; usage tracking. The v1 plan is in `PLAN-v1.md`.
