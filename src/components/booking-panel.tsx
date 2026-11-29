"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import {
  chicagoTime,
  dayOf,
  formatClock,
  formatDay,
  formatDuration,
  formatRange,
  minutesOf,
  todayChicago,
} from "@/lib/time";
import type { Kind, Person, Profile, Slot, Space } from "@/lib/types";
import { btn, btnDanger, btnPrimary, field, label } from "@/components/ui";

const KIND_LABEL: Record<Kind, string> = {
  class: "Class",
  recurring: "Recurring session",
  reservation: "Reservation",
  walkin: "Walk-in",
};

export type Selection =
  /** A free stretch [a, b) on `day`; startMin preselects a start (desktop half-hour cells). */
  | { type: "new"; space: Space; day: string; a: number; b: number; startMin?: number }
  | { type: "existing"; slot: Slot; space: Space }
  | { type: "walkin"; space: Space };

type Props = {
  selection: Selection;
  profile: Profile;
  slots: Slot[];
  nowMs: number;
  spaces: Space[];
  supabase: SupabaseClient;
  onClose: () => void;
  onChanged: () => void;
  /** Open the My bookings sheet (from the "you already have a booking" notice). */
  onOpenMine?: () => void;
  /** Dev preview: no database; the upcoming-booking check uses these instead. */
  demoUpcoming?: Upcoming[];
};

type Upcoming = { id: string; space_id: number; starts_at: string; ends_at: string };

/** Upcoming personal reservations allowed at once (same numbers as create_booking). */
const UPCOMING_LIMIT: Partial<Record<Profile["role"], number>> = { student: 1, instructor: 3 };

/**
 * The person's upcoming reservations, if they're at their limit (null while checking or
 * when not limited). Lets the sheet say so before they try; the database still enforces it.
 */
function useAtLimit(profile: Profile, supabase: SupabaseClient, nowMs: number, demo?: Upcoming[]) {
  const limit = UPCOMING_LIMIT[profile.role];
  const [rows, setRows] = useState<Upcoming[] | null>(demo ?? null);
  useEffect(() => {
    if (!limit || demo) return;
    let stale = false;
    supabase
      .from("bookings")
      .select("id, space_id, starts_at, ends_at")
      .eq("booked_for", profile.id)
      .eq("status", "active")
      .eq("kind", "reservation")
      .gt("ends_at", new Date(nowMs).toISOString())
      .order("starts_at")
      .then(({ data }) => {
        if (!stale && data) setRows(data as Upcoming[]);
      });
    return () => {
      stale = true;
    };
  }, [limit, demo, supabase, profile.id, nowMs]);
  if (!limit || !rows) return null;
  return rows.length >= limit ? rows : null;
}

export function BookingPanel(props: Props) {
  const { selection, onClose } = props;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(42,37,32,.32)] sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="pb-sheet m-3 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[28px] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {selection.type === "new" && <NewBooking {...props} selection={selection} />}
        {selection.type === "existing" && <Details {...props} selection={selection} />}
        {selection.type === "walkin" && <Walkin {...props} selection={selection} />}
      </div>
    </div>
  );
}

function PanelHeader({ title, subtitle, onClose }: { title: string; subtitle: string; onClose: () => void }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h3 className="pb-title">{title}</h3>
        <p className="text-sm text-zinc-500">{subtitle}</p>
      </div>
      <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200" aria-label="Close">
        ✕
      </button>
    </div>
  );
}

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-3 rounded-md bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
      {error}
    </p>
  );
}

// ---------------------------------------------------------------------------

function NewBooking({ selection, profile, supabase, nowMs, spaces, onClose, onChanged, onOpenMine, demoUpcoming }: Props & { selection: Extract<Selection, { type: "new" }> }) {
  const { space, day, a, b } = selection;
  const isStaff = profile.role === "staff";
  const atLimit = useAtLimit(profile, supabase, nowMs, demoUpcoming);
  // Staff book in quarter hours; students and instructors in half hours.
  const step = isStaff ? 15 : 30;
  // The current slot can still be booked (the database allows a start in the current step).
  const nowMin = day === todayChicago() ? minutesOf(new Date(nowMs)) : 0;
  const first = Math.max(Math.ceil(a / step) * step, Math.floor(nowMin / step) * step);
  const advanceLimit = nowMs + 7 * 24 * 60 * 60 * 1000;
  const starts: number[] = [];
  for (let m = first; m + step <= b; m += step) {
    if (!isStaff && chicagoTime(day, m).getTime() > advanceLimit) break;
    starts.push(m);
  }
  const [chosenStart, setStartMin] = useState(
    selection.startMin !== undefined && starts.includes(selection.startMin) ? selection.startMin : starts[0],
  );
  const startMin = starts.includes(chosenStart) ? chosenStart : starts[0];

  // Longest possible: to the end of the free stretch, or the role's limit
  // (students 2 h, instructors 3 h; the database enforces the same).
  const roleMax = profile.role === "student" ? 120 : profile.role === "instructor" ? 180 : Infinity;
  const maxLen = startMin === undefined ? 0 : Math.min(b - startMin, roleMax);
  const durations: number[] = [];
  for (let m = step; m <= maxLen; m += step) durations.push(m);

  const [wanted, setDuration] = useState(60);
  const duration = durations.includes(wanted) ? wanted : (durations.filter((m) => m <= wanted).at(-1) ?? durations[0] ?? step);
  const [kind, setKind] = useState<Kind>("reservation");
  const [title, setTitle] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (startMin === undefined) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("create_booking", {
      p_space_id: space.id,
      p_starts_at: chicagoTime(day, startMin).toISOString(),
      p_ends_at: chicagoTime(day, startMin + duration).toISOString(),
      p_kind: kind,
      p_title: kind === "class" || kind === "recurring" || kind === "walkin" ? title || null : null,
      p_booked_for: kind === "class" || kind === "recurring" ? null : (person?.id ?? null),
    });
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  }

  const short = (m: number) => formatClock(m).replace(/ (AM|PM)$/, "");
  const lengthLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

  return (
    <>
      <PanelHeader title={space.name} subtitle={`Free ${short(Math.max(a, first))}–${formatClock(b)} · ${formatDay(day)}`} onClose={onClose} />
      {atLimit ? (
        <div className="rounded-2xl bg-[#fdf3dc] p-4 text-sm text-[#5c4300]" role="status">
          <p className="font-semibold">
            {atLimit.length === 1 ? "You already have a booking:" : `You already have ${atLimit.length} upcoming bookings:`}
          </p>
          <ul className="mt-1 space-y-0.5">
            {atLimit.map((r) => (
              <li key={r.id}>
                {spaces.find((x) => x.id === r.space_id)?.name ?? "A space"}, {formatDay(dayOf(new Date(r.starts_at)))}, {formatRange(r.starts_at, r.ends_at)}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            {profile.role === "student"
              ? "Students can have one upcoming booking at a time. Cancel it to book another."
              : "Instructors can have three upcoming bookings at a time. Cancel one to book another."}
          </p>
        </div>
      ) : starts.length === 0 ? (
        <p className="text-sm text-zinc-600">This time can’t be booked anymore.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <span className="pb-lab" id="start-lab">Start</span>
            {starts.length <= 8 ? (
              <div className="pb-chips" role="group" aria-labelledby="start-lab">
                {starts.map((m) => (
                  <button key={m} aria-pressed={m === startMin} onClick={() => setStartMin(m)}>
                    {short(m)}
                  </button>
                ))}
              </div>
            ) : (
              <select className={field} aria-labelledby="start-lab" value={startMin} onChange={(e) => setStartMin(Number(e.target.value))}>
                {starts.map((m) => (
                  <option key={m} value={m}>
                    {formatClock(m)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <span className="pb-lab" id="len-lab">Length</span>
            {durations.length <= 8 ? (
              <div className="pb-chips" role="group" aria-labelledby="len-lab">
                {durations.map((m) => (
                  <button key={m} aria-pressed={m === duration} onClick={() => setDuration(m)}>
                    {lengthLabel(m)}
                  </button>
                ))}
              </div>
            ) : (
              <select className={field} aria-labelledby="len-lab" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {durations.map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)} (until {formatClock(startMin + m)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {isStaff && (
            <>
              <label className="block">
                <span className={label}>Type</span>
                <select className={field} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                  <option value="reservation">Reservation</option>
                  <option value="walkin">Walk-in</option>
                  <option value="class">Class (one-off)</option>
                  <option value="recurring">Recurring session (one-off)</option>
                </select>
              </label>
              {kind === "class" || kind === "recurring" ? (
                <label className="block">
                  <span className={label}>Name (shown to everyone)</span>
                  <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. MPCS 51238 section" />
                </label>
              ) : (
                <>
                  <div>
                    <span className={label}>For</span>
                    <PersonPicker
                      supabase={supabase}
                      value={person}
                      onChange={setPerson}
                      emptyLabel={kind === "walkin" ? "Someone without an account" : "Myself"}
                    />
                  </div>
                  {kind === "walkin" && !person && (
                    <label className="block">
                      <span className={label}>Name note (staff only)</span>
                      <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" />
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      <ErrorText error={error} />

      <div className="mt-5">
        {atLimit ? (
          <button className="pb-cta" onClick={() => (onOpenMine ? onOpenMine() : onClose())}>
            Open My bookings
          </button>
        ) : (
        <button className="pb-cta" disabled={busy || startMin === undefined || durations.length === 0} onClick={submit}>
          {busy ? "Booking…" : startMin === undefined ? "Book" : `Book ${short(startMin)}–${formatClock(startMin + duration)}`}
        </button>
        )}
        <button className="pb-quiet" onClick={onClose}>
          Not now
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

function Details({ selection, profile, supabase, onClose, onChanged }: Props & { selection: Extract<Selection, { type: "existing" }> }) {
  const { slot, space } = selection;
  const isStaff = profile.role === "staff";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const ended = new Date(slot.ends_at).getTime() <= nowMs;
  const canCancel = isStaff || (slot.is_mine && !ended);

  async function run(fn: string, args: Record<string, unknown>, question: string) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  }

  const day = dayOf(new Date(slot.starts_at));
  const heading = slot.is_mine && slot.kind === "reservation" ? "Your booking" : slot.title || "Booked";

  return (
    <>
      <PanelHeader title={heading} subtitle={`${space.name} · ${formatDay(day)} · ${formatRange(slot.starts_at, slot.ends_at)}`} onClose={onClose} />

      {isStaff && (
        <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-zinc-500">Type</dt>
          <dd>{KIND_LABEL[slot.kind]}</dd>
          <dt className="text-zinc-500">For</dt>
          <dd>{personLabel(slot.booked_for) ?? (slot.kind === "class" || slot.kind === "recurring" ? "—" : "No account")}</dd>
          <dt className="text-zinc-500">Booked by</dt>
          <dd>{personLabel(slot.booked_by) ?? "—"}</dd>
          <dt className="text-zinc-500">Made</dt>
          <dd>{slot.created_at ? new Date(slot.created_at).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }) : "—"}</dd>
          {slot.series_id && (
            <>
              <dt className="text-zinc-500">Series</dt>
              <dd>Repeats (part of a series)</dd>
            </>
          )}
        </dl>
      )}

      <ErrorText error={error} />

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {isStaff && slot.series_id && !ended && (
          <button
            className={btnDanger}
            disabled={busy}
            onClick={() =>
              run(
                "cancel_series",
                { p_series_id: slot.series_id, p_from: slot.starts_at },
                `Cancel ${slot.title ?? "this series"} on this date and every later date?`,
              )
            }
          >
            Cancel this and later dates
          </button>
        )}
        {canCancel && (
          <button
            className={btnDanger}
            disabled={busy}
            onClick={() => run("cancel_booking", { p_id: slot.id }, slot.series_id ? "Cancel just this date?" : "Cancel this booking?")}
          >
            {busy ? "Cancelling…" : slot.series_id ? "Cancel this date" : "Cancel booking"}
          </button>
        )}
        <button className={btn} onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}

function personLabel(p: Person | null | undefined) {
  if (!p) return null;
  return p.display_name ? `${p.display_name} (${p.email})` : p.email;
}

// ---------------------------------------------------------------------------

function Walkin({ selection, supabase, onClose, onChanged }: Props & { selection: Extract<Selection, { type: "walkin" }> }) {
  const { space } = selection;
  const [minutes, setMinutes] = useState(60);
  const [person, setPerson] = useState<Person | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("staff_walkin", {
      p_space_id: space.id,
      p_booked_for: person?.id ?? null,
      p_minutes: minutes,
      p_note: person ? null : note || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  }

  return (
    <>
      <PanelHeader title={`Walk-in: ${space.name}`} subtitle="Starts now. Ends early if the next booking or closing time comes first." onClose={onClose} />
      <div className="space-y-3">
        <div className="flex gap-2">
          {[30, 60, 90, 120].map((m) => (
            <button key={m} className={minutes === m ? btnPrimary : btn} onClick={() => setMinutes(m)}>
              {formatDuration(m)}
            </button>
          ))}
        </div>
        <div>
          <span className={label}>For (optional)</span>
          <PersonPicker supabase={supabase} value={person} onChange={setPerson} emptyLabel="Someone without an account" />
        </div>
        {!person && (
          <label className="block">
            <span className={label}>Name note (staff only, optional)</span>
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
      </div>
      <ErrorText error={error} />
      <div className="mt-5 flex justify-end gap-2">
        <button className={btn} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} disabled={busy} onClick={submit} autoFocus>
          {busy ? "Logging…" : "Log walk-in"}
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Staff-only search over profiles (RLS lets staff read all profiles). */
export function PersonPicker({
  supabase,
  value,
  onChange,
  emptyLabel,
}: {
  supabase: SupabaseClient;
  value: Person | null;
  onChange: (p: Person | null) => void;
  emptyLabel: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Person[]>([]);

  useEffect(() => {
    const term = q.replace(/[,()%*\\]/g, " ").trim();
    if (term.length < 2) return;
    let stale = false;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, email, display_name")
        .or(`email.ilike.*${term}*,display_name.ilike.*${term}*`)
        .order("email")
        .limit(8);
      if (!stale) setResults((data as Person[]) ?? []);
    }, 200);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, supabase]);

  if (value) {
    return (
      <div className={`${field} flex items-center justify-between`}>
        <span className="truncate">{personLabel(value)}</span>
        <button className="ml-2 text-sm text-zinc-500 hover:underline" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  }

  const showResults = q.trim().length >= 2;
  return (
    <div className="relative">
      <input className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" />
      {!showResults && <p className="mt-1 text-xs text-zinc-500">Leave empty for {emptyLabel.toLowerCase()}.</p>}
      {showResults && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No matches. They need to sign in once first.</li>}
          {results.map((p) => (
            <li key={p.id}>
              <button
                className="w-full px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                onClick={() => {
                  onChange(p);
                  setQ("");
                  setResults([]);
                }}
              >
                {personLabel(p)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
