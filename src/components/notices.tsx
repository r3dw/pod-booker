"use client";

// In-app notices (PLAN.md item 2): staff cancelled (phase A), moved (phase B) or made (phase C) a
// booking for you. Rows are written by the database (triggers / staff_move_booking); each person
// reads only their own (RLS). The list refreshes whenever the calendar reloads, which already happens on every
// live "booking changed" broadcast, so new notices show up within about a second.
import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { dayOf, formatClock, formatShortDay, minutesOf } from "@/lib/time";

export type Notice = {
  id: number;
  kind: "cancelled" | "moved" | "booked_for_you";
  booking_id: string | null;
  space_name: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  details: { from?: { space: string; starts_at: string; ends_at: string } } | null;
  created_at: string;
  read_at: string | null;
};

/** Your notices (newest first), reloaded whenever `refreshKey` changes. */
export function useNotices(supabase: SupabaseClient, ready: boolean, refreshKey: number, onNew?: (n: Notice) => void) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const seen = useRef<Set<number> | null>(null);
  const onNewRef = useRef(onNew);
  useEffect(() => {
    onNewRef.current = onNew;
  }, [onNew]);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("notifications")
      .select("id, kind, booking_id, space_name, starts_at, ends_at, reason, details, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (!data) return;
    const list = data as Notice[];
    // Tell the page about notices that arrived while it was open (not the ones already there).
    if (seen.current) {
      const fresh = list.find((n) => !n.read_at && !seen.current!.has(n.id));
      if (fresh) onNewRef.current?.(fresh);
    }
    seen.current = new Set(list.map((n) => n.id));
    setNotices(list);
  }, [supabase]);

  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching external data
    load();
  }, [ready, load, refreshKey]);

  const markAllRead = useCallback(async () => {
    if (!notices.some((n) => !n.read_at)) return;
    await supabase.rpc("mark_notifications_read");
    setNotices((list) => list.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })));
  }, [supabase, notices]);

  return { notices, unread: notices.filter((n) => !n.read_at).length, markAllRead };
}

/** One-line summary, also used for the toast. */
export function noticeHeadline(n: Notice) {
  return n.kind === "cancelled" ? "Your booking was cancelled" : n.kind === "moved" ? "Your booking was moved" : "A booking was made for you";
}

function span(startIso: string, endIso: string) {
  const day = dayOf(new Date(startIso));
  const a = formatClock(Math.round(minutesOf(new Date(startIso)))).replace(/ (AM|PM)$/, "");
  const b = formatClock(Math.round(minutesOf(new Date(endIso))));
  return { day, text: `${formatShortDay(day)}, ${a}–${b}` };
}
const when = (n: Notice) => span(n.starts_at, n.ends_at);

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
}

/** The notices sheet (rendered outside .pb like the other dialogs). */
export function NoticesSheet({
  notices,
  onClose,
  onView,
  onCancelBooking,
}: {
  notices: Notice[];
  onClose: () => void;
  /** Go to the booking's day and space (for moved: the new ones). */
  onView: (day: string, spaceName: string) => void;
  /** Cancel a moved or booked-for-you booking from its notice; resolves to an error message or null. */
  onCancelBooking: (bookingId: string, kind: Notice["kind"]) => Promise<string | null>;
}) {
  const [confirm, setConfirm] = useState<number | null>(null);
  const [done, setDone] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(42,37,32,.32)] sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Notices" className="pb-sheet m-3 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-[28px] p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="pb-title">Notices</h3>
          <button onClick={onClose} className="h-11 w-11 text-zinc-500 hover:text-zinc-800" aria-label="Close">
            ✕
          </button>
        </div>
        {notices.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-600">No notices. If staff ever book, move or cancel a booking for you, you’ll see it here.</p>
        ) : (
          <ul className="space-y-2">
            {notices.map((n) => {
              const w = when(n);
              return (
                <li key={n.id} className={`rounded-2xl p-3 ring-1 ${n.read_at ? "bg-white/60 ring-zinc-200" : "bg-white ring-[#e7c46a]"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">
                      {!n.read_at && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#800000] align-middle" aria-label="New" />}
                      {noticeHeadline(n)}
                    </p>
                    <span className="shrink-0 text-xs text-zinc-500">{ago(n.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-zinc-700">
                    {n.kind === "moved" ? "Now: " : ""}
                    {n.space_name} · {w.text} · by staff
                  </p>
                  {n.kind === "moved" && n.details?.from && (
                    <p className="text-sm text-zinc-500">
                      Was: {n.details.from.space} · {span(n.details.from.starts_at, n.details.from.ends_at).text}
                    </p>
                  )}
                  {n.reason && <p className="mt-1 font-serif text-[15px] italic text-zinc-800">“{n.reason}”</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button
                      className="text-sm font-semibold text-[#800000] hover:underline"
                      onClick={() => {
                        onView(w.day, n.space_name);
                        onClose();
                      }}
                    >
                      {n.kind === "moved" ? "See the new time →" : "View that day →"}
                    </button>
                    {/* Moved / booked for you: the booking stands unless the person cancels it. */}
                    {n.kind !== "cancelled" && n.booking_id && new Date(n.ends_at).getTime() > openedAt && !done[n.id] && (
                      confirm === n.id ? (
                        <span className="flex items-center gap-2 text-sm">
                          Cancel this booking?
                          <button
                            className="font-semibold text-red-700 hover:underline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              const err = await onCancelBooking(n.booking_id!, n.kind);
                              setBusy(false);
                              setConfirm(null);
                              setDone((d) => ({ ...d, [n.id]: err ?? "Booking cancelled." }));
                            }}
                          >
                            {busy ? "Cancelling…" : "Yes, cancel"}
                          </button>
                          <button className="text-zinc-600 hover:underline" onClick={() => setConfirm(null)}>
                            Keep it
                          </button>
                        </span>
                      ) : (
                        <button className="text-sm font-semibold text-zinc-700 hover:underline" onClick={() => setConfirm(n.id)}>
                          {n.kind === "moved" ? "Cancel booking instead" : "Cancel booking"}
                        </button>
                      )
                    )}
                    {done[n.id] && <span className="text-sm text-zinc-600">{done[n.id]}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
