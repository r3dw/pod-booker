"use client";

import type React from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useSupabase } from "@/lib/supabase-browser";
import {
  CLOSE,
  OPEN,
  addDays,
  chicagoTime,
  firstOpenDay,
  formatClock,
  formatDay,
  formatDuration,
  formatShortDay,
  isOpenDay,
  minutesOf,
  stepOpenDay,
  todayChicago,
} from "@/lib/time";
import {
  type Block,
  buildBlocks,
  entriesFor,
  freeMinutesLeft,
  laneLayout,
  nowFor,
  statusAt,
} from "@/lib/day-model";
import type { Profile, Slot, Space } from "@/lib/types";
import { AvailabilityRing, type RingTone } from "./availability-ring";
import { BookingPanel, type Selection } from "./booking-panel";
import { MyBookings } from "./my-bookings";
import { NoticesSheet, noticeHeadline, useNotices } from "./notices";
import { SpacePhotoDialog, bookableText } from "./space-photo";
import "./pod-calendar.css";

const STAFF_SELECT =
  "id, space_id, starts_at, ends_at, kind, title, booked_for, series_id, created_at," +
  " for_profile:profiles!bookings_booked_for_fkey(email, display_name)," +
  " by_profile:profiles!bookings_booked_by_fkey(email, display_name)";

type SpecialDay = { kind: "closed" | "staff_only" | "note"; label: string };

type StaffRow = Omit<Slot, "is_mine" | "booked_for" | "booked_by"> & {
  booked_for: string | null;
  for_profile: { email: string; display_name: string | null } | null;
  by_profile: { email: string; display_name: string | null } | null;
};

/** "11:30" (no AM/PM) */
const clock = (m: number) => formatClock(m).replace(/ (AM|PM)$/, "");
const range = (a: number, b: number) => `${clock(a)}–${formatClock(b)}`;
const shortName = (s: Space) => s.name.match(/\d+/)?.[0] ?? s.name;

export default function DayView({
  profile,
  spaces,
  initialDay,
  initialSpace,
  demo,
}: {
  profile: Profile;
  spaces: Space[];
  initialDay?: string;
  /** Room number from a door QR code (/?space=215): open on that space. */
  initialSpace?: string;
  /** Dev preview only (/dev/preview): fixed bookings and clock, nothing is fetched. */
  demo?: { slots: Slot[]; now: number };
}) {
  const sb = useSupabase();
  const supabase = sb.supabase;
  const ready = sb.ready && !demo;
  const isStaff = profile.role === "staff";

  const [day, setDay] = useState(() => initialDay ?? todayChicago());
  const [slots, setSlots] = useState<Slot[]>(demo?.slots ?? []);
  const [loadedDay, setLoadedDay] = useState<string | null>(demo ? (initialDay ?? null) : null);
  const [error, setError] = useState<string | null>(null);
  const [conn, setConn] = useState<"connecting" | "live" | "retrying">("connecting");
  const live = conn === "live" || !!demo;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [photoSpace, setPhotoSpace] = useState<Space | null>(null);
  const [mineOpen, setMineOpen] = useState(false);
  const [mineCount, setMineCount] = useState(0);
  // Short notice at the bottom of the screen (e.g. tapping a time that has passed).
  // Notice toasts stay longer and open the Notices sheet when tapped.
  const [toast, setToast] = useState<{ text: string; notice?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showToast = useCallback((text: string, notice = false) => {
    setToast({ text, notice });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), notice ? 8000 : 2600);
  }, []);
  const onPast = useCallback(() => showToast("That time has passed. Pick a later time."), [showToast]);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [nowState, setNow] = useState(() => Date.now());
  const now = demo?.now ?? nowState;
  const [refreshKey, setRefreshKey] = useState(0);
  const [specialDays, setSpecialDays] = useState<Map<string, SpecialDay>>(new Map());
  // In-app notices (cancelled by staff). Reloads with the calendar, so live broadcasts refresh it.
  const { notices, unread, markAllRead } = useNotices(sb.supabase, sb.ready && !demo, refreshKey, (n) =>
    showToast(`${noticeHeadline(n)}: ${n.space_name}. Tap to see it.`, true),
  );

  // Re-render every 30 s so past time and the "now" line stay current.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(
    async (forDay: string) => {
      const from = chicagoTime(forDay, 0).toISOString();
      const to = chicagoTime(addDays(forDay, 1), 0).toISOString();

      let rows: Slot[];
      if (isStaff) {
        const { data, error } = await supabase
          .from("bookings")
          .select(STAFF_SELECT)
          .eq("status", "active")
          .gte("starts_at", from)
          .lt("starts_at", to)
          .order("starts_at");
        if (error) return setError(error.message);
        rows = (data as unknown as StaffRow[]).map(({ for_profile, by_profile, booked_for, ...r }) => ({
          ...r,
          is_mine: booked_for === profile.id,
          booked_for: for_profile,
          booked_for_id: booked_for,
          booked_by: by_profile,
        }));
      } else {
        const { data, error } = await supabase
          .from("calendar_public")
          .select("id, space_id, starts_at, ends_at, kind, title, is_mine")
          .gte("starts_at", from)
          .lt("starts_at", to)
          .order("starts_at");
        if (error) return setError(error.message);
        rows = data as Slot[];
      }
      setError(null);
      setSlots(rows);
      setLoadedDay(forDay);
      setRefreshKey((k) => k + 1);
    },
    [supabase, isStaff, profile.id],
  );

  useEffect(() => {
    if (!ready) return;
    supabase
      .from("calendar_days")
      .select("day, kind, label")
      .then(({ data }) => {
        if (data) setSpecialDays(new Map((data as ({ day: string } & SpecialDay)[]).map((d) => [d.day, { kind: d.kind, label: d.label }])));
      });
  }, [ready, supabase]);

  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching external data
    load(day);
  }, [ready, day, load]);

  // Live updates: the database broadcasts {space_id, day} (no names) after every
  // change; refetch if it's the day on screen.
  const dayRef = useRef(day);
  const loadRef = useRef(load);
  useEffect(() => {
    dayRef.current = day;
    loadRef.current = load;
  }, [day, load]);

  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    let current: RealtimeChannel | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let connecting = false;

    const connect = async () => {
      if (connecting) return;
      connecting = true;
      // Store a fresh Clerk token before joining, or the join can race the token and be refused.
      try {
        await supabase.realtime.setAuth();
      } catch (e) {
        console.warn("[realtime] could not get a token:", e);
      }
      connecting = false;
      if (disposed) return;
      const channel = supabase
        .channel("calendar", { config: { private: true } })
        .on("broadcast", { event: "booking_changed" }, ({ payload }) => {
          if (payload?.day === dayRef.current) loadRef.current(dayRef.current);
        });
      current = channel;
      channel.subscribe((status, err) => {
        if (disposed || channel !== current) return;
        if (status === "SUBSCRIBED") {
          attempt = 0;
          setConn("live");
          loadRef.current(dayRef.current);
          return;
        }
        console.warn(`[realtime] ${status}${err ? `: ${err.message}` : ""}`);
        setConn("retrying");
        current = null;
        supabase.removeChannel(channel);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(connect, [1_000, 5_000, 10_000, 30_000][Math.min(attempt++, 3)]);
      });
    };
    connect();

    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      loadRef.current(dayRef.current);
      if (!current && !connecting) {
        clearTimeout(retryTimer);
        attempt = 0;
        connect();
      }
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      if (current) supabase.removeChannel(current);
    };
  }, [ready, supabase]);

  // Fallback while the live connection is down.
  useEffect(() => {
    if (!ready || live) return;
    const t = setInterval(() => loadRef.current(dayRef.current), 15_000);
    return () => clearInterval(t);
  }, [ready, live]);

  // Students see the 4 pods, instructors the pods + Room 208, staff everything.
  // (Display only; the database enforces who may book what.)
  // In room-number order (206, 207, 208, 213, 215, 216), like the doors and the QR cards.
  const columns = useMemo(() => {
    const num = (s: Space) => Number(s.name.match(/\d+/)?.[0] ?? 0);
    return spaces.filter((s) => s.bookable_by.includes(profile.role)).sort((x, y) => num(x) - num(y));
  }, [spaces, profile.role]);

  // Door QR code target: the space whose number matches, and whether this person can book it.
  const qrSpace = initialSpace ? spaces.find((s) => s.name.match(/\d+/)?.[0] === initialSpace) : undefined;
  const qrIndex = qrSpace ? columns.findIndex((s) => s.id === qrSpace.id) : -1;
  const [qrDismissed, setQrDismissed] = useState(false);
  const qrBlocked = qrSpace && qrIndex < 0 && !qrDismissed ? qrSpace : null;

  const today = demo ? (initialDay ?? todayChicago()) : todayChicago();
  // Which copy of the app this is, so development pages are easy to tell apart.
  const envTag = demo
    ? "Demo"
    : process.env.NODE_ENV === "development"
      ? "Local"
      : process.env.NEXT_PUBLIC_VERCEL_ENV === "preview"
        ? "Preview"
        : null;
  const envTitle =
    envTag === "Demo" ? "Sample data, nothing is saved" : envTag === "Local" ? "Local dev server" : envTag === "Preview" ? "Vercel preview deployment" : undefined;
  const nowM = nowFor(day, today, now);
  const isToday = day === today;
  const inHours = isToday && nowM > OPEN && nowM < CLOSE;
  const loading = loadedDay !== day;
  const advanceLimit = now + 7 * 24 * 60 * 60 * 1000;

  const special = specialDays.get(day);
  const closedLabel = special?.kind === "closed" ? special.label : null;
  const staffOnly = special?.kind === "staff_only" ? special.label : null;
  const note = special?.kind === "note" ? special.label : null;
  const isClosed = !isOpenDay(day) || closedLabel !== null;
  const nextOpenDay = (from: string) => {
    let d = firstOpenDay(from);
    for (let i = 0; i < 60 && specialDays.get(d)?.kind === "closed"; i++) d = stepOpenDay(d, 1);
    return d;
  };
  const dayOver = isToday && nowM >= CLOSE && !isClosed;

  /** Why a free stretch can't be booked by this person (null = bookable). */
  function noBookReason(blk: Block): string | null {
    if (blk.past) return "Past";
    if (staffOnly && !isStaff) return "No reservations today";
    if (!isStaff && chicagoTime(day, blk.a).getTime() > advanceLimit) return "Opens for booking later";
    const step = isStaff ? 15 : 30;
    const firstStart = Math.max(Math.ceil((blk.a0 ?? blk.a) / step) * step, isToday ? Math.floor(nowM / step) * step : OPEN);
    if ((blk.b0 ?? blk.b) - firstStart < step) return "Too short to book";
    return null;
  }

  type SpaceInfo = {
    space: Space;
    entries: ReturnType<typeof entriesFor>;
    blocks: Block[];
    ring: { tone: RingTone; minutes: number; innerText?: string; mine: boolean; sentence: string; short: string };
  };
  const info: SpaceInfo[] = columns.map((space) => {
    const entries = entriesFor(slots, space.id, day);
    const blocks = buildBlocks(entries, nowM);
    const mine = entries.some((e) => e.slot.is_mine && kindIsPersonal(e.slot) && chicagoTime(day, e.end).getTime() > now);
    let ring: SpaceInfo["ring"];
    if (isClosed) ring = { tone: "none", minutes: 0, innerText: "—", mine, sentence: "Closed", short: "Closed" };
    else if (inHours) {
      const st = statusAt(entries, nowM);
      ring = {
        tone: st.busy ? "busy" : "free",
        minutes: st.until - nowM,
        mine,
        sentence: `${st.busy ? "In use" : "Free"} until ${formatClock(st.until)}`,
        short: `${st.busy ? "In use" : "Free"} until ${clock(st.until)}`,
      };
    } else if (nowM >= CLOSE) ring = { tone: "none", minutes: 0, innerText: "—", mine, sentence: isToday ? "Closed for the day" : "Past day", short: isToday ? "Closed now" : "Past" };
    else {
      const free = freeMinutesLeft(entries, nowM);
      ring = free
        ? { tone: "free", minutes: free, mine, sentence: `${formatDuration(free)} free`, short: `${formatDuration(free)} free` }
        : { tone: "busy", minutes: CLOSE - OPEN, mine, sentence: "Fully booked", short: "Fully booked" };
    }
    return { space, entries, blocks, ring };
  });

  function openFree(space: Space, blk: Block, startMin?: number) {
    setSelection({ type: "new", space, day, a: blk.a0 ?? blk.a, b: blk.b0 ?? blk.b, startMin });
  }
  function openBooking(space: Space, slot: Slot) {
    setSelection({ type: "existing", slot, space });
  }

  // ---------------------------------------------------------------- phone track
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [tlH, setTlH] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const tlObserver = useRef<ResizeObserver | null>(null);
  const measureTl = useCallback((el: HTMLDivElement | null) => {
    tlObserver.current?.disconnect();
    if (!el) return;
    const ro = new ResizeObserver(() => setTlH(Math.max(0, el.clientHeight - 12))); // minus .tl padding
    ro.observe(el);
    tlObserver.current = ro;
  }, []);

  const placeLens = useCallback(() => {
    const track = trackRef.current, pill = pillRef.current, lens = lensRef.current;
    if (!track || !pill || !lens) return;
    const cards = [...track.querySelectorAll<HTMLElement>(".card")];
    const btns = [...pill.querySelectorAll<HTMLElement>(".sw")];
    // Hidden on desktop (display: none): nothing to place.
    if (cards.length < 1 || btns.length !== cards.length || track.offsetParent === null || !track.clientWidth) return;
    const stride = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1;
    const center = track.scrollLeft + track.clientWidth / 2;
    const c0 = cards[0].offsetLeft + cards[0].offsetWidth / 2;
    const raw = stride > 0 ? (center - c0) / stride : 0;
    const p = Number.isFinite(raw) ? Math.max(0, Math.min(cards.length - 1, raw)) : 0;
    const i0 = Math.min(btns.length - 1, Math.floor(p)), i1 = Math.min(btns.length - 1, i0 + 1), f = p - i0;
    lens.style.width = `${btns[i0].offsetWidth}px`;
    lens.style.transform = `translateX(${btns[i0].offsetLeft + (btns[i1].offsetLeft - btns[i0].offsetLeft) * f}px)`;
    cards.forEach((c, i) => {
      const d = Math.min(1, Math.abs(i - p));
      c.style.opacity = String(1 - d * 0.3);
      c.style.transform = `scale(${1 - d * 0.04})`;
    });
    setActive(Math.round(p));
  }, []);

  const go = useCallback((i: number, instant?: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    const cards = track.querySelectorAll<HTMLElement>(".card");
    const c = cards[Math.max(0, Math.min(cards.length - 1, i))];
    if (!c) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2, behavior: instant || reduced ? "auto" : "smooth" });
  }, []);

  // Desktop: briefly highlight a space's column (door QR codes, links in the notice).
  const [flash, setFlash] = useState<number | null>(null);
  const highlight = useCallback((id: number) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 2400);
  }, []);
  // From a notice: go to the booking's day and space (carousel on phones, highlight on desktop).
  const viewBooking = useCallback(
    (d: string, spaceName?: string) => {
      setDay(d);
      const i = spaceName ? columns.findIndex((c) => c.name === spaceName) : -1;
      if (i < 0) return;
      // After the new day renders.
      window.setTimeout(() => {
        go(i);
        highlight(columns[i].id);
      }, 350);
    },
    [columns, go, highlight],
  );

  // Open on the space from the door QR code, once the cards are laid out.
  const qrDone = useRef(false);
  useEffect(() => {
    if (qrDone.current || qrIndex < 0) return;
    if (window.innerWidth < 1024 && !tlH) return; // phones: wait until the cards have their size
    qrDone.current = true;
    const id = columns[qrIndex].id;
    requestAnimationFrame(() => {
      go(qrIndex, true);
      highlight(id);
    });
  }, [qrIndex, tlH, go, highlight, columns]);

  useLayoutEffect(() => {
    placeLens();
    const onResize = () => placeLens();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [placeLens, columns.length, isClosed]);

  // Keyboard: left/right arrows move between spaces on phones and tablets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (window.innerWidth >= 1024 || selection || mineOpen || photoSpace) return;
      if ((e.target as HTMLElement)?.closest("input, select, textarea")) return;
      if (e.key === "ArrowRight") go(active + 1);
      if (e.key === "ArrowLeft") go(active - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go, selection, mineOpen, photoSpace]);

  // ---------------------------------------------------------------- desktop grid
  const [gridH, setGridH] = useState(0);
  const gridObserver = useRef<ResizeObserver | null>(null);
  const measureGrid = useCallback((el: HTMLDivElement | null) => {
    gridObserver.current?.disconnect();
    if (!el) return;
    const ro = new ResizeObserver(() => setGridH(el.clientHeight));
    ro.observe(el);
    gridObserver.current = ro;
  }, []);

  const rules = isStaff
    ? "Staff can book any space in quarter hours, for themselves or others."
    : profile.role === "student"
      ? "Students can book up to 2 hours, one upcoming booking at a time, up to 7 days ahead."
      : "Instructors can book up to 3 hours, three upcoming bookings at a time, up to 7 days ahead.";

  const legend = (desk: boolean) => (
    <div className="legend">
      <span><i style={{ background: "var(--maple-t)", boxShadow: "inset 3px 0 0 var(--maple)" }} />Class</span>
      <span><i style={{ background: "var(--sage-t)", boxShadow: "inset 3px 0 0 var(--sage)" }} />Session</span>
      <span><i style={{ background: "var(--grey-b)", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.06)" }} />{desk && !isStaff ? "Booked (private)" : "Booked"}</span>
      <span><i style={{ background: "var(--gold)" }} />★ {desk ? "Your booking" : "Yours"}</span>
      <span><i style={{ border: "1.5px dashed var(--free-bd)", background: "var(--free-t2)" }} />{desk ? "Free · click a half hour" : "Free"}</span>
    </div>
  );

  return (
    <>
      <div className="pb">
        <div className="pb-bg" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /><i className="d" /></div>

        <div className="head">
          <header className="top">
            {/* Official CLC logo, used as supplied (full color on a light surface). */}
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG logo, no optimization needed */}
            <img className="logo" src="/brand/clc-logo.svg" alt="The University of Chicago, Chicago Language Center" width={150} height={46} />
            {/* Narrow phones: the round CLC mark (also official, unmodified) on a white disc. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- small PNG mark */}
            <img className="logo-mark" src="/brand/clc-avatar.png" alt="" width={36} height={36} aria-hidden="true" />
            <span className="brandsep" aria-hidden="true" />
            <div className="app-name">
              Pod Booker
              <small>
                {/* Connection: the word alone, in its color. */}
                <span
                  className={live ? "conn-live" : conn === "connecting" ? "conn-wait" : "conn-down"}
                  title={live ? "Changes appear instantly" : conn === "connecting" ? "Connecting to live updates…" : "Live connection lost; refreshing every 15 seconds"}
                >
                  {live ? "Live" : conn === "connecting" ? "Connecting" : "Reconnecting"}
                </span>
                {envTag && (
                  <span className={`env env-${envTag.toLowerCase()}`} title={envTitle}>
                    {envTag}
                  </span>
                )}
              </small>
            </div>
            <div className="top-r">
              {!isStaff && (
                <span className="role-pill" title={`You're signed in as ${profile.role === "student" ? "a student" : "an instructor"}`}>
                  {profile.role === "student" ? "Student" : "Instructor"}
                </span>
              )}
              {isStaff && (
                <Link href="/staff" className="staff-link">
                  Staff<span className="sl-long">&nbsp;tools</span>
                </Link>
              )}
              <button
                className="icon-btn"
                onClick={() => {
                  setNoticesOpen(true);
                  markAllRead();
                }}
                aria-label={unread ? `Notices (${unread} new)` : "Notices"}
                title="Notices"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9" />
                  <path d="M10 19a2 2 0 0 0 4 0" />
                </svg>
                {unread > 0 && <span className="badge">{unread}</span>}
              </button>
              <button className="icon-btn" onClick={() => setMineOpen(true)} aria-label={`My bookings (${mineCount} upcoming)`} title="My bookings">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="4" y="5" width="16" height="15" rx="3" />
                  <path d="M8 3v4M16 3v4M4 10h16" />
                  <path d="m9.5 15 2 2 3.5-4" />
                </svg>
                {mineCount > 0 && <span className="badge">{mineCount}</span>}
              </button>
              <div className="icon-btn">
                <UserButton />
              </div>
            </div>
          </header>
          <div className="day">
            <button className="icon-btn" onClick={() => setDay((d) => stepOpenDay(d, -1))} aria-label="Previous day">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
            </button>
            <h1 aria-live="polite">
              {formatDay(day)}
            </h1>
            <button className="icon-btn" onClick={() => setDay((d) => stepOpenDay(d, 1))} aria-label="Next day">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>
            <button className="today-btn" onClick={() => setDay(today)} aria-current={isToday ? "date" : undefined}>
              Today
            </button>
            <span className="rulestxt">{rules} Open Monday–Friday, 8:30 AM–5:00 PM.</span>
          </div>
        </div>

        {(error || note || staffOnly || dayOver || qrBlocked) && (
          <div className="notes">
            {qrBlocked && (
              <div className="note warn qr-note" role="status">
                <span>
                  <b>{qrBlocked.name}</b> is for {bookableText(qrBlocked).toLowerCase().replace("anyone can book", "everyone")}. You can book:
                </span>
                <span className="qr-links">
                  {columns.map((c, i) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setQrDismissed(true);
                        go(i);
                        highlight(c.id);
                      }}
                    >
                      {c.name}
                    </button>
                  ))}
                </span>
              </div>
            )}
            {error && <p className="note err">Couldn’t load bookings: {error}</p>}
            {note && !isClosed && (
              <p className="note"><span><b>{note}:</b> the pods are open for study. Book as usual.</span></p>
            )}
            {staffOnly && !isClosed && (
              <p className="note warn">
                <span><b>{staffOnly}:</b> {isStaff ? "students and instructors can’t book today; staff and classes can." : "no reservations today."}</span>
              </p>
            )}
            {dayOver && (
              <p className="note">
                <span><b>Closed for today.</b> No more bookings are available.</span>
                <button className="note-btn" onClick={() => setDay(nextOpenDay(stepOpenDay(day, 1)))}>
                  {formatShortDay(nextOpenDay(stepOpenDay(day, 1)))} →
                </button>
              </p>
            )}
          </div>
        )}

        {isClosed ? (
          <div className="closed">
            <h3>{isToday ? "Closed today" : "Closed this day"}{closedLabel && `: ${closedLabel}`}</h3>
            <p>{closedLabel ? "No bookings on this day." : "Open Monday–Friday, 8:30 AM–5:00 PM."}</p>
            <button onClick={() => setDay(nextOpenDay(day))}>Go to {formatDay(nextOpenDay(day))}</button>
          </div>
        ) : (
          <>
            {/* Phones and tablets: one space at a time */}
            <main className="track" ref={trackRef} onScroll={() => requestAnimationFrame(placeLens)} aria-label="Spaces" style={{ opacity: loading ? 0.7 : 1 }}>
              {info.map((it, i) => (
                <article key={it.space.id} className="card glass reeded" aria-label={it.space.name}>
                  <div className="card-h">
                    <div>
                      <h2>
                        <button onClick={() => setPhotoSpace(it.space)} title="Show photo">{it.space.name}</button>
                      </h2>
                      <div className="meta">
                        {it.space.capacity} seats{isStaff && !it.space.bookable_by.includes("student") ? ` · ${bookableText(it.space)}` : ""}
                      </div>
                      {isStaff && inHours && (
                        <button className="walkin" onClick={() => setSelection({ type: "walkin", space: it.space })}>+ Walk-in now</button>
                      )}
                    </div>
                    <StatePill ring={it.ring} />
                  </div>
                  <Lane
                    info={it}
                    nowM={nowM}
                    showNow={inHours}
                    H={tlH}
                    expanded={expanded}
                    onToggleEarlier={() => setExpanded((e) => !e)}
                    measureRef={i === 0 ? measureTl : undefined}
                    noBookReason={noBookReason}
                    isStaff={isStaff}
                    onFree={(blk, startMin) => openFree(it.space, blk, startMin)}
                    onSlot={(slot) => openBooking(it.space, slot)}
                    onPast={onPast}
                  />
                  {legend(false)}
                </article>
              ))}
            </main>

            <nav className="dock" aria-label="Spaces, free right now">
              <div className="pill glass" ref={pillRef}>
                <div className="lens" ref={lensRef} />
                {info.map((it, i) => (
                  <button
                    key={it.space.id}
                    className="sw"
                    onClick={() => go(i)}
                    aria-label={`${it.space.name}: ${it.ring.sentence}${it.ring.mine ? ", you have a booking here" : ""}`}
                    aria-current={i === active ? "true" : undefined}
                  >
                    <AvailabilityRing
                      name={shortName(it.space)}
                      tone={it.ring.tone}
                      minutes={it.ring.minutes}
                      innerText={it.ring.innerText}
                      mine={it.ring.mine}
                      size={info.length > 4 ? 46 : 54}
                    />
                  </button>
                ))}
              </div>
            </nav>

            {/* Desktop: every space side by side */}
            <section className="desk glass reeded" aria-label="All spaces" style={{ "--cols": info.length, opacity: loading ? 0.7 : 1 } as React.CSSProperties}>
              <div className="dgrid">
                <div />
                {info.map((it) => (
                  <div key={it.space.id} className={`dhead${flash === it.space.id ? " flash" : ""}`}>
                    <div className="kk">
                      <span>{it.space.capacity} seats</span>
                      <span>{bookableText(it.space).replace("Instructors and staff", "Instr. + staff").replace("Anyone can book", "Everyone")}</span>
                    </div>
                    <div className="row">
                      <button className="n" onClick={() => setPhotoSpace(it.space)} title="Show photo">{it.space.name}</button>
                      <span role="img" aria-label={`${it.space.name}: ${it.ring.sentence}`}>
                        <AvailabilityRing tone={it.ring.tone} minutes={it.ring.minutes} innerText={it.ring.innerText} mine={it.ring.mine} size={44} />
                      </span>
                    </div>
                    <StatePill ring={it.ring} small />
                    {isStaff && inHours && (
                      <button className="walkin" onClick={() => setSelection({ type: "walkin", space: it.space })}>+ Walk-in now</button>
                    )}
                  </div>
                ))}
              </div>
              <div className="dgrid-body" ref={measureGrid}>
                <DeskGrid info={info} H={gridH} nowM={nowM} showNow={inHours} isStaff={isStaff} noBookReason={noBookReason} onFree={openFree} onSlot={openBooking} onPast={onPast} />
              </div>
              {legend(true)}
            </section>
          </>
        )}
      </div>

      {/* Dialogs live outside .pb so its layout rules don't touch them. */}
      {mineOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center" onClick={() => setMineOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="My bookings" className="pb-sheet m-3 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-[28px] p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="pb-title">My bookings</h3>
              <button onClick={() => setMineOpen(false)} className="h-11 w-11 text-zinc-500 hover:text-zinc-800" aria-label="Close">✕</button>
            </div>
            <MyBookings
              profile={profile}
              spaces={spaces}
              supabase={supabase}
              ready={ready}
              refreshKey={refreshKey}
              alwaysOpen
              onCount={setMineCount}
              onView={(d) => {
                setMineOpen(false);
                setDay(d);
              }}
              onChanged={() => load(day)}
            />
          </div>
        </div>
      ) : (
        // Mounted but hidden so the header badge knows how many upcoming bookings there are.
        <div hidden>
          <MyBookings profile={profile} spaces={spaces} supabase={supabase} ready={ready} refreshKey={refreshKey} countOnly onCount={setMineCount} onView={setDay} onChanged={() => load(day)} />
        </div>
      )}

      {noticesOpen && (
        <NoticesSheet
          notices={notices}
          onClose={() => setNoticesOpen(false)}
          onView={viewBooking}
          onCancelBooking={async (id, kind) => {
            const reason = kind === "moved" ? "Didn't want the new time" : "Didn't need the booking staff made";
            const { error } = await supabase.rpc("cancel_booking", { p_id: id, p_reason: reason });
            if (error) return error.message;
            load(day);
            return null;
          }}
        />
      )}

      {toast &&
        (toast.notice ? (
          <button
            className="pb-toast pb-toast-tap"
            role="status"
            onClick={() => {
              setToast(null);
              setNoticesOpen(true);
              markAllRead();
            }}
          >
            {toast.text}
          </button>
        ) : (
          <div className="pb-toast" role="status">
            {toast.text}
          </div>
        ))}

      {photoSpace && <SpacePhotoDialog space={photoSpace} onClose={() => setPhotoSpace(null)} />}

      {selection && (
        <BookingPanel
          key={selectionKey(selection)}
          selection={selection}
          profile={profile}
          slots={slots}
          nowMs={now}
          spaces={spaces}
          supabase={supabase}
          onOpenMine={() => {
            setSelection(null);
            setMineOpen(true);
          }}
          demoUpcoming={
            demo
              ? demo.slots
                  .filter((x) => x.is_mine && x.kind === "reservation" && new Date(x.ends_at).getTime() > now)
                  .map(({ id, space_id, starts_at, ends_at }) => ({ id, space_id, starts_at, ends_at }))
              : undefined
          }
          onClose={() => setSelection(null)}
          onChanged={() => {
            setSelection(null);
            load(day);
          }}
        />
      )}
    </>
  );
}

function kindIsPersonal(s: Slot) {
  return s.kind === "reservation" || s.kind === "walkin";
}

function StatePill({ ring, small }: { ring: { tone: RingTone; short: string; sentence: string }; small?: boolean }) {
  return (
    <div className={`state${ring.tone === "busy" ? " busy" : ring.tone === "none" ? " none" : ""}`} title={ring.sentence}>
      {ring.tone === "busy" ? <IconClock /> : ring.tone === "free" ? <IconCheck /> : null}
      <span>{small ? ring.short : ring.sentence}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phone: one space's proportional timeline

function Lane({
  info,
  nowM,
  showNow,
  H,
  expanded,
  onToggleEarlier,
  measureRef,
  noBookReason,
  isStaff,
  onFree,
  onSlot,
  onPast,
}: {
  info: { space: Space; blocks: Block[] };
  nowM: number;
  showNow: boolean;
  H: number;
  expanded: boolean;
  onToggleEarlier: () => void;
  measureRef?: (el: HTMLDivElement | null) => void;
  noBookReason: (b: Block) => string | null;
  isStaff: boolean;
  onFree: (b: Block, startMin?: number) => void;
  onSlot: (s: Slot) => void;
  onPast: () => void;
}) {
  const L = H > 0 ? laneLayout(info.blocks, nowM, H, expanded) : null;
  const withRow = L && (L.mode === "folded" || L.mode === "expanded");
  const pastCount = info.blocks.filter((b) => b.k !== "free" && b.a < nowM).length;

  const gut: React.ReactNode[] = [];
  const lines: React.ReactNode[] = [];
  let yNow = 0;
  if (L) {
    yNow = L.Y(nowM);
    let lastY = -99;
    for (let m = 540; m <= CLOSE; m += 60) {
      if (m <= L.from) continue;
      const y = L.Y(m);
      if (m < CLOSE) lines.push(<div key={`l${m}`} className="hl" style={{ top: y }} />);
      // 5:00 sits on the lane's bottom edge; nudge its label up so it isn't clipped.
      if ((!showNow || Math.abs(y - yNow) > 16) && y - lastY > 18 && (y < L.laneH - 6 || m === CLOSE)) {
        gut.push(<span key={`g${m}`} style={{ top: Math.min(y, L.laneH - 5) }}>{clock(m).replace(":00", "")}</span>);
        lastY = y;
      }
    }
    if (showNow) gut.push(<span key="now" className="nowt" style={{ top: Math.max(9, yNow) }}>{clock(Math.floor(nowM))}</span>);
  }

  return (
    <div className="tl" ref={measureRef}>
      {withRow && (
        <button className="earlier" aria-expanded={expanded} onClick={onToggleEarlier}>
          <b>Earlier</b> {clock(OPEN)}–{clock(Math.floor(nowM))} · {pastCount ? `${pastCount} booking${pastCount > 1 ? "s" : ""}` : "no bookings"}
          <IconChevron />
        </button>
      )}
      <div className={`tlb${L?.scroll ? " scroll" : ""}`}>
        <div className="gut" aria-hidden="true" style={L?.scroll ? { height: L.laneH } : undefined}>{gut}</div>
        <div className="lane" style={L?.scroll ? { height: L.laneH, flex: "1 0 auto" } : undefined}>
          {L && (L.mode === "expanded" || L.mode === "capped") && <div className="veil" style={{ height: yNow }} />}
          {lines}
          {L?.list.map((blk, i) => (
            <LaneBlock key={i} blk={blk} nowM={nowM} isStaff={isStaff} noBookReason={noBookReason} onFree={onFree} onSlot={onSlot} onPast={onPast} space={info.space} />
          ))}
          {L && showNow && <div className="now" style={{ top: yNow - 1 }} />}
        </div>
      </div>
    </div>
  );
}

function LaneBlock({
  blk,
  nowM,
  isStaff,
  noBookReason,
  onFree,
  onSlot,
  onPast,
  space,
}: {
  blk: Block;
  nowM: number;
  isStaff: boolean;
  noBookReason: (b: Block) => string | null;
  onFree: (b: Block, startMin?: number) => void;
  onSlot: (s: Slot) => void;
  onPast: () => void;
  space: Space;
}) {
  const h = blk.h ?? 0;
  const xs = h < 44 ? " xs" : "";
  const style = { top: (blk.y ?? 0) + 2, height: Math.max(0, h - 4) };
  if (blk.split) return <div className={`blk ${blk.k} past`} style={style} aria-hidden="true" />;
  if (blk.k === "free") {
    if (blk.past)
      return <button className="blk free past" style={style} onClick={onPast} aria-label={`${range(blk.a, blk.b)}, already past`} />;
    const why = noBookReason(blk);
    const label = blk.now ? "Free now" : "Free";
    const sub = blk.now ? `until ${formatClock(blk.b)}` : range(blk.a, blk.b);
    if (why)
      return (
        <div className={`blk free nobook${xs}`} style={style}>
          <span className="t"><span>{label}</span></span>
          <span className="s">{why === "Past" ? sub : `${sub} · ${why}`}</span>
        </div>
      );
    // Tap position = start time: tapping inside a free stretch preselects that half hour
    // (quarter hour for staff), so booking is two taps (time, then Book). The "+ Book"
    // pill and keyboard activation preselect the earliest start.
    const step = isStaff ? 15 : 30;
    const dur = blk.b - blk.a;
    const perHalf = (h / dur) * 30;
    const ticks: number[] = [];
    if (perHalf >= 18) for (let m = Math.ceil((blk.a + 1) / 30) * 30; m < blk.b; m += 30) ticks.push(m);
    const tall = h >= 90;
    return (
      <button
        className={`blk free${xs}`}
        style={style}
        onClick={(e) => {
          if (e.detail === 0 || (e.target as Element).closest(".book")) return onFree(blk);
          const r = e.currentTarget.getBoundingClientRect();
          const m = blk.a + ((e.clientY - r.top) / r.height) * dur;
          onFree(blk, Math.floor(m / step) * step);
        }}
        aria-label={`Book ${space.name}, free ${range(blk.a, blk.b)}`}
      >
        {ticks.map((m) => (
          <i key={m} className={m % 60 ? "tick" : "tick hr"} style={{ top: ((m - blk.a) / dur) * (h - 4) }} aria-hidden="true" />
        ))}
        <span className="t"><span>{label}</span></span>
        <span className="s">{sub}</span>
        {tall && <span className="hint">Tap a time to book</span>}
        <span className="book" aria-hidden="true"><IconPlus />Book</span>
      </button>
    );
  }
  const slot = blk.slot!;
  const { title, sub } = slotText(slot, isStaff);
  const inProgress = blk.a <= nowM && nowM < blk.b && !blk.past;
  return (
    <button className={`blk ${blk.k}${xs}${blk.past ? " past" : ""}`} style={style} onClick={() => onSlot(slot)}>
      <span className="t">
        <KindIcon k={blk.k} />
        <span>{title}</span>
      </span>
      <span className="s">{inProgress ? `Now · until ${formatClock(blk.b)}` : sub}</span>
    </button>
  );
}

/** Title + second line for a booking; staff also see who it's for. */
function slotText(slot: Slot, isStaff: boolean) {
  const start = new Date(slot.starts_at), end = new Date(slot.ends_at);
  const when = `${clock(minutesOfDate(start))}–${formatClock(minutesOfDate(end))}`;
  if (slot.kind === "class" || slot.kind === "recurring") {
    const m = slot.title?.match(/^(.*?) \((.*)\)$/);
    return m ? { title: m[1], sub: `${m[2]} · ${when}` } : { title: slot.title ?? "Class", sub: when };
  }
  if (slot.is_mine) return { title: "Your booking", sub: when };
  if (isStaff) {
    const who = slot.booked_for?.display_name || slot.booked_for?.email || (slot.kind === "walkin" ? slot.title || "Walk-in" : null);
    return { title: who ?? "Booked", sub: `${slot.kind === "walkin" ? "Walk-in · " : ""}${when}` };
  }
  return { title: "Booked", sub: when };
}

const minutesOfDate = (d: Date) => Math.round(minutesOf(d));

// ---------------------------------------------------------------------------
// Desktop: shared time grid, one column per space

function DeskGrid({
  info,
  H: areaH,
  nowM,
  showNow,
  isStaff,
  noBookReason,
  onFree,
  onSlot,
  onPast,
}: {
  info: { space: Space; blocks: Block[] }[];
  H: number;
  nowM: number;
  showNow: boolean;
  isStaff: boolean;
  noBookReason: (b: Block) => string | null;
  onFree: (space: Space, b: Block, startMin?: number) => void;
  onSlot: (space: Space, s: Slot) => void;
  onPast: () => void;
}) {
  if (!areaH) return null;
  const rows = (CLOSE - OPEN) / 30;
  const PX = Math.max(18, Math.floor(areaH / rows));
  const Y = (m: number) => ((m - OPEN) / 30) * PX;
  const H = Y(CLOSE);
  const axis: React.ReactNode[] = [];
  for (let m = 540; m <= CLOSE; m += 60)
    if (!showNow || Math.abs(Y(m) - Y(nowM)) > 14) axis.push(<span key={m} style={{ top: Y(m) }}>{clock(m)}</span>);

  return (
    <div className="dgrid" style={{ overflowY: H > areaH ? "auto" : undefined, maxHeight: areaH }}>
      <div className="axis" style={{ height: H }}>
        {axis}
        {showNow && <span className="nowtag" style={{ top: Y(nowM) }}>{clock(Math.floor(nowM))}</span>}
      </div>
      {info.map(({ space, blocks }) => {
        const lines: React.ReactNode[] = [];
        for (let m = OPEN + 30; m < CLOSE; m += 30) lines.push(<i key={m} className={`dl${m % 60 ? " half" : ""}`} style={{ top: Y(m) }} />);
        const cells: React.ReactNode[] = [];
        for (const blk of blocks) {
          if (blk.k !== "free" || blk.past || noBookReason(blk)) continue;
          // Clickable half hours inside the free stretch (staff can fine-tune to quarter hours in the sheet).
          const starts: number[] = [];
          for (let m = Math.ceil(blk.a / 30) * 30; m + 30 <= blk.b; m += 30) starts.push(m);
          for (const m of starts)
            cells.push(
              <button key={`f${m}`} className="slot" style={{ top: Y(m) + 2, height: PX - 4 }} onClick={() => onFree(space, blk, m)} aria-label={`Book ${space.name} at ${formatClock(m)}`}>
                + {clock(m)}
              </button>,
            );
        }
        const evs = blocks
          .filter((b) => b.k !== "free" && b.slot)
          .map((b) => {
            const slot = b.slot!;
            const top = Y(minutesClamped(slot.starts_at));
            const h = Y(minutesClamped(slot.ends_at)) - top - 4;
            const { title } = slotText(slot, isStaff);
            const when = `${clock(minutesClamped(slot.starts_at))}–${formatClock(minutesClamped(slot.ends_at))}`;
            return (
              <button key={slot.id} className={`ev ${b.k}${b.past ? " past" : ""}${h < 40 ? " short" : ""}`} style={{ top: top + 2, height: h }} onClick={() => onSlot(space, slot)}>
                <span className="nm"><KindIcon k={b.k} /><em>{title}</em></span>
                <span className="r">{when}</span>
              </button>
            );
          });
        return (
          <div key={space.id} className="col" style={{ height: H }}>
            {nowM > OPEN && <button className="pastzone" style={{ height: Y(nowM) }} onClick={onPast} aria-label="Earlier today, already past" tabIndex={-1} />}
            {lines}
            {cells}
            {evs}
            {showNow && <i className="nowline" style={{ top: Y(nowM) - 1 }} />}
          </div>
        );
      })}
    </div>
  );
}

function minutesClamped(iso: string) {
  return Math.min(CLOSE, Math.max(OPEN, minutesOfDate(new Date(iso))));
}

function selectionKey(s: Selection) {
  if (s.type === "existing") return `e-${s.slot.id}`;
  if (s.type === "walkin") return `w-${s.space.id}`;
  return `n-${s.space.id}-${s.day}-${s.a}-${s.startMin ?? ""}`;
}

// ---------------------------------------------------------------------------
// Icons

function KindIcon({ k }: { k: Block["k"] }) {
  if (k === "mine")
    return <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z" /></svg>;
  if (k === "class")
    return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M2 3.5h4.5a1.5 1.5 0 011.5 1.5v8a1.5 1.5 0 00-1.5-1.5H2zM14 3.5H9.5A1.5 1.5 0 008 5v8a1.5 1.5 0 011.5-1.5H14z" /></svg>;
  if (k === "session")
    return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4" /><path d="M3 12V10a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 12v2a4 4 0 0 1-4 4H3" /></svg>;
  return <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>;
}
const IconPlus = () => <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;
const IconCheck = () => <svg width="14" height="14" viewBox="-6 -6 12 12" aria-hidden="true"><path d="M-4.2 0.2 L-1.4 3 L4.4 -3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const IconClock = () => <svg width="14" height="14" viewBox="-6 -6 12 12" aria-hidden="true"><circle r="4.6" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M0 -2.6 V0.3 L2 1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const IconChevron = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
