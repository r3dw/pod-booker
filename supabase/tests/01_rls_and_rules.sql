-- RLS, privacy, and booking-rule tests. Run with: scripts/db.sh test
-- Everything happens inside one transaction that is rolled back at the end,
-- so the real database is untouched. Any failure stops the run with "FAIL: …".

\pset tuples_only on
\pset format unaligned

begin;

------------------------------------------------------------------------------
-- Test helpers and fixtures (as the postgres owner)
------------------------------------------------------------------------------

create schema tests;
grant usage on schema tests to authenticated, anon;

-- Next weekday strictly after today (Chicago), and a weekday in the past.
create function tests.day(offset_days int default 0) returns date language sql stable as $$
  select d::date from generate_series(
           (now() at time zone 'America/Chicago')::date + 1 + offset_days,
           (now() at time zone 'America/Chicago')::date + 10 + offset_days, interval '1 day') d
  where extract(isodow from d) between 1 and 5 order by d limit 1
$$;
create function tests.past_day() returns date language sql stable as $$
  select d::date from generate_series(
           (now() at time zone 'America/Chicago')::date - 7,
           (now() at time zone 'America/Chicago')::date - 1, interval '1 day') d
  where extract(isodow from d) between 1 and 5 order by d desc limit 1
$$;
-- A Chicago wall-clock time on tests.day().
create function tests.at(h int, m int default 0, d date default null) returns timestamptz
language sql stable as $$
  select (coalesce(d, tests.day()) + make_time(h, m, 0)) at time zone 'America/Chicago'
$$;

-- The n-th weekday after today (Chicago), n = 1 is the same as tests.day().
create function tests.nth_day(n int) returns date language sql stable as $$
  select d::date from generate_series(
           (now() at time zone 'America/Chicago')::date + 1,
           (now() at time zone 'America/Chicago')::date + 14, interval '1 day') d
  where extract(isodow from d) between 1 and 5 order by d offset n - 1 limit 1
$$;

-- Act as a signed-in Clerk user (what the Supabase Clerk integration does per request).
-- Like a real Clerk token, the email claim is the person's email: when none is given, it's taken
-- from their profile (SECURITY DEFINER so it can read profiles whatever role is active).
create function tests.login(sub text, email text default null) returns void
language sql security definer set search_path = '' as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', sub, 'role', 'authenticated',
                      'email', coalesce(email, (select p.email from public.profiles p where p.id = sub)))::text, true)
$$;

create function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

create function tests.fails(stmt text, pattern text, msg text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (no error from: %)', msg, stmt;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  if sqlerrm !~* pattern then
    raise exception 'FAIL: % (got "%", expected /%/)', msg, sqlerrm, pattern;
  end if;
  raise notice 'ok - %', msg;
end $$;

grant execute on all functions in schema tests to authenticated, anon;

-- Start from an empty calendar so real bookings can't collide with the tests.
-- (Inside this transaction only; rolled back at the end.)
delete from public.bookings;
delete from public.calendar_days;

insert into public.profiles (id, email, role) values
  ('t_sa',    'sa@uchicago.edu',    'student'),
  ('t_sb',    'sb@uchicago.edu',    'student'),
  ('t_inst',  'inst@uchicago.edu',  'instructor'),
  ('t_staff', 'staff@uchicago.edu', 'staff');

------------------------------------------------------------------------------
-- Anonymous: nothing
------------------------------------------------------------------------------

set local role anon;
select tests.fails('select * from public.spaces',          'permission denied', 'anon cannot read spaces');
select tests.fails('select * from public.calendar_public', 'permission denied', 'anon cannot read calendar');
select tests.fails('select * from public.bookings',        'permission denied', 'anon cannot read bookings');
select tests.fails($$select public.create_booking(3::smallint, now(), now() + interval '1 hour')$$,
                   'permission denied', 'anon cannot call create_booking');

------------------------------------------------------------------------------
-- Profiles: uchicago.edu only, enforced in the database
------------------------------------------------------------------------------

set local role authenticated;

select tests.login('t_new', 'someone@gmail.com');
select tests.fails('select public.ensure_profile()', 'uchicago\.edu', 'non-uchicago email cannot create a profile');
select tests.login('t_new', 'someone@cs.uchicago.edu.evil.com');
select tests.fails('select public.ensure_profile()', 'uchicago\.edu', 'look-alike domain rejected');
select tests.login('t_new', null);
select tests.fails('select public.ensure_profile()', 'email claim', 'token without email claim rejected');
select tests.login('t_new', 'New@UChicago.edu');
select tests.ok((select role = 'student' and email = 'new@uchicago.edu' from public.ensure_profile()),
                'first sign-in creates a student profile (email lower-cased)');
select tests.ok((select role = 'student' from public.ensure_profile()), 'ensure_profile is idempotent');

------------------------------------------------------------------------------
-- Student A books; rules
------------------------------------------------------------------------------

select tests.login('t_sa');
select tests.ok(public.create_booking(3::smallint, tests.at(10), tests.at(11)) is not null,
                'student books Pod 206 for 1 h');
select tests.fails($$select public.create_booking(4::smallint, tests.at(13), tests.at(14))$$,
                   'already have an upcoming', 'student limited to 1 upcoming booking');
select tests.fails($$insert into public.bookings (space_id, starts_at, ends_at, kind, booked_by)
                     values (4, tests.at(13), tests.at(14), 'reservation', 't_sa')$$,
                   'permission denied', 'student cannot insert into bookings directly');
select tests.fails($$update public.bookings set ends_at = ends_at + interval '3 hours'$$,
                   'permission denied', 'student cannot update bookings directly');

select tests.login('t_sb');
select tests.fails($$select public.create_booking(2::smallint, tests.at(10), tests.at(11))$$,
                   'can''t be booked', 'student cannot book staff-only Room 213 via RPC');
select tests.fails($$select public.create_booking(1::smallint, tests.at(10), tests.at(11))$$,
                   'can''t be booked', 'student cannot book instructor Room 208 via RPC');
select tests.fails($$select public.create_booking(4::smallint, tests.at(9), tests.at(12))$$,
                   '2 hours', 'student max 2 h');
select tests.fails($$select public.create_booking(4::smallint, tests.at(10, 15), tests.at(11, 15))$$,
                   'half hour', 'bookings on the half-hour grid');
select tests.fails($$select public.create_booking(4::smallint, tests.at(8), tests.at(9))$$,
                   'Monday–Friday, 8:30', 'no booking before 8:30');
select tests.fails($$select public.create_booking(4::smallint, tests.at(16, 30), tests.at(17, 30))$$,
                   'Monday–Friday, 8:30', 'no booking past 5:00');
select tests.fails($$select public.create_booking(4::smallint,
                       tests.at(10, 0, tests.day() + (6 - extract(isodow from tests.day())::int)),
                       tests.at(11, 0, tests.day() + (6 - extract(isodow from tests.day())::int)))$$,
                   'Monday–Friday', 'no weekend bookings');
select tests.fails($$select public.create_booking(4::smallint, tests.at(10, 0, tests.past_day()),
                                                   tests.at(11, 0, tests.past_day()))$$,
                   'already passed', 'no booking in the past');
select tests.fails($$select public.create_booking(4::smallint, tests.at(10, 0, tests.day(8)),
                                                   tests.at(11, 0, tests.day(8)))$$,
                   'ahead', 'no booking more than 7 days ahead');
select tests.fails($$select public.create_booking(3::smallint, tests.at(10, 30), tests.at(11, 30))$$,
                   'just taken', 'overlapping booking rejected (exclusion constraint)');
select tests.fails($$select public.create_booking(4::smallint, tests.at(13), tests.at(14), 'class', 'Fake class')$$,
                   'Only staff', 'student cannot create a class');
select tests.fails($$select public.create_booking(4::smallint, tests.at(13), tests.at(14), 'reservation', null, 't_sa')$$,
                   'Only staff', 'student cannot book for someone else');
select tests.fails($$select public.set_user_role('t_sb', 'staff')$$,
                   'Only staff', 'student cannot promote themselves');
select tests.fails($$select public.cancel_series(gen_random_uuid())$$,
                   'Only staff', 'student cannot cancel a series');

------------------------------------------------------------------------------
-- Privacy: student B can't see who booked, by any route
------------------------------------------------------------------------------

select tests.ok((select count(*) = 0 from public.bookings), 'student B sees none of A''s rows in bookings');
select tests.ok((select count(*) = 1 from public.profiles), 'student sees only their own profile');
select tests.ok((select count(*) = 6 from public.spaces), 'student with a profile reads all six spaces');
select tests.ok((select title = 'Booked' and not is_mine from public.calendar_public where space_id = 3),
                'calendar shows A''s booking as "Booked", not mine');
select tests.ok(not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'calendar_public'
                              and column_name in ('booked_for', 'booked_by', 'email', 'display_name')),
                'calendar_public has no identity columns');
select tests.fails($$select public.cancel_booking((select id from public.calendar_public where space_id = 3))$$,
                   'not found', 'student cannot cancel someone else''s booking');

-- No profile = nothing (e.g. a non-uchicago Clerk account).
select tests.login('t_ghost', 'ghost@uchicago.edu');
select tests.ok((select count(*) = 0 from public.calendar_public), 'user without profile sees an empty calendar');
select tests.ok((select count(*) = 0 from public.spaces), 'user without profile cannot read spaces');
select tests.fails($$select public.create_booking(4::smallint, tests.at(13), tests.at(14))$$,
                   'no profile', 'user without profile cannot book');

-- A cancels own booking, then can book again.
select tests.login('t_sa');
select tests.ok((select is_mine from public.calendar_public where space_id = 3), 'owner sees is_mine');
select public.cancel_booking((select id from public.bookings where booked_for = 't_sa'));
select tests.ok((select count(*) = 0 from public.calendar_public where space_id = 3), 'cancelled booking leaves the calendar');
select tests.ok(public.create_booking(3::smallint, tests.at(10), tests.at(12)) is not null,
                'after cancelling, student can book again (2 h)');

------------------------------------------------------------------------------
-- Instructor
------------------------------------------------------------------------------

select tests.login('t_inst');
select tests.ok(public.create_booking(1::smallint, tests.at(9), tests.at(11, 30)) is not null,
                'instructor books Room 208 for 2.5 h');
select tests.fails($$select public.create_booking(2::smallint, tests.at(13), tests.at(14))$$,
                   'can''t be booked', 'instructor cannot book staff-only Room 213');

------------------------------------------------------------------------------
-- Staff
------------------------------------------------------------------------------

select tests.login('t_staff');
select tests.ok((select count(*) = 3 from public.bookings), 'staff see all bookings, including cancelled');
select tests.ok((select count(*) = 2 from public.bookings where status = 'active'), 'two active bookings so far');
select tests.ok((select count(*) >= 5 from public.profiles), 'staff see all profiles');
select public.create_booking(4::smallint, tests.at(13), tests.at(14), 'reservation', null, 't_sb') as onbehalf_id \gset
select tests.ok((select booked_for = 't_sb' and booked_by = 't_staff' from public.bookings where id = :'onbehalf_id'),
                'staff book on behalf of a student');
select tests.fails($$select public.create_booking(3::smallint, tests.at(11), tests.at(12))$$,
                   'just taken', 'staff cannot double-book either');
select tests.ok(public.create_booking(2::smallint, tests.at(13), tests.at(16)) is not null,
                'staff book Room 213 for 3 h');

-- Series: conflict reported, nothing inserted; then skip conflicts.
select tests.fails(format($$select public.create_series(1::smallint, 'class', 'MPCS 51238', %L, %L, '{%s}', '10:00', '11:00')$$,
                          tests.day(), tests.day() + 14, extract(isodow from tests.day())::int),
                   'Conflicts on', 'series conflicting with a booking is rejected');
select tests.ok((select count(*) = 0 from public.bookings where title = 'MPCS 51238'),
                'rejected series inserted nothing');
select tests.ok((select (r ->> 'created')::int >= 2 and jsonb_array_length(r -> 'skipped') = 1
                 from public.create_series(1::smallint, 'class', 'MPCS 51238', tests.day(), tests.day() + 14,
                                           array[extract(isodow from tests.day())::int], '10:00', '11:00', true) r),
                'series with skip_conflicts inserts the free dates and lists the conflict');

select tests.login('t_sb');
select tests.ok((select bool_and(title = 'MPCS 51238') from public.calendar_public where kind = 'class'),
                'students see class names');

select tests.login('t_staff');
select tests.ok(public.cancel_series((select series_id from public.bookings where title = 'MPCS 51238' limit 1),
                                     (select max(starts_at) from public.bookings where title = 'MPCS 51238'),
                                     'Last class moved online') = 1,
                'staff cancel "this and later" (last date only)');
select tests.ok((select count(*) >= 1 from public.bookings where title = 'MPCS 51238' and status = 'active'),
                'earlier dates of the series stay booked');
select tests.ok(public.cancel_series((select series_id from public.bookings where title = 'MPCS 51238' limit 1),
                                     null, 'Course cancelled') >= 1,
                'staff cancel the rest of a series');
select tests.ok((select count(*) = 0 from public.bookings where title = 'MPCS 51238' and status = 'active'),
                'no active dates left in the series');
select public.set_user_role('t_new', 'instructor');
select tests.ok((select role = 'instructor' from public.profiles where id = 't_new'), 'staff promote a user');
select tests.fails($$select public.set_user_role('t_staff', 'student')$$,
                   'own staff role', 'staff cannot demote themselves');

-- Walk-in only testable during open hours.
do $$
begin
  if extract(isodow from now() at time zone 'America/Chicago') between 1 and 5
     and (now() at time zone 'America/Chicago')::time between '08:30' and '16:30' then
    -- t_sb already has an upcoming booking (made for them by staff above), so this breaks their rule.
    perform tests.fails($q$select public.staff_walkin(6::smallint, 't_sb', 60, null)$q$,
                        'booking rules', 'walk-in for a student at their limit needs an override');
    perform tests.ok(public.staff_walkin(6::smallint, 't_sb', 60, null, true, 'Desk exception') is not null,
                     'staff log a walk-in (override confirmed)');
    perform tests.ok((select extract(minute from b.ends_at at time zone 'America/Chicago') in (0, 30)
                             or b.ends_at = (select min(x.starts_at) from public.bookings x
                                             where x.space_id = 6 and x.status = 'active' and x.starts_at > b.starts_at)
                      from public.bookings b where b.kind = 'walkin' and b.booked_for = 't_sb'
                      order by b.created_at desc limit 1),
                     'walk-in ends on the half hour (or at the next booking)');
  else
    raise notice 'skip - walk-in test (outside open hours)';
  end if;
end $$;

-- Instructor limits: 3 h per booking, 3 upcoming (t_inst already has Room 208 on tests.day()).
select tests.login('t_inst');
select tests.fails($$select public.create_booking(4::smallint, tests.at(9, 0, tests.nth_day(2)), tests.at(12, 30, tests.nth_day(2)))$$,
                   'Instructors can book up to 3 hours', 'instructor max 3 h');
select tests.ok(public.create_booking(4::smallint, tests.at(9, 0, tests.nth_day(2)), tests.at(12, 0, tests.nth_day(2))) is not null,
                'instructor books exactly 3 h (2nd upcoming)');
select tests.ok(public.create_booking(4::smallint, tests.at(13, 0, tests.nth_day(2)), tests.at(14, 0, tests.nth_day(2))) is not null,
                'instructor books a 3rd upcoming');
select tests.fails($$select public.create_booking(4::smallint, tests.at(14, 0, tests.nth_day(2)), tests.at(15, 0, tests.nth_day(2)))$$,
                   'already have 3 upcoming', 'instructor limited to 3 upcoming bookings');

------------------------------------------------------------------------------
-- Quarter hours, closed days, staff-only days, imports
------------------------------------------------------------------------------

reset role;
insert into public.calendar_days (day, kind, label) values
  (tests.nth_day(2), 'closed',     'Test holiday'),
  (tests.nth_day(3), 'staff_only', 'Finals week'),
  (tests.nth_day(4), 'note',       'Reading day');
set local role authenticated;

select tests.login('t_staff');
select tests.ok(public.create_booking(5::smallint, tests.at(9, 15), tests.at(9, 45)) is not null,
                'staff can book on the quarter hour');
select tests.fails($$select public.create_booking(5::smallint, tests.at(10, 10), tests.at(10, 40))$$,
                   'quarter hour', 'staff bookings still on a 15-minute grid');
select tests.fails($$select public.create_booking(5::smallint, tests.at(10, 0, tests.nth_day(2)), tests.at(11, 0, tests.nth_day(2)))$$,
                   'Closed: Test holiday', 'nobody books on a closed day, not even staff');
select tests.ok(public.create_booking(5::smallint, tests.at(10, 0, tests.nth_day(3)), tests.at(11, 0, tests.nth_day(3))) is not null,
                'staff can book on a staff-only day');

select tests.login('t_new');  -- promoted to instructor above
select tests.fails($$select public.create_booking(6::smallint, tests.at(10, 0, tests.nth_day(3)), tests.at(11, 0, tests.nth_day(3)))$$,
                   'Finals week: no reservations', 'instructor cannot book on a staff-only day');
select tests.login('t_sb');
select tests.fails($$select public.create_booking(6::smallint, tests.at(15, 15), tests.at(15, 45))$$,
                   'half hour', 'students stay on the half-hour grid');
select tests.fails($$select public.create_booking(6::smallint, tests.at(10, 0, tests.nth_day(2)), tests.at(11, 0, tests.nth_day(2)))$$,
                   'Closed: Test holiday', 'student cannot book on a closed day');
select tests.login('t_new');
select tests.ok(public.create_booking(4::smallint, tests.at(16, 0, tests.nth_day(4)), tests.at(16, 30, tests.nth_day(4))) is not null,
                'a note day (reading day) is open for normal bookings');

-- Import-style series: starts in the past, crosses the closed day.
select tests.login('t_staff');
select tests.ok((select (r ->> 'past')::int >= 1
                        and r -> 'closed' = to_jsonb(array[tests.nth_day(2)])
                        and (r ->> 'created')::int >= 2
                 from public.create_series(6::smallint, 'class', 'IMPORT 101 (Sec. 1, Lecture)',
                                           tests.past_day(), tests.nth_day(4), '{1,2,3,4,5}',
                                           '12:15', '13:15', true, true) r),
                'import skips past meetings and closed days, books the rest (quarter-hour times)');
select tests.ok(not exists (select 1 from public.bookings where title like 'IMPORT 101%'
                            and (starts_at at time zone 'America/Chicago')::date = tests.nth_day(2)),
                'nothing booked on the closed day');
select tests.fails(format($$select public.create_series(5::smallint, 'class', 'Past test', %L, %L, '{1,2,3,4,5}', '15:15', '16:15')$$,
                          tests.past_day(), tests.nth_day(1)),
                   'already passed', 'without skip_past, the manual form still refuses past dates');

select tests.login('t_sb');
select tests.ok((select count(*) = 3 from public.calendar_days), 'profiled users can read calendar days');
select tests.login('t_ghost');
select tests.ok((select count(*) = 0 from public.calendar_days), 'user without profile cannot read calendar days');

------------------------------------------------------------------------------
-- Cancellations record who, when and why; staff overrides are never blind
------------------------------------------------------------------------------

set local role authenticated;
select tests.login('t_staff');
-- t_sa already has an upcoming booking (Pod 206, 10–12 on tests.day()).
select tests.ok((select bool_or(v ~* 'upcoming booking') from unnest(public.booking_policy_check('t_sa', 5::smallint, tests.at(16), tests.at(16, 30))) v),
                'policy check lists the student''s existing booking');
select tests.ok((select bool_or(v ~* 'isn''t open to students') from unnest(public.booking_policy_check('t_sa', 2::smallint, tests.at(16), tests.at(16, 30))) v),
                'policy check flags a room students can''t book');
select tests.ok(cardinality(public.booking_policy_check('t_staff', 2::smallint, tests.at(16), tests.at(16, 30))) = 0,
                'staff have no booking limits');
select tests.fails($$select public.create_booking(5::smallint, tests.at(16), tests.at(16, 30), 'reservation', null, 't_sa')$$,
                   'booking rules', 'staff booking for a student over their limit needs an override');
-- t_sb's only upcoming booking was made *by staff* (Pod 207, 1–2 PM on tests.day()); it must count too.
select tests.ok((select bool_or(v ~* 'upcoming booking') from unnest(public.booking_policy_check('t_sb', 5::smallint, tests.at(16), tests.at(16, 30))) v),
                'a booking staff made for the student counts toward their limit');
select tests.fails($$select public.create_booking(5::smallint, tests.at(16), tests.at(16, 30), 'reservation', null, 't_sb')$$,
                   'booking rules', 'second staff booking for the same student needs an override');
select public.create_booking(5::smallint, tests.at(16), tests.at(16, 30), 'reservation', null, 't_sa', null, true, 'Exam week exception') as override_id \gset
select tests.ok((select action = 'override' and reason = 'Exam week exception' and changed_by = 't_staff' and details::text ~* 'upcoming'
                 from public.booking_changes where booking_id = :'override_id'),
                'override is logged with the broken rules and the note');

select tests.fails(format($$select public.cancel_booking(%L)$$, :'override_id'),
                   'reason', 'staff need a reason to cancel someone else''s booking');
select public.cancel_booking(:'override_id', 'Student asked to move it');
select tests.ok((select status = 'cancelled' and cancelled_by = 't_staff' and cancel_reason = 'Student asked to move it' and cancelled_at is not null
                 from public.bookings where id = :'override_id'),
                'cancel records who, when and why');
select tests.ok((select count(*) = 1 from public.booking_changes where booking_id = :'override_id' and action = 'cancel'),
                'the cancellation is in the change history');
select tests.ok(exists (select 1 from public.bookings where booked_for = 't_sa' and cancelled_by = 't_sa' and cancel_reason is null),
                'a student cancelling their own booking is recorded, no reason needed');
select tests.fails($$select public.cancel_series(gen_random_uuid())$$, 'reason', 'cancelling a series needs a reason');

select tests.login('t_sa');
select tests.ok((select count(*) = 0 from public.booking_changes), 'students cannot read the change history');
select tests.ok((select cancel_reason = 'Student asked to move it' from public.bookings where id = :'override_id'),
                'the student sees why their booking was cancelled');

-- In-app notices: staff cancelled t_sa's booking above (with a reason); t_sa cancelled one of
-- their own earlier, which must not create a notice.
select tests.ok((select count(*) = 1 from public.notifications where kind = 'cancelled'), 'a student gets one notice: the cancellation by staff, not their own');
select tests.ok((select kind = 'cancelled' and space_name = 'Pod 215' and reason = 'Student asked to move it' and read_at is null
                 from public.notifications where kind = 'cancelled'),
                'the notice has the space, the reason, and is unread');
-- Phase C: staff made that booking for t_sa (the override above); t_sa's own bookings send nothing.
select tests.ok((select count(*) = 1 and bool_and(booking_id = :'override_id' and space_name = 'Pod 215' and starts_at = tests.at(16))
                 from public.notifications where kind = 'booked_for_you'),
                'a booking staff make for a student sends one "booked for you" notice; booking for yourself sends none');
select tests.fails($$insert into public.notifications (user_id, kind, space_name, starts_at, ends_at)
                     values ('t_sa', 'cancelled', 'Pod 206', now(), now())$$,
                   'permission denied', 'nobody can write notices directly');
select tests.ok(public.mark_notifications_read() = 2, 'mark own notices read');
select tests.ok((select bool_and(read_at is not null) from public.notifications), 'the notices are now read');
select tests.login('t_sb');
select tests.ok((select count(*) = 0 from public.notifications where user_id = 't_sa'), 'students cannot see other people''s notices');
select tests.ok((select count(*) = 1 from public.notifications where kind = 'booked_for_you' and booking_id = :'onbehalf_id'),
                'the staff booking made for t_sb sent them a "booked for you" notice');
select tests.ok(public.mark_notifications_read() = 1, 'marking read touches only your own notices');

-- Staff move a booking (phase B). t_sb's booking was made by staff: Pod 207, 1–2 PM on tests.day().
-- (Moves below pass the override where an open-hours walk-in for t_sb could also count.)
select tests.fails(format($$select public.staff_move_booking(%L, 4::smallint, tests.at(15), tests.at(16), 'Room needed')$$, :'onbehalf_id'),
                   'Only staff', 'students cannot move bookings');
select tests.login('t_staff');
select tests.fails(format($$select public.staff_move_booking(%L, 4::smallint, tests.at(15), tests.at(16), null)$$, :'onbehalf_id'),
                   'reason', 'moving a booking needs a reason');
select tests.fails(format($$select public.staff_move_booking(%L, 2::smallint, tests.at(16), tests.at(17), 'Try Room 213')$$, :'onbehalf_id'),
                   'booking rules', 'moving a student into a room they can''t book needs an override');
select tests.fails(format($$select public.staff_move_booking(%L, 3::smallint, tests.at(10, 30), tests.at(11, 30), 'Try a taken slot', true)$$, :'onbehalf_id'),
                   'taken', 'a booking can''t be moved onto a booked slot');
select tests.ok(not exists (select 1 from unnest(public.booking_policy_check('t_sa', 3::smallint, tests.at(13), tests.at(14),
                               (select id from public.bookings where booked_for = 't_sa' and status = 'active' and space_id = 3))) v
                            where v ~* 'upcoming'),
                'the booking being moved doesn''t count against the person''s own limit');
select public.staff_move_booking(:'onbehalf_id', 4::smallint, tests.at(15), tests.at(16), 'Room needed for an exam', true);
select tests.ok((select space_id = 4 and starts_at = tests.at(15) and ends_at = tests.at(16) and status = 'active'
                 from public.bookings where id = :'onbehalf_id'),
                'staff move a booking to a new time');
select tests.ok((select details->'from'->>'space' = 'Pod 207' and details->'to'->>'space' = 'Pod 207' and reason = 'Room needed for an exam'
                 from public.booking_changes where booking_id = :'onbehalf_id' and action = 'move'),
                'the move is in History with the old and new time');
select tests.login('t_sb');
select tests.ok((select kind = 'moved' and reason = 'Room needed for an exam' and details->'from'->>'space' = 'Pod 207' and booking_id = :'onbehalf_id'
                 from public.notifications where kind = 'moved'),
                'the student gets a "moved" notice');
select tests.fails($$select public.booking_policy_check('t_sb', 5::smallint, now(), now() + interval '1 hour')$$,
                   'Only staff', 'students cannot check other people''s rules');

-- Walk-ins count toward the limit too, and are only for today.
reset role;
insert into public.profiles (id, email, role) values ('t_sc', 'sc@uchicago.edu', 'student');
insert into public.bookings (space_id, starts_at, ends_at, kind, booked_for, booked_by)
  values (5, tests.at(16), tests.at(16, 30), 'walkin', 't_sc', 't_staff');
select tests.ok(not exists (select 1 from public.notifications where user_id = 't_sc'),
                'walk-ins don''t send a "booked for you" notice');
set local role authenticated;
select tests.login('t_staff');
select tests.ok((select bool_or(v ~* 'upcoming booking')
                 from unnest(public.booking_policy_check('t_sc', 6::smallint, tests.at(9, 0, tests.nth_day(4)), tests.at(9, 30, tests.nth_day(4)))) v),
                'a walk-in counts toward the student''s limit (staff check)');
select tests.fails($$select public.create_booking(4::smallint, tests.at(9, 0, tests.nth_day(1)), tests.at(10, 0, tests.nth_day(1)),
                                                   'walkin', null, 't_sc', null, true)$$,
                   'Walk-ins are for today', 'walk-ins can''t be booked for a later day');
select tests.login('t_sc');
select tests.fails($$select public.create_booking(6::smallint, tests.at(9, 0, tests.nth_day(4)), tests.at(9, 30, tests.nth_day(4)))$$,
                   'already have an upcoming', 'a student with a walk-in can''t book another');

-- Security pass finding 1: a role only while the token's email still matches the profile
-- (someone who left UChicago, or whose Clerk email is no longer @uchicago.edu, gets nothing).
select tests.login('t_sa', 'sa@gmail.com');
select tests.ok((select count(*) = 0 from public.calendar_public), 'a token with a non-uchicago email sees an empty calendar');
select tests.ok((select count(*) = 0 from public.spaces), 'a token with a non-uchicago email reads no spaces');
select tests.fails($$select public.create_booking(6::smallint, tests.at(15, 0, tests.nth_day(4)), tests.at(15, 30, tests.nth_day(4)))$$,
                   'no profile', 'a token with a non-uchicago email cannot book');
select tests.login('t_staff', 'staff@gmail.com');
select tests.fails($$select public.set_user_role('t_sb', 'staff')$$, 'Only staff', 'a staff profile with a non-uchicago token email loses staff powers');
select tests.ok((select count(*) = 0 from public.booking_changes), '... and can''t read the change history');
select tests.login('t_sa', 'other@uchicago.edu');
select tests.ok((select count(*) = 0 from public.calendar_public), 'a token email that doesn''t match the profile gets no role');
select tests.login('t_sa', 'SA@UChicago.edu ');
select tests.ok((select count(*) > 0 from public.calendar_public), 'the email match ignores case and spaces');

-- Security pass finding 4: at most 20 new bookings per person per hour (cancelled ones count).
reset role;
insert into public.profiles (id, email, role) values ('t_rl', 'rl@uchicago.edu', 'student');
set local role authenticated;
select tests.login('t_rl');
do $$
declare v uuid;
begin
  for i in 1..20 loop
    v := public.create_booking(6::smallint, tests.at(15, 0, tests.nth_day(4)), tests.at(15, 30, tests.nth_day(4)));
    perform public.cancel_booking(v);
  end loop;
end $$;
select tests.ok(true, 'a student can book and cancel 20 times in an hour');
select tests.fails($$select public.create_booking(6::smallint, tests.at(15, 0, tests.nth_day(4)), tests.at(15, 30, tests.nth_day(4)))$$,
                   'Too many bookings', 'the 21st booking in an hour is refused');
select tests.login('t_staff');
select tests.ok(public.create_booking(6::smallint, tests.at(15, 0, tests.nth_day(4)), tests.at(15, 30, tests.nth_day(4))) is not null,
                'staff aren''t rate limited (imports and series create many bookings)');

------------------------------------------------------------------------------
-- Realtime payload carries no names; raw constraint holds even for the owner
------------------------------------------------------------------------------

reset role;

select tests.ok(exists (select 1 from pg_trigger where tgname = 'bookings_broadcast'
                        and tgrelid = 'public.bookings'::regclass), 'broadcast trigger installed');
do $$
begin
  if exists (select 1 from pg_inherits where inhparent = 'realtime.messages'::regclass) then
    perform tests.ok(
      not exists (select 1 from realtime.messages
                  where topic = 'calendar'
                    and (select array_agg(k order by k) from jsonb_object_keys(payload) k) <> '{day,id,space_id}'),
      'broadcast payloads contain only space_id, day, id');
  else
    raise notice 'skip - realtime payload check (no messages partition yet; Realtime creates it)';
  end if;
end $$;

select tests.fails($$insert into public.bookings (space_id, starts_at, ends_at, kind, booked_by)
                     values (3, tests.at(10), tests.at(11), 'walkin', 't_staff')$$,
                   'bookings_no_overlap', 'exclusion constraint blocks overlaps even for direct inserts');

\echo 'All tests passed.'
rollback;
