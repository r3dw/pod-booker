# Pod Booker: security pass (Dec 1, 2026)

A review of the whole project for security problems, the morning of the v2 project fair.
No critical or high-severity problems were found. Findings are listed most serious first, each
with how to check the fix. An earlier review (Nov 17) is summarized in `WRITEUP-v2.md`.

## What was reviewed

- **Database:** all 15 migrations in `supabase/migrations/`: every table's grants and row-level
  security policies, every function (role checks, `search_path`, who may execute it), the
  triggers, the name-free `calendar_public` view, and the Realtime broadcast and its policy.
- **Server and app code:** the Clerk middleware (`src/proxy.ts`), the server pages, how URL
  inputs (`?space`, `?day`) are validated, how search filters are built, and use of risky browser
  APIs (`dangerouslySetInnerHTML`, `eval`, storage).
- **Repository:** tracked files and the full git history scanned for secrets and committed `.env`
  files.
- **Dependencies:** `npm audit`.
- **Live site:** response headers, and that the dev-only pages return 404.

## Findings

### 1. Medium: people who leave UChicago keep access

The `@uchicago.edu` check ran only in `ensure_profile`, when a profile is created or refreshed.
Every other function and policy trusted the existing profile. Someone whose Clerk email later
changed to a non-UChicago address, or who stayed signed in after leaving, could still read the
calendar and book through the API, even though the page itself showed them an error. (PLAN.md
item 6, "account hygiene".)

- **Fix:** `app.my_role()` returns a role only while the email in the signed Clerk token still
  matches the profile's email. Every policy and function uses `my_role()`, so one change closes
  every path.
- **Check:** SQL tests that sign in an existing student and an existing staff member with a
  `gmail.com` email in the token: the calendar and spaces are empty, booking is refused, staff
  powers are gone; and all existing tests still pass.

### 2. Medium: Clerk runs on development keys

Clerk says development instances aren't meant for real use: they handle session tokens more
loosely, cap the number of users, and show "Development mode" on the sign-in form. Already listed
under known limitations, because production keys need a custom domain.

- **Fix:** a Clerk production instance on a custom domain (after the fair).
- **Check:** Clerk's dashboard shows Production, and the publishable key in Vercel starts with
  `pk_live_` (check only the prefix).

### 3. Medium-low: staff accounts are protected only by an emailed code

A staff account can promote anyone, see every name and cancel anything. Anyone who gets into a
staff member's email gets all of that.

- **Fix:** turn on multi-factor sign-in in Clerk and have staff enroll. For strict enforcement,
  add a second-factor claim to the session token and require it in `app.is_staff()`.
- **Check:** sign in as staff with only the email code; staff actions are refused.

### 4. Low: no limit on how fast someone can book and cancel

A student with a script could book and cancel in a loop. Every change makes every open calendar
reload (the live broadcast), and every cancellation adds a history row.

- **Fix:** a cap in `create_booking`: students and instructors can create at most 20 bookings per
  hour (cancelled ones count). Staff are exempt (imports and series create many at once).
- **Check:** an SQL test where 20 book-and-cancel rounds succeed and the 21st booking is refused.

### 5. Low: missing browser security headers

The live site sends only `Strict-Transport-Security`. There's no rule against other sites framing
it, and no `X-Content-Type-Options` or `Referrer-Policy`. Clerk's `SameSite=Lax` cookie already
limits the framing (clickjacking) risk.

- **Fix:** headers in `next.config.ts`: `Content-Security-Policy: frame-ancestors 'none'`,
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`. A full CSP needs testing with Clerk; later.
- **Check:** `curl -sI https://pod-booker.vercel.app/sign-in` lists the headers; a test page that
  frames the site shows nothing.

### 6. Low: some text fields have no length limit

Cancellation reasons are capped at 500 characters, but booking titles, walk-in notes, override
notes and `display_name` are not. `display_name` comes from the name each person sets in Clerk
(user-controlled) and is shown to staff; a misleading name is possible, so staff should go by
email.

- **Fix:** length checks in the database (e.g. 200 for titles, 100 for names) and trimming in
  `ensure_profile`.
- **Check:** an SQL test where a 10,000-character title is refused.

### 7. Info: dependency warnings in development tools only

`npm audit` reports 8 issues, all in development tools (the eslint chain, and `cross-spawn`, which
affects Windows only). None of it ships to the site. Production dependencies: **0** known issues.

- **Fix:** `npm audit fix` after the fair.
- **Check:** `npm audit`.

### 8. Info: design mockups use realistic-looking addresses

`design/explore5/staff-data.js` has invented names with plausible `@uchicago.edu` addresses
(`pshah@`, `jtaylor@`, …) in a public repository. A real person may own one.

- **Fix:** switch them to `@example.edu`.
- **Check:** `git grep "@uchicago.edu" design/` comes back empty.

## What's solid

- **Writes:** users can only read tables; every write goes through a checked `SECURITY DEFINER`
  function with `search_path = ''`, and anonymous users are denied every function and table.
- **Privacy:** the calendar students and instructors read (`calendar_public`) has no identity
  columns. Live updates carry only `{space_id, day}`, on a private channel that only users with a
  profile can join and that no client can post to.
- **Notices:** each person can read only their own; nobody can write them directly.
- **Double-booking:** a Postgres exclusion constraint makes overlaps impossible, even for
  simultaneous requests (`scripts/race-demo.sh` shows it).
- **Inputs:** `?space` and `?day` are validated; the people search strips characters that could
  change the PostgREST filter.
- **Secrets:** none in the repository or its history; `.env*` files are ignored.
- **Dev pages:** `/dev/*` returns 404 on the live site.

## Not visible from the code: dashboard settings to confirm

- **Clerk:** the session token's `email` claim uses the verified primary email.
- **Supabase:** only the `public` schema is exposed through the Data API; Realtime "Allow public
  access" is off.
- **Vercel:** no `SUPABASE_DB_URL` and no secret keys in the project's environment variables, and
  nothing secret has a `NEXT_PUBLIC_` prefix.
- **Database grants:** anonymous users can't execute any function or read any table:

  ```sql
  select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute')
  union all
  select 'table ' || table_name from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public';
  ```

  Expected: no rows.

## Suggested order

Findings 1 and 4 together (one database change with tests), then 5 and 6, then 3. Clerk
production keys (2) depend on a custom domain. 7 and 8 are quick cleanups.

---

## Addressed (Dec 1, 2026)

Findings 1 and 4 were fixed the same day, in one migration:
`supabase/migrations/20261201030000_security_active_members_rate_limit.sql`.

### Finding 1: people who leave UChicago keep access (fixed)

- **Change:** `app.my_role()` now returns a role only while the email in the signed Clerk token
  matches the profile's email (ignoring case and surrounding spaces). Profile emails are always
  `@uchicago.edu` (a check constraint), so a token with any other email gets no role. Because
  `my_role()` gates every policy and function (spaces, calendar, calendar days, the Realtime
  channel, `is_staff()`, booking), this one change closes every path. `ensure_profile` refreshes
  the profile's email on each page load, so a change to another `@uchicago.edu` address catches
  up on the next load.
- **What still works by id:** reading your *own* profile, bookings and notices, which exposes
  nothing about anyone else.
- **Tests added (7):** a token with a `gmail.com` email sees an empty calendar, reads no spaces and
  can't book; a staff profile with a non-uchicago token email loses staff powers and can't read
  the change history; a token email that doesn't match the profile gets no role; the match ignores
  case and spaces. The test sign-in helper now puts each person's profile email in the token, as a
  real Clerk token does.
- **Rollback, if ever needed:** restore the previous one-line `my_role()` (in the migration's
  header comment).

### Finding 4: no limit on how fast someone can book and cancel (fixed)

- **Change:** `create_booking` refuses a student's or instructor's 21st new booking within an hour
  ("Too many bookings in the last hour. Try again later."). Cancelled bookings count, so
  book-and-cancel loops are capped. The check runs under the same per-person lock as the other
  limits. Staff are exempt (imports and series create many bookings at once).
- **Tests added (3):** 20 book-and-cancel rounds succeed; the 21st booking is refused; staff
  aren't limited.

### How the fixes were verified

1. **Dry run:** the migration and the full test suite ran together in one transaction that rolled
   back, so the live database was untouched until everything passed.
2. **Applied** to the live database, then the full suite (now about 125 checks) passed again
   against the live schema.
3. **Live app check** with real Clerk sign-ins (student and staff): calendar, Live connection,
   booking and cancelling, staff names, Staff tools and History.
4. `scripts/race-demo.sh` updated so its test students' token emails match their profiles.

### Still open

Findings 2 (Clerk production keys), 3 (staff multi-factor sign-in), 5 (security headers),
6 (text length limits), 7 (dev dependency updates) and 8 (mockup addresses), in the order above.
