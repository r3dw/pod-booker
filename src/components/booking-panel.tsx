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
import { btn, btnDanger, field, label } from "@/components/ui";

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

/** Upcoming personal bookings (reservations and walk-ins) allowed at once (same numbers as create_booking). */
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
      .in("kind", ["reservation", "walkin"])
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
// Staff overrides, never blind: when staff book for someone, check that person's rules
// first (booking_policy_check) and require an explicit "Book anyway". The database refuses
// without the override and logs it when given.

function usePolicyCheck(
  supabase: SupabaseClient,
  forId: string | null,
  spaceId: number,
  startIso: string | null,
  endIso: string | null,
  excludeId: string | null = null,
) {
  const [broken, setBroken] = useState<string[]>([]);
  useEffect(() => {
    let stale = false;
    if (!forId || !startIso || !endIso) {
      Promise.resolve().then(() => !stale && setBroken([]));
      return () => {
        stale = true;
      };
    }
    supabase
      .rpc("booking_policy_check", { p_for: forId, p_space_id: spaceId, p_starts_at: startIso, p_ends_at: endIso, p_exclude: excludeId })
      .then(({ data, error }) => {
        if (!stale) setBroken(error ? [] : ((data as string[] | null) ?? []));
      });
    return () => {
      stale = true;
    };
  }, [supabase, forId, spaceId, startIso, endIso, excludeId]);
  return broken;
}

function OverrideBox({
  broken,
  confirmed,
  setConfirmed,
  note,
  setNote,
}: {
  broken: string[];
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
  note: string;
  setNote: (v: string) => void;
}) {
  if (!broken.length) return null;
  return (
    <div className="rounded-2xl bg-[#fdf3dc] p-4 text-sm text-[#5c4300]" role="alert">
      <p className="font-semibold">This breaks their booking rules:</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5">
        {broken.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      <label className="mt-3 flex items-start gap-2 font-medium">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Book anyway (staff override, recorded in History)
      </label>
      {confirmed && (
        <input
          className={`${field} mt-2`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Why? (optional, saved with the override)"
          maxLength={500}
        />
      )}
    </div>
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
  const [override, setOverride] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  const forOther = isStaff && (kind === "reservation" || kind === "walkin") && person?.id && person.id !== profile.id ? person.id : null;
  const broken = usePolicyCheck(
    supabase,
    forOther,
    space.id,
    startMin === undefined ? null : chicagoTime(day, startMin).toISOString(),
    startMin === undefined ? null : chicagoTime(day, startMin + duration).toISOString(),
  );
  const needsOverride = broken.length > 0 && !override;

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
      p_override: broken.length > 0 && override,
      p_override_note: broken.length > 0 && override ? overrideNote || null : null,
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
                  {/* Walk-ins are for someone at the desk today; the database refuses later days. */}
                  {day === todayChicago() && <option value="walkin">Walk-in</option>}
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

      {isStaff && (
        <div className="mt-3">
          <OverrideBox broken={broken} confirmed={override} setConfirmed={setOverride} note={overrideNote} setNote={setOverrideNote} />
        </div>
      )}

      <ErrorText error={error} />

      <div className="mt-5">
        {atLimit ? (
          <button className="pb-cta" onClick={() => (onOpenMine ? onOpenMine() : onClose())}>
            Open My bookings
          </button>
        ) : (
        <button className="pb-cta" disabled={busy || startMin === undefined || durations.length === 0 || needsOverride} onClick={submit}>
          {busy ? "Booking…" : startMin === undefined ? "Book" : `${broken.length ? "Book anyway" : "Book"} ${short(startMin)}–${formatClock(startMin + duration)}`}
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

type MoveDetails = { from: { space: string; starts_at: string; ends_at: string }; to: { space: string; starts_at: string; ends_at: string } };
type ChangeRow = {
  id: number;
  action: string;
  reason: string | null;
  details: string[] | MoveDetails | null;
  changed_at: string;
  by: { email: string; display_name: string | null } | null;
};

/** "Pod 207, Mon Nov 30, 1:00–2:00 PM → Pod 216, Mon Nov 30, 3:00–4:00 PM" */
export function moveText(d: MoveDetails) {
  const one = (x: MoveDetails["from"]) => `${x.space}, ${formatDay(dayOf(new Date(x.starts_at))).replace(/^(\w{3})\w*/, "$1")}, ${formatRange(x.starts_at, x.ends_at)}`;
  return `${one(d.from)} → ${one(d.to)}`;
}

function Details({ selection, profile, supabase, spaces: props_spaces, onClose, onChanged }: Props & { selection: Extract<Selection, { type: "existing" }> }) {
  const { slot, space } = selection;
  const isStaff = profile.role === "staff";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const ended = new Date(slot.ends_at).getTime() <= nowMs;
  const canCancel = isStaff || (slot.is_mine && !ended);
  // Staff give a reason when it isn't their own booking (someone else's, a class or a session).
  const [confirming, setConfirming] = useState<null | "one" | "series">(null);
  const [moving, setMoving] = useState(false);
  const [reason, setReason] = useState("");
  const needsReason = confirming === "series" || (isStaff && !slot.is_mine);
  const [history, setHistory] = useState<ChangeRow[]>([]);

  useEffect(() => {
    if (!isStaff) return;
    let stale = false;
    supabase
      .from("booking_changes")
      .select("id, action, reason, details, changed_at, by:profiles!booking_changes_changed_by_fkey(email, display_name)")
      .eq("booking_id", slot.id)
      .order("changed_at")
      .then(({ data }) => {
        if (!stale && data) setHistory(data as unknown as ChangeRow[]);
      });
    return () => {
      stale = true;
    };
  }, [isStaff, supabase, slot.id]);

  async function cancel() {
    if (needsReason && !reason.trim()) return setError("Give a reason so the person (and other staff) know why.");
    setBusy(true);
    setError(null);
    const r = reason.trim() || null;
    const { error } =
      confirming === "series"
        ? await supabase.rpc("cancel_series", { p_series_id: slot.series_id, p_from: slot.starts_at, p_reason: r })
        : await supabase.rpc("cancel_booking", { p_id: slot.id, p_reason: r });
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  }

  const day = dayOf(new Date(slot.starts_at));
  const heading = slot.is_mine && slot.kind === "reservation" ? "Your booking" : slot.title || "Booked";
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" });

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
          <dd>{slot.created_at ? when(slot.created_at) : "—"}</dd>
          {slot.series_id && (
            <>
              <dt className="text-zinc-500">Series</dt>
              <dd>Repeats (part of a series)</dd>
            </>
          )}
          {history.map((h) => (
            <div key={h.id} className="contents">
              <dt className="text-zinc-500">{h.action === "override" ? "Override" : h.action === "cancel" ? "Cancelled" : "Moved"}</dt>
              <dd>
                {h.by ? h.by.display_name || h.by.email : "?"}, {when(h.changed_at)}
                {h.reason && <span className="block text-zinc-600">“{h.reason}”</span>}
                {h.action === "override" && Array.isArray(h.details) && h.details.length ? (
                  <span className="block text-xs text-amber-900">{h.details.join("; ")}</span>
                ) : null}
                {h.action === "move" && h.details && !Array.isArray(h.details) ? <span className="block text-xs text-zinc-600">{moveText(h.details)}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {moving && <MoveForm slot={slot} space={space} spaces={props_spaces} supabase={supabase} nowMs={nowMs} onCancel={() => setMoving(false)} onMoved={onChanged} />}

      {confirming && (
        <div className="mt-4 rounded-2xl bg-white/70 p-3 ring-1 ring-zinc-200">
          <p className="text-sm font-semibold">
            {confirming === "series" ? `Cancel ${slot.title ?? "this series"} on this date and every later date?` : slot.series_id ? "Cancel just this date?" : "Cancel this booking?"}
          </p>
          {(needsReason || isStaff) && (
            <label className="mt-2 block">
              <span className={label}>Reason{needsReason ? "" : " (optional)"}</span>
              <textarea
                className={field}
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={needsReason ? "e.g. Room needed for an exam" : ""}
                autoFocus
              />
              {needsReason && slot.booked_for && <span className="mt-1 block text-xs text-zinc-500">They’ll see this reason in My bookings.</span>}
            </label>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button className={btn} onClick={() => setConfirming(null)} disabled={busy}>
              Keep it
            </button>
            <button className={btnDanger} onClick={cancel} disabled={busy || (needsReason && !reason.trim())}>
              {busy ? "Cancelling…" : "Yes, cancel"}
            </button>
          </div>
        </div>
      )}

      <ErrorText error={error} />

      {!confirming && !moving && (
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {isStaff && slot.series_id && !ended && (
            <button className={btnDanger} disabled={busy} onClick={() => setConfirming("series")}>
              Cancel this and later dates
            </button>
          )}
          {isStaff && !ended && (
            <button className={btn} disabled={busy} onClick={() => setMoving(true)}>
              Move…
            </button>
          )}
          {canCancel && (
            <button className={btnDanger} disabled={busy} onClick={() => setConfirming("one")}>
              {slot.series_id ? "Cancel this date" : "Cancel booking"}
            </button>
          )}
          <button className={btn} onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Staff: move a booking (new space and/or time), with a reason. The person's rules are
// checked for the new slot, not counting this booking; the person gets a "moved" notice.

const MOVE_TIMES: number[] = [];
for (let m = 8 * 60 + 30; m <= 17 * 60; m += 15) MOVE_TIMES.push(m);

function MoveForm({
  slot,
  space,
  spaces,
  supabase,
  nowMs,
  onCancel,
  onMoved,
}: {
  slot: Slot;
  space: Space;
  spaces: Space[];
  supabase: SupabaseClient;
  nowMs: number;
  onCancel: () => void;
  onMoved: () => void;
}) {
  const origStart = Math.round(minutesOf(new Date(slot.starts_at)));
  const origLen = Math.round((new Date(slot.ends_at).getTime() - new Date(slot.starts_at).getTime()) / 60000);
  const [spaceId, setSpaceId] = useState(space.id);
  const [day, setDay] = useState(dayOf(new Date(slot.starts_at)));
  const [startMin, setStartMin] = useState(origStart);
  const [len, setLen] = useState(origLen);
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endMin = Math.min(17 * 60, startMin + len);
  const startIso = chicagoTime(day, startMin).toISOString();
  const endIso = chicagoTime(day, endMin).toISOString();
  const forId = slot.booked_for_id ?? null;
  const broken = usePolicyCheck(supabase, forId, spaceId, startIso, endIso, slot.id);
  const unchanged = spaceId === space.id && startIso === new Date(slot.starts_at).toISOString() && endIso === new Date(slot.ends_at).toISOString();
  const past = new Date(startIso).getTime() < nowMs - 15 * 60000;
  const lengths: number[] = [];
  for (let m = 15; startMin + m <= 17 * 60; m += 15) lengths.push(m);

  async function submit() {
    if (!reason.trim()) return setError("Give a reason; the person sees it in their notice.");
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("staff_move_booking", {
      p_id: slot.id,
      p_space_id: spaceId,
      p_starts_at: startIso,
      p_ends_at: endIso,
      p_reason: reason.trim(),
      p_override: broken.length > 0 && override,
      p_override_note: broken.length > 0 && override ? overrideNote || null : null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    onMoved();
  }

  return (
    <div className="mt-4 rounded-2xl bg-white/70 p-3 ring-1 ring-zinc-200">
      <p className="text-sm font-semibold">Move this booking</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="col-span-2 block">
          <span className={label}>Space</span>
          <select className={field} value={spaceId} onChange={(e) => setSpaceId(Number(e.target.value))}>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block">
          <span className={label}>Day</span>
          <input type="date" className={field} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <label className="block">
          <span className={label}>Starts</span>
          <select className={field} value={startMin} onChange={(e) => setStartMin(Number(e.target.value))}>
            {MOVE_TIMES.slice(0, -1).map((m) => (
              <option key={m} value={m}>
                {formatClock(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={label}>Length</span>
          <select className={field} value={lengths.includes(len) ? len : (lengths.at(-1) ?? 15)} onChange={(e) => setLen(Number(e.target.value))}>
            {lengths.map((m) => (
              <option key={m} value={m}>
                {formatDuration(m)} (until {formatClock(startMin + m)})
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block">
          <span className={label}>Reason (they’ll see it)</span>
          <textarea className={field} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Room needed for an exam" />
        </label>
      </div>
      {forId && (
        <div className="mt-3">
          <OverrideBox broken={broken} confirmed={override} setConfirmed={setOverride} note={overrideNote} setNote={setOverrideNote} />
        </div>
      )}
      {past && <p className="mt-2 text-sm text-red-700">That time has already passed.</p>}
      <ErrorText error={error} />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button className={btn} onClick={onCancel} disabled={busy}>
          Back
        </button>
        <button className="pb-cta !h-11 !w-auto px-5" onClick={submit} disabled={busy || unchanged || past || !reason.trim() || (broken.length > 0 && !override)}>
          {busy ? "Moving…" : `${broken.length ? "Move anyway" : "Move"} to ${formatClock(startMin)}`}
        </button>
      </div>
    </div>
  );
}

function personLabel(p: Person | null | undefined) {
  if (!p) return null;
  return p.display_name ? `${p.display_name} (${p.email})` : p.email;
}

// ---------------------------------------------------------------------------

function Walkin({ selection, supabase, slots, nowMs, onClose, onChanged }: Props & { selection: Extract<Selection, { type: "walkin" }> }) {
  const { space } = selection;
  // Starts now; ends on a half hour (at least 15 minutes away), cut short by the next booking
  // or closing. The database rounds the end the same way.
  const startMs = Math.floor(nowMs / 60_000) * 60_000;
  const today = todayChicago();
  const nowMin = minutesOf(new Date(startMs));
  const nextStart = slots
    .filter((b) => b.space_id === space.id && new Date(b.starts_at).getTime() > startMs)
    .map((b) => new Date(b.starts_at).getTime())
    .reduce((a, b) => Math.min(a, b), chicagoTime(today, CLOSE_MIN).getTime());
  const ends: number[] = [];
  for (let m = Math.ceil((nowMin + 15) / 30) * 30; m <= CLOSE_MIN && ends.length < 6; m += 30) {
    const t = chicagoTime(today, m).getTime();
    if (t > nextStart) break;
    ends.push(m);
  }
  // If the next booking or closing comes before the first half hour, end there.
  const capMin = minutesOf(new Date(nextStart));
  if (!ends.length && capMin - nowMin >= 5) ends.push(capMin);
  const [chosen, setEnd] = useState<number | undefined>(undefined);
  const endMin = chosen !== undefined && ends.includes(chosen) ? chosen : (ends.find((m) => m - nowMin >= 45) ?? ends[0]);

  const [person, setPerson] = useState<Person | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [override, setOverride] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  const endIso = endMin === undefined ? null : chicagoTime(today, endMin).toISOString();
  const broken = usePolicyCheck(supabase, person?.id ?? null, space.id, new Date(startMs).toISOString(), endIso);

  async function submit() {
    if (!endIso) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("staff_walkin", {
      p_space_id: space.id,
      p_booked_for: person?.id ?? null,
      p_note: person ? null : note || null,
      p_override: broken.length > 0 && override,
      p_override_note: broken.length > 0 && override ? overrideNote || null : null,
      p_until: endIso,
    });
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  }

  const short = (m: number) => formatClock(m).replace(/ (AM|PM)$/, "");
  return (
    <>
      <PanelHeader title={`Walk-in: ${space.name}`} subtitle={`Starts now (${formatClock(nowMin)}). Pick when it ends.`} onClose={onClose} />
      {ends.length === 0 ? (
        <p className="text-sm text-zinc-600">This space isn’t free long enough for a walk-in right now.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <span className="pb-lab" id="until-lab">Until</span>
            <div className="pb-chips" role="group" aria-labelledby="until-lab">
              {ends.map((m) => (
                <button key={m} aria-pressed={m === endMin} onClick={() => setEnd(m)} title={formatDuration(m - Math.floor(nowMin))}>
                  {short(m)}
                  <span className="block text-[11px] font-medium opacity-70">{formatDuration(m - Math.floor(nowMin))}</span>
                </button>
              ))}
            </div>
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
      )}
      <div className="mt-3">
        <OverrideBox broken={broken} confirmed={override} setConfirmed={setOverride} note={overrideNote} setNote={setOverrideNote} />
      </div>
      <ErrorText error={error} />
      <div className="mt-5">
        <button className="pb-cta" disabled={busy || endMin === undefined || (broken.length > 0 && !override)} onClick={submit}>
          {busy ? "Logging…" : endMin === undefined ? "Log walk-in" : `${broken.length ? "Log walk-in anyway" : "Log walk-in"} until ${formatClock(endMin)}`}
        </button>
        <button className="pb-quiet" onClick={onClose}>
          Not now
        </button>
      </div>
    </>
  );
}

const CLOSE_MIN = 17 * 60;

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
        // Floats over the Book button (at most 8 matches, then it scrolls), so a long list never
        // pushes the button off the screen. Picking someone closes it.
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-zinc-200 bg-white shadow-lg" aria-label="Matching people">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No matches. They need to sign in once first.</li>}
          {results.map((p) => (
            <li key={p.id}>
              <button
                className="w-full px-3 py-2 text-left text-sm text-zinc-900 hover:bg-zinc-100"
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
