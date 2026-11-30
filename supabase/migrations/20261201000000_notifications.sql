-- In-app notices, phase A of PLAN.md item 2: tell people when someone else cancels their booking.
--
-- - notifications: one row per notice, readable only by the person it's for. Nobody writes it
--   directly; a trigger on bookings does, so every cancellation path (cancel_booking,
--   cancel_series, anything added later) sends one and the app can't forget.
-- - The notice keeps a snapshot (space, times, reason) so it still reads right later.
-- - "by staff": the notice never names who cancelled (staff see that in History).
-- - Kinds 'moved' and 'booked_for_you' are reserved for phases B and C.

create table public.notifications (
  id          bigint generated always as identity primary key,
  user_id     text not null references public.profiles on delete cascade,
  kind        text not null check (kind in ('cancelled', 'moved', 'booked_for_you')),
  booking_id  uuid references public.bookings on delete set null,
  space_name  text not null,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  reason      text,
  details     jsonb,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
create policy "read own notifications"
  on public.notifications for select to authenticated
  using (user_id = (select app.uid()));

------------------------------------------------------------------------------
-- Trigger: a booking for a person was cancelled by someone else → notice
------------------------------------------------------------------------------

create function app.notify_booking_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status = 'cancelled'
     and new.booked_for is not null
     and new.cancelled_by is distinct from new.booked_for then
    insert into public.notifications (user_id, kind, booking_id, space_name, starts_at, ends_at, reason)
    select new.booked_for, 'cancelled', new.id, s.name, new.starts_at, new.ends_at, new.cancel_reason
    from public.spaces s where s.id = new.space_id;

    -- Keep each person's list short: notices older than 90 days go.
    delete from public.notifications n
    where n.user_id = new.booked_for and n.created_at < now() - interval '90 days';
  end if;
  return null;
end
$$;
revoke all on function app.notify_booking_change() from public;

create trigger bookings_notify
  after update of status on public.bookings
  for each row execute function app.notify_booking_change();

------------------------------------------------------------------------------
-- Mark your own notices read (all, or the given ids)
------------------------------------------------------------------------------

create function public.mark_notifications_read(p_ids bigint[] default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  update public.notifications
     set read_at = now()
   where user_id = app.uid()
     and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;
