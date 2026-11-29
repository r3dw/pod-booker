-- Walk-ins count toward the upcoming-booking limits; walk-ins are for today only;
-- "Walk-in now" ends on a half hour (Nov 29, after staff testing).
--
-- Before: only reservations counted toward a student's "1 upcoming" (instructors: 3) limit, so
-- walk-ins never triggered the limit or the staff warning, and staff could create walk-ins for
-- future days. A walk-in at 9:55 for an hour ended at 10:55, off the half-hour grid.
-- Now:
--  - reservations AND walk-ins count, for self-booking and for the staff override check
--  - create_booking refuses walk-ins that don't start today
--  - staff_walkin starts now and ends on a half hour (p_until, or the length rounded up),
--    still cut short at the next booking or closing time

------------------------------------------------------------------------------
-- The person's rules: walk-ins count toward the upcoming limit
------------------------------------------------------------------------------

create or replace function app.policy_violations(
  p_for       text,
  p_space_id  smallint,
  p_starts_at timestamptz,
  p_ends_at   timestamptz
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_tz      constant text := 'America/Chicago';
  v_role    public.user_role;
  v_space   public.spaces;
  v_day     public.calendar_days;
  v_max_len interval;
  v_limit   int;
  v_count   int;
  v_next    record;
  v_out     text[] := '{}';
begin
  select p.role into v_role from public.profiles p where p.id = p_for;
  if not found or v_role = 'staff' then
    return v_out;                                    -- staff have no limits
  end if;
  v_max_len := case when v_role = 'student' then interval '2 hours' else interval '3 hours' end;
  v_limit   := case when v_role = 'student' then 1 else 3 end;

  select * into v_space from public.spaces s where s.id = p_space_id;
  if found and not (v_role = any (v_space.bookable_by)) then
    v_out := v_out || format('%s isn''t open to %ss', v_space.name, v_role);
  end if;

  if p_ends_at - p_starts_at > v_max_len then
    v_out := v_out || format('Longer than the %s maximum (%s hours)', v_role, extract(epoch from v_max_len)::int / 3600);
  end if;

  select count(*) into v_count
  from public.bookings b
  where b.booked_for = p_for and b.status = 'active' and b.kind in ('reservation', 'walkin') and b.ends_at > now();
  if v_count >= v_limit then
    select s.name, b.starts_at, b.ends_at into v_next
    from public.bookings b join public.spaces s on s.id = b.space_id
    where b.booked_for = p_for and b.status = 'active' and b.kind in ('reservation', 'walkin') and b.ends_at > now()
    order by b.starts_at limit 1;
    v_out := v_out || format('Already has %s upcoming booking%s (limit %s): %s, %s–%s',
      v_count, case when v_count = 1 then '' else 's' end, v_limit, v_next.name,
      to_char(v_next.starts_at at time zone c_tz, 'Dy Mon FMDD, FMHH12:MI'),
      to_char(v_next.ends_at at time zone c_tz, 'FMHH12:MI AM'));
  end if;

  if p_starts_at > now() + interval '7 days' then
    v_out := v_out || 'More than 7 days ahead'::text;
  end if;

  select * into v_day from public.calendar_days c where c.day = (p_starts_at at time zone c_tz)::date;
  if found and v_day.kind = 'staff_only' then
    v_out := v_out || format('%s: no %s reservations', v_day.label, v_role);
  end if;

  return v_out;
end
$$;

------------------------------------------------------------------------------
-- create_booking: walk-ins count; walk-ins only today
------------------------------------------------------------------------------

create or replace function public.create_booking(
  p_space_id   smallint,
  p_starts_at  timestamptz,
  p_ends_at    timestamptz,
  p_kind       public.booking_kind default 'reservation',
  p_title      text default null,
  p_booked_for text default null,
  p_series_id  uuid default null,
  p_override   boolean default false,   -- staff: book even if it breaks the person's rules
  p_override_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Booking rules. Change them here.
  c_tz                 constant text     := 'America/Chicago';
  c_open               constant time     := '08:30';
  c_close              constant time     := '17:00';
  c_student_max_length constant interval := '2 hours';
  c_student_max_future constant int      := 1;          -- upcoming reservations at once
  c_instr_max_length   constant interval := '3 hours';
  c_instr_max_future   constant int      := 3;
  c_max_advance        constant interval := '7 days';   -- students + instructors
  c_origin             constant timestamptz := '2000-01-01 00:00:00+00';

  v_uid      text := app.uid();
  v_role     public.user_role := app.my_role();
  v_step     interval;                                  -- staff 15 min, others 30 min
  v_space    public.spaces;
  v_day      public.calendar_days;
  v_for      text;
  v_title    text := nullif(btrim(p_title), '');
  v_lstart   timestamp := p_starts_at at time zone c_tz;
  v_lend     timestamp := p_ends_at at time zone c_tz;
  v_upcoming int;
  v_max_len  interval;
  v_max_fut  int;
  v_id       uuid;
  v_broken   text[] := '{}';
begin
  if v_role is null then
    raise exception 'Your account has no profile yet. Reload the page.' using errcode = '42501';
  end if;
  v_step := case when v_role = 'staff' then interval '15 minutes' else interval '30 minutes' end;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'End time must be after start time.' using errcode = '22023';
  end if;

  select * into v_space from public.spaces s where s.id = p_space_id and s.active;
  if not found then
    raise exception 'No such space.' using errcode = 'P0002';
  end if;
  if not (v_role = any (v_space.bookable_by)) then
    raise exception '% can''t be booked with your account.', v_space.name using errcode = '42501';
  end if;

  -- Who it's for, and which kinds each role may create.
  if v_role = 'staff' then
    if p_kind in ('class', 'recurring') then
      if v_title is null then
        raise exception 'Classes and sessions need a name.' using errcode = '22023';
      end if;
      v_for := null;
    elsif p_kind = 'walkin' then
      v_for := p_booked_for;               -- may be null: walk-up without an account
    else
      v_for := coalesce(p_booked_for, v_uid);
    end if;
    if v_for is not null and not exists (select 1 from public.profiles where id = v_for) then
      raise exception 'No such user.' using errcode = 'P0002';
    end if;
  else
    if p_kind <> 'reservation'
       or coalesce(p_booked_for, v_uid) <> v_uid
       or v_title is not null
       or p_series_id is not null then
      raise exception 'Only staff can book classes, walk-ins, or for someone else.'
        using errcode = '42501';
    end if;
    v_for := v_uid;
  end if;

  -- Open hours: Mon–Fri, 8:30–17:00 Chicago, within one day.
  if extract(isodow from v_lstart) not between 1 and 5
     or v_lend::date <> v_lstart::date
     or v_lstart::time < c_open
     or v_lend::time > c_close then
    raise exception 'Bookings must be Monday–Friday, 8:30 AM–5:00 PM.' using errcode = '22023';
  end if;

  -- Closed and staff-only days.
  select * into v_day from public.calendar_days where day = v_lstart::date;
  if found then
    if v_day.kind = 'closed' then
      raise exception 'Closed: %.', v_day.label using errcode = '22023';
    elsif v_day.kind = 'staff_only' and v_role <> 'staff' then
      raise exception '%: no reservations this day.', v_day.label using errcode = '22023';
    end if;
  end if;

  -- Walk-ins are for someone at the desk today; future bookings are reservations.
  if p_kind = 'walkin' and v_lstart::date <> (now() at time zone c_tz)::date then
    raise exception 'Walk-ins are for today. Book a reservation for a later day.' using errcode = '22023';
  end if;

  -- Time grid and past. Walk-ins start "now", so they skip the grid.
  if p_ends_at <= now() then
    raise exception 'That time has already passed.' using errcode = '22023';
  end if;
  if p_kind <> 'walkin' then
    if date_bin(v_step, p_starts_at, c_origin) <> p_starts_at
       or date_bin(v_step, p_ends_at, c_origin) <> p_ends_at then
      raise exception 'Bookings start and end on the %.',
        case when v_role = 'staff' then 'quarter hour' else 'half hour' end
        using errcode = '22023';
    end if;
    if p_starts_at < date_bin(v_step, now(), c_origin) then
      raise exception 'That time has already passed.' using errcode = '22023';
    end if;
  end if;

  -- Limits for non-staff.
  if v_role <> 'staff' and p_starts_at > now() + c_max_advance then
    raise exception 'You can book up to % ahead.', c_max_advance using errcode = '22023';
  end if;
  -- Staff booking for someone else: check that person's rules. Breaking them needs an
  -- explicit override, which is logged (never blind).
  if v_role = 'staff' and v_for is not null and v_for <> v_uid then
    perform pg_advisory_xact_lock(hashtext('booking:' || v_for));
    v_broken := app.policy_violations(v_for, p_space_id, p_starts_at, p_ends_at);
    if cardinality(v_broken) > 0 and not coalesce(p_override, false) then
      raise exception 'Breaks this person''s booking rules: %', array_to_string(v_broken, '; ')
        using errcode = '22023', hint = 'Confirm the override to book anyway.';
    end if;
  end if;

  -- Length and "upcoming at once" limits for students and instructors booking for themselves.
  if v_role in ('student', 'instructor') then
    if v_role = 'student' then
      v_max_len := c_student_max_length;
      v_max_fut := c_student_max_future;
    else
      v_max_len := c_instr_max_length;
      v_max_fut := c_instr_max_future;
    end if;
    if p_ends_at - p_starts_at > v_max_len then
      raise exception '%s can book up to % hours at a time.',
        initcap(v_role::text), extract(epoch from v_max_len)::int / 3600
        using errcode = '22023';
    end if;
    -- Serialize this user's bookings so two quick clicks can't both pass.
    perform pg_advisory_xact_lock(hashtext('booking:' || v_uid));
    select count(*) into v_upcoming
    from public.bookings b
    where b.booked_for = v_uid and b.status = 'active'
      and b.kind in ('reservation', 'walkin') and b.ends_at > now();
    if v_upcoming >= v_max_fut then
      raise exception '%', case when v_max_fut = 1
        then 'You already have an upcoming booking. Cancel it to book another.'
        else format('You already have %s upcoming bookings. Cancel one to book another.', v_max_fut) end
        using errcode = '22023';
    end if;
  end if;

  begin
    insert into public.bookings
      (space_id, starts_at, ends_at, kind, title, booked_for, booked_by, series_id)
    values
      (p_space_id, p_starts_at, p_ends_at, p_kind, v_title, v_for, v_uid, p_series_id)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'That slot was just taken. Pick another time.' using errcode = '23P01';
  end;

  if cardinality(v_broken) > 0 then
    insert into public.booking_changes (booking_id, action, reason, details, changed_by)
    values (v_id, 'override', nullif(btrim(p_override_note), ''), to_jsonb(v_broken), v_uid);
  end if;

  return v_id;
end
$$;

------------------------------------------------------------------------------
-- staff_walkin: starts now, ends on a half hour
------------------------------------------------------------------------------

drop function public.staff_walkin(smallint, text, int, text, boolean, text);

create function public.staff_walkin(
  p_space_id   smallint,
  p_booked_for text default null,
  p_minutes    int default 60,              -- used when p_until is null; the end rounds up to :00/:30
  p_note       text default null,
  p_override   boolean default false,
  p_override_note text default null,
  p_until      timestamptz default null     -- chosen end time (on the half hour)
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tz    constant text := 'America/Chicago';
  c_half  constant interval := '30 minutes';
  c_origin constant timestamptz := '2000-01-01 00:00:00+00';
  v_start timestamptz := date_trunc('minute', now());
  v_end   timestamptz;
  v_next  timestamptz;
begin
  if not app.is_staff() then
    raise exception 'Only staff can log walk-ins.' using errcode = '42501';
  end if;
  if p_until is null and (p_minutes is null or p_minutes not between 5 and 480) then
    raise exception 'Walk-in length must be 5–480 minutes.' using errcode = '22023';
  end if;

  if exists (select 1 from public.bookings b
             where b.space_id = p_space_id and b.status = 'active'
               and b.during @> v_start) then
    raise exception 'That space is in use right now.' using errcode = '23P01';
  end if;

  -- End on the half hour: the chosen time, or now + length rounded up to :00/:30.
  v_end := coalesce(p_until, v_start + make_interval(mins => p_minutes));
  if date_bin(c_half, v_end, c_origin) <> v_end then
    v_end := date_bin(c_half, v_end, c_origin) + c_half;
  end if;
  if v_end - v_start < interval '5 minutes' or v_end - v_start > interval '8 hours' then
    raise exception 'Pick an end time later today.' using errcode = '22023';
  end if;

  select min(b.starts_at) into v_next
  from public.bookings b
  where b.space_id = p_space_id and b.status = 'active' and b.starts_at > v_start;

  v_end := least(
    v_end,
    coalesce(v_next, 'infinity'),
    ((v_start at time zone c_tz)::date + time '17:00') at time zone c_tz);

  return public.create_booking(p_space_id, v_start, v_end, 'walkin', p_note, p_booked_for, null,
                               p_override, p_override_note);
end
$$;

revoke all on function public.staff_walkin(smallint, text, int, text, boolean, text, timestamptz) from public, anon;
grant execute on function public.staff_walkin(smallint, text, int, text, boolean, text, timestamptz) to authenticated;
