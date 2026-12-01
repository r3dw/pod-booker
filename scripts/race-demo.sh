#!/usr/bin/env bash
# Two students book the same pod at the same instant, through the real create_booking function.
# Shows the exclusion constraint deciding the race: one booking is saved, the other request waits
# for it and is refused with "That slot was just taken."
#
#   scripts/race-demo.sh          # the booking stays on the calendar 10 s, then is deleted
#   scripts/race-demo.sh 30       # ... 30 s (0 = delete right away)
#
# Uses SUPABASE_DB_URL from .env.local (like scripts/db.sh). It creates two throwaway student
# profiles (race-a / race-b @uchicago.edu), picks the next free half hour in Pod 206 on the next
# open weekday, races them, prints a timeline, and deletes everything it created (even on error).
set -euo pipefail
cd "$(dirname "$0")/.."

# How long the winning booking stays on the live calendar so people can see it.
HOLD="${1:-10}"
[[ "$HOLD" =~ ^[0-9]+$ ]] || { echo "Usage: scripts/race-demo.sh [seconds to show the booking, default 10]" >&2; exit 1; }

PSQL="${PSQL:-/opt/homebrew/opt/libpq/bin/psql}"
DBURL="$(grep '^SUPABASE_DB_URL=' .env.local | cut -d= -f2-)"
[ -n "$DBURL" ] || { echo "SUPABASE_DB_URL is not set in .env.local" >&2; exit 1; }
redact() { sed -E 's#postgres(ql)?://[^ ]+#<redacted>#g'; }
q() { "$PSQL" "$DBURL" -X -q -At -v ON_ERROR_STOP=1 "$@" 2>&1 | redact; return "${PIPESTATUS[0]}"; }

tmp="$(mktemp -d)"
cleanup() {
  q -c "delete from public.bookings where booked_by in ('race_a', 'race_b');
        delete from public.profiles where id in ('race_a', 'race_b');" >/dev/null || true
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT TERM   # Ctrl-C exits normally, so the cleanup above still runs

# Pod 206, looked up by name (space ids don't follow room numbers).
sid="$(q -c "select id from public.spaces where name = 'Pod 206' and active")"
[ -n "$sid" ] || { echo "Pod 206 not found." >&2; exit 1; }

# Two students, and a free half hour in Pod 206 on the next weekday that isn't closed or staff-only.
slot="$(q -v sid="$sid" <<'SQL'
insert into public.profiles (id, email, role) values
  ('race_a', 'race-a@uchicago.edu', 'student'),
  ('race_b', 'race-b@uchicago.edu', 'student')
on conflict (id) do nothing;
with days as (
  select d::date as day
  from generate_series((now() at time zone 'America/Chicago')::date + 1,
                       (now() at time zone 'America/Chicago')::date + 6, interval '1 day') d
  where extract(isodow from d) between 1 and 5
    and not exists (select 1 from public.calendar_days c where c.day = d::date and c.kind in ('closed', 'staff_only'))
), starts as (
  select (day + time '08:30' + n * interval '30 minutes') at time zone 'America/Chicago' as t
  from days, generate_series(0, 16) n
)
select t from starts
where not exists (select 1 from public.bookings b
                  where b.space_id = :sid and b.status = 'active'
                    and tstzrange(b.starts_at, b.ends_at) && tstzrange(starts.t, starts.t + interval '30 minutes'))
order by t limit 1;
SQL
)"
slot="$(printf '%s\n' "$slot" | tail -1)"
[ -n "$slot" ] || { echo "No free half hour found in Pod 206 this week." >&2; exit 1; }
space="Pod 206"
when="$(q -c "select to_char('$slot'::timestamptz at time zone 'America/Chicago', 'Dy Mon FMDD, FMHH12:MI AM')")"
go="$(q -c "select (now() + interval '3 seconds')::text")"
echo "Two students book $space, $when, at the same instant..."
echo

# One student's request: wait for the shared start time, call create_booking, and if it succeeds
# hold the transaction open 2 s before saving, so the other request visibly has to wait.
race() {
  local who="$1" name="$2"
  q > "$tmp/$who" <<SQL || true
begin;
-- Transaction-local settings (works through Supabase's connection pooler).
select set_config('race.go', '$go', true), set_config('race.slot', '$slot', true), set_config('race.name', '$name', true) \\g /dev/null
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '$who', 'role', 'authenticated', 'email', '${who/_/-}@uchicago.edu')::text, true) \\g /dev/null
do \$\$
declare
  ts text;
  v_slot timestamptz := current_setting('race.slot')::timestamptz;
  v_name text := current_setting('race.name');
begin
  perform pg_sleep_until(current_setting('race.go')::timestamptz);
  raise notice '% | % presses Book', to_char(clock_timestamp() at time zone 'America/Chicago', 'HH24:MI:SS.MS'), v_name;
  begin
    perform public.create_booking(${sid}::smallint, v_slot, v_slot + interval '30 minutes');
    raise notice '% | % got it (saving in 2 s)', to_char(clock_timestamp() at time zone 'America/Chicago', 'HH24:MI:SS.MS'), v_name;
    perform pg_sleep(2);
  exception when others then
    raise notice '% | % refused: %', to_char(clock_timestamp() at time zone 'America/Chicago', 'HH24:MI:SS.MS'), v_name, sqlerrm;
  end;
end
\$\$;
commit;
select to_char(clock_timestamp() at time zone 'America/Chicago', 'HH24:MI:SS.MS') || ' | ' || '$name' || ' done';
SQL
}
race race_a "Student A" &
race race_b "Student B" &
wait

# Merge both timelines in time order.
cat "$tmp/race_a" "$tmp/race_b" | sed -E 's/^(psql:[^ ]+ )?NOTICE: +//' | grep ' | ' | grep -v ' done$' | sort
echo
q <<'SQL'
select format('Result: %s active booking(s) in that slot, held by %s.',
              count(*), coalesce(string_agg(case b.booked_for when 'race_a' then 'Student A' else 'Student B' end, ', '), 'nobody'))
from public.bookings b
where b.booked_by in ('race_a', 'race_b') and b.status = 'active';
SQL
# Leave the booking on the calendar for a moment (Ctrl-C ends early; cleanup still runs).
if [ "$HOLD" -gt 0 ]; then
  echo
  for ((i = HOLD; i > 0; i--)); do
    printf '\r%s Removing it in %2ds... ' "The booking is on the calendar ($space, $when)." "$i"
    sleep 1
  done
  printf '\n'
fi
echo "(Cleaning up: the test students and their booking are deleted.)"
