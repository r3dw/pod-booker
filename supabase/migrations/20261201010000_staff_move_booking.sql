-- Staff move a booking (PLAN.md item 2, phase B): new space and/or time, with a reason.
--
-- - staff_move_booking updates the booking in place (same id), so the no-overlap constraint checks
--   the new slot, and History/notices can refer to one booking.
-- - The same rules as booking: open hours, closed days, quarter-hour grid, not in the past.
-- - The person's rules are checked for the new slot, not counting the booking being moved
--   (policy_violations gains p_exclude); breaking them needs p_override, as for new bookings.
-- - Logged in booking_changes ('move', with old/new and any broken rules); the person gets a
--   "Your booking was moved" notice (they can cancel it from the notice).

------------------------------------------------------------------------------
-- policy_violations / booking_policy_check: optionally ignore one booking (the one being moved)
------------------------------------------------------------------------------

drop function public.booking_policy_check(text, smallint, timestamptz, timestamptz);
drop function app.policy_violations(text, smallint, timestamptz, timestamptz);

create function app.policy_violations(
  p_for       text,
  p_space_id  smallint,
  p_starts_at timestamptz,
  p_ends_at   timestamptz,
  p_exclude   uuid default null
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
  where b.booked_for = p_for and b.status = 'active' and b.kind in ('reservation', 'walkin')
    and b.ends_at > now() and b.id is distinct from p_exclude;
  if v_count >= v_limit then
    select s.name, b.starts_at, b.ends_at into v_next
    from public.bookings b join public.spaces s on s.id = b.space_id
    where b.booked_for = p_for and b.status = 'active' and b.kind in ('reservation', 'walkin')
      and b.ends_at > now() and b.id is distinct from p_exclude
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
revoke all on function app.policy_violations(text, smallint, timestamptz, timestamptz, uuid) from public;

create function public.booking_policy_check(
  p_for       text,
  p_space_id  smallint,
  p_starts_at timestamptz,
  p_ends_at   timestamptz,
  p_exclude   uuid default null
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'Only staff can check another person''s booking rules.' using errcode = '42501';
  end if;
  return app.policy_violations(p_for, p_space_id, p_starts_at, p_ends_at, p_exclude);
end
$$;
revoke all on function public.booking_policy_check(text, smallint, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.booking_policy_check(text, smallint, timestamptz, timestamptz, uuid) to authenticated;

------------------------------------------------------------------------------
-- staff_move_booking
------------------------------------------------------------------------------

create function public.staff_move_booking(
  p_id            uuid,
  p_space_id      smallint,
  p_starts_at     timestamptz,
  p_ends_at       timestamptz,
  p_reason        text,
  p_override      boolean default false,
  p_override_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tz      constant text := 'America/Chicago';
  c_step    constant interval := '15 minutes';
  c_origin  constant timestamptz := '2000-01-01 00:00:00+00';
  v_uid     text := app.uid();
  v_reason  text := nullif(btrim(p_reason), '');
  v_b       public.bookings;
  v_old     public.spaces;
  v_new     public.spaces;
  v_day     public.calendar_days;
  v_lstart  timestamp := p_starts_at at time zone c_tz;
  v_lend    timestamp := p_ends_at at time zone c_tz;
  v_broken  text[] := '{}';
begin
  if not app.is_staff() then
    raise exception 'Only staff can move bookings.' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'Give a reason for moving this booking.' using errcode = '22023';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'Keep the reason under 500 characters.' using errcode = '22023';
  end if;

  select * into v_b from public.bookings where id = p_id for update;
  if not found or v_b.status <> 'active' then
    raise exception 'Booking not found.' using errcode = 'P0002';
  end if;
  if v_b.ends_at <= now() then
    raise exception 'Past bookings can''t be moved.' using errcode = '22023';
  end if;
  if v_b.space_id = p_space_id and v_b.starts_at = p_starts_at and v_b.ends_at = p_ends_at then
    raise exception 'That''s the same space and time.' using errcode = '22023';
  end if;

  select * into v_new from public.spaces s where s.id = p_space_id and s.active;
  if not found then
    raise exception 'No such space.' using errcode = 'P0002';
  end if;
  select * into v_old from public.spaces s where s.id = v_b.space_id;

  -- Same time rules as booking (staff: quarter hours).
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'End time must be after start time.' using errcode = '22023';
  end if;
  if extract(isodow from v_lstart) not between 1 and 5
     or v_lend::date <> v_lstart::date
     or v_lstart::time < time '08:30'
     or v_lend::time > time '17:00' then
    raise exception 'Bookings must be Monday–Friday, 8:30 AM–5:00 PM.' using errcode = '22023';
  end if;
  select * into v_day from public.calendar_days where day = v_lstart::date;
  if found and v_day.kind = 'closed' then
    raise exception 'Closed: %.', v_day.label using errcode = '22023';
  end if;
  if date_bin(c_step, p_starts_at, c_origin) <> p_starts_at
     or date_bin(c_step, p_ends_at, c_origin) <> p_ends_at then
    raise exception 'Bookings start and end on the quarter hour.' using errcode = '22023';
  end if;
  if p_starts_at < date_bin(c_step, now(), c_origin) then
    raise exception 'That time has already passed.' using errcode = '22023';
  end if;

  -- The person's rules for the new slot, not counting this booking. Never blind.
  if v_b.booked_for is not null and v_b.booked_for <> v_uid then
    perform pg_advisory_xact_lock(hashtext('booking:' || v_b.booked_for));
    v_broken := app.policy_violations(v_b.booked_for, p_space_id, p_starts_at, p_ends_at, p_id);
    if cardinality(v_broken) > 0 and not coalesce(p_override, false) then
      raise exception 'Breaks this person''s booking rules: %', array_to_string(v_broken, '; ')
        using errcode = '22023', hint = 'Confirm the override to move it anyway.';
    end if;
  end if;

  begin
    update public.bookings
       set space_id = p_space_id, starts_at = p_starts_at, ends_at = p_ends_at
     where id = p_id;
  exception when exclusion_violation then
    raise exception 'That slot is taken. Pick another time or space.' using errcode = '23P01';
  end;

  insert into public.booking_changes (booking_id, action, reason, details, changed_by)
  values (p_id, 'move', v_reason,
          jsonb_build_object(
            'from', jsonb_build_object('space', v_old.name, 'starts_at', v_b.starts_at, 'ends_at', v_b.ends_at),
            'to',   jsonb_build_object('space', v_new.name, 'starts_at', p_starts_at, 'ends_at', p_ends_at),
            'broken', to_jsonb(v_broken),
            'override_note', nullif(btrim(p_override_note), '')),
          v_uid);

  -- Tell the person (not for classes/sessions, or when staff move their own booking).
  if v_b.booked_for is not null and v_b.booked_for <> v_uid then
    insert into public.notifications (user_id, kind, booking_id, space_name, starts_at, ends_at, reason, details)
    values (v_b.booked_for, 'moved', p_id, v_new.name, p_starts_at, p_ends_at, v_reason,
            jsonb_build_object('from', jsonb_build_object('space', v_old.name, 'starts_at', v_b.starts_at, 'ends_at', v_b.ends_at)));
  end if;
end
$$;
revoke all on function public.staff_move_booking(uuid, smallint, timestamptz, timestamptz, text, boolean, text) from public, anon;
grant execute on function public.staff_move_booking(uuid, smallint, timestamptz, timestamptz, text, boolean, text) to authenticated;
