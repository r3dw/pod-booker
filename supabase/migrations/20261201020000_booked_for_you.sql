-- In-app notices, phase C of PLAN.md item 2: "A booking was made for you" when staff reserve a
-- space on someone's behalf (the person picker), so the booking isn't a surprise.
--
-- - A trigger on bookings (like the cancellation notice), so every path that creates a
--   reservation for someone else sends one.
-- - Reservations only: walk-ins are logged with the person at the desk, and classes/sessions
--   aren't booked for a person.
-- - Not when people book for themselves (booked_for = booked_by).
-- - The person can cancel it from the notice (cancel_booking, their own booking).

create function app.notify_booking_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'reservation' and new.status = 'active'
     and new.booked_for is not null
     and new.booked_for <> new.booked_by then
    insert into public.notifications (user_id, kind, booking_id, space_name, starts_at, ends_at)
    select new.booked_for, 'booked_for_you', new.id, s.name, new.starts_at, new.ends_at
    from public.spaces s where s.id = new.space_id;

    -- Keep each person's list short: notices older than 90 days go.
    delete from public.notifications n
    where n.user_id = new.booked_for and n.created_at < now() - interval '90 days';
  end if;
  return null;
end
$$;
revoke all on function app.notify_booking_created() from public;

create trigger bookings_notify_created
  after insert on public.bookings
  for each row execute function app.notify_booking_created();
