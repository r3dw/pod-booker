"use client";

// Staff tools in the v2 look ("Glass Tabs", design/explore5/01-glass-tabs.html): a floating glass
// tab bar with a sliding highlight above one reeded-glass panel. Styles: staff.css (scoped .pbs).
// All writes go through the same checked database functions as before.
import Link from "next/link";
import type React from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ImportTab } from "@/components/import-tab";
import { moveText } from "@/components/booking-panel";
import { useSupabase } from "@/lib/supabase-browser";
import {
  CLOSE,
  OPEN,
  addDays,
  dayOf,
  firstOpenDay,
  formatClock,
  formatDay,
  formatRange,
  isoWeekday,
  todayChicago,
} from "@/lib/time";
import type { Kind, Profile, Role, Space } from "@/lib/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const TABS = [
  { id: "add", label: "Add class or session", icon: "add" },
  { id: "classes", label: "Classes & sessions", icon: "list" },
  { id: "import", label: "Import from Registrar", icon: "file" },
  { id: "people", label: "People and roles", icon: "people" },
  { id: "history", label: "History", icon: "history" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function StaffTools({ me, spaces, initialTab }: { me: Profile; spaces: Space[]; initialTab?: string }) {
  const { supabase, ready } = useSupabase();
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initialTab) ? (initialTab as Tab) : "add");
  const [counts, setCounts] = useState<{ classes?: number; people?: number; overrides?: number }>({});

  function choose(t: Tab) {
    setTab(t);
    // Keep the tab in the URL so reloads and shared links open the same tab.
    window.history.replaceState(null, "", `/staff?tab=${t}`);
  }

  // Counts for the tab badges.
  const loadCounts = useCallback(async () => {
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [series, people, overrides] = await Promise.all([
      supabase.from("bookings").select("series_id").not("series_id", "is", null).eq("status", "active").gte("ends_at", new Date().toISOString()),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("booking_changes").select("id", { count: "exact", head: true }).eq("action", "override").gte("changed_at", weekAgo),
    ]);
    setCounts({
      classes: series.data ? new Set((series.data as { series_id: string }[]).map((r) => r.series_id)).size : undefined,
      people: people.count ?? undefined,
      overrides: overrides.count ?? undefined,
    });
  }, [supabase]);
  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching external data
    loadCounts();
  }, [ready, loadCounts, tab]);

  // The sliding highlight under the active tab.
  const barRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const bar = barRef.current, lens = lensRef.current;
      const el = bar?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
      if (!bar || !lens || !el) return;
      lens.style.width = `${el.offsetWidth}px`;
      lens.style.transform = `translateX(${el.offsetLeft - 6}px)`;
      el.scrollIntoView({ block: "nearest", inline: "center" });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [tab, counts]);

  function onTabKey(e: React.KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length].id;
    choose(t);
    barRef.current?.querySelector<HTMLElement>(`[data-tab="${t}"]`)?.focus();
  }

  const badge = (id: Tab) => (id === "classes" ? counts.classes : id === "people" ? counts.people : id === "history" ? counts.overrides || undefined : undefined);

  return (
    <>
      <div className="tabwrap">
        <div className="tabscroll">
          <div className="tabbar glass" role="tablist" aria-label="Staff tools" ref={barRef} onKeyDown={onTabKey}>
            <span className="lens" ref={lensRef} aria-hidden="true" />
            {TABS.map((t) => (
              <button
                key={t.id}
                data-tab={t.id}
                className="tab"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="staff-panel"
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => choose(t.id)}
              >
                <TabIcon name={t.icon} />
                {t.label}
                {badge(t.id) !== undefined && (
                  <span className="cnt" title={t.id === "history" ? "Overrides this week" : undefined}>
                    {badge(t.id)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="panelwrap">
        <section className="panel glass reeded" role="tabpanel" id="staff-panel" aria-labelledby={`tab-${tab}`}>
          {tab === "add" && <SeriesForm spaces={spaces} onAdded={loadCounts} />}
          {tab === "classes" && <SeriesList spaces={spaces} onAdd={() => choose("add")} />}
          {tab === "import" && <ImportTab spaces={spaces} />}
          {tab === "people" && <People me={me} />}
          {tab === "history" && <History spaces={spaces} />}
        </section>
      </div>
    </>
  );
}

function ToolHead({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="tool-h">
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {right}
    </div>
  );
}

function Alert({ kind, children }: { kind: "err" | "ok"; children: React.ReactNode }) {
  return kind === "err" ? (
    <div role="alert" className="alert conf">{children}</div>
  ) : (
    <div role="status" className="alert ok">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
      <div>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add a class or recurring session (expands to one booking per date)

// Staff can use quarter hours.
const timeOptions: number[] = [];
for (let m = OPEN; m <= CLOSE; m += 15) timeOptions.push(m);
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function defaults(spaces: Space[]) {
  const start = firstOpenDay(todayChicago());
  return {
    spaceId: spaces.find((s) => s.kind === "room")?.id ?? spaces[0]?.id,
    kind: "class" as Kind,
    title: "",
    firstDay: start,
    lastDay: addDays(start, 7 * 10),
    weekdays: [isoWeekday(start)],
    startMin: 10 * 60,
    endMin: 11 * 60,
  };
}

/** How many dates the series covers (before closed days and conflicts are skipped). */
function countDates(first: string, last: string, weekdays: number[]) {
  if (!first || !last || last < first || !weekdays.length) return 0;
  let n = 0;
  for (let d = first, i = 0; d <= last && i < 400; d = addDays(d, 1), i++) if (weekdays.includes(isoWeekday(d))) n++;
  return n;
}

function SeriesForm({ spaces, onAdded }: { spaces: Space[]; onAdded: () => void }) {
  const { supabase } = useSupabase();
  const [form, setForm] = useState(() => defaults(spaces));
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  // Any edit clears the last outcome so stale messages don't linger.
  function edit<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setConflict(null);
    setError(null);
    setResult(null);
  }

  async function submit(skipConflicts: boolean) {
    setBusy(true);
    setError(null);
    setResult(null);
    const { data, error } = await supabase.rpc("create_series", {
      p_space_id: form.spaceId,
      p_kind: form.kind,
      p_title: form.title,
      p_first_day: form.firstDay,
      p_last_day: form.lastDay,
      p_weekdays: [...form.weekdays].sort(),
      p_start: toTime(form.startMin),
      p_end: toTime(form.endMin),
      p_skip_conflicts: skipConflicts,
    });
    setBusy(false);
    if (error) {
      if (error.code === "23P01" && error.message.startsWith("Conflicts on: ")) {
        return setConflict(error.message.slice("Conflicts on: ".length));
      }
      return setError(error.message);
    }
    const r = data as { created: number; skipped: string[]; closed?: string[] };
    setConflict(null);
    setResult(
      `Added “${form.title.trim()}”: ${r.created} date${r.created === 1 ? "" : "s"}.` +
        (r.skipped.length ? ` Skipped (already booked): ${r.skipped.map(shortDay).join(", ")}.` : "") +
        (r.closed?.length ? ` Skipped closed days: ${r.closed.length}.` : ""),
    );
    setForm(defaults(spaces));
    onAdded();
  }

  const n = countDates(form.firstDay, form.lastDay, form.weekdays);
  const canSubmit = form.title.trim() && form.weekdays.length > 0 && form.endMin > form.startMin && form.lastDay >= form.firstDay;
  const space = spaces.find((s) => s.id === form.spaceId);
  const days = WEEKDAYS.filter((_, i) => form.weekdays.includes(i + 1));

  return (
    <>
      <ToolHead title="Add class or session">
        One booking per matching date. If any date is already booked, nothing is added until you choose to skip those dates.
        Closed days (holidays, breaks) are skipped.
      </ToolHead>
      <div className="surface form">
        <div className="fgrid">
          <div className="fld s2">
            <span className="lab" id="kind-lab">Type</span>
            <div className="seg" role="radiogroup" aria-labelledby="kind-lab">
              {(["class", "recurring"] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={form.kind === k} onClick={() => edit("kind", k)}>
                  {k === "class" ? "Class" : "Recurring session"}
                </button>
              ))}
            </div>
          </div>
          <label className="fld s2">
            <span className="lab">Space</span>
            <select className="inp" value={form.spaceId} onChange={(e) => edit("spaceId", Number(e.target.value))}>
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="fld s4">
            <span className="lab">Name (shown to everyone)</span>
            <input className="inp" value={form.title} onChange={(e) => edit("title", e.target.value)} placeholder="e.g. ARAB 10100 (Sec. 1, Lecture)" maxLength={120} />
          </label>
          <div className="fld s4">
            <span className="lab" id="days-lab">Repeats on</span>
            <div className="days" role="group" aria-labelledby="days-lab">
              {WEEKDAYS.map((d, i) => {
                const wd = i + 1;
                const on = form.weekdays.includes(wd);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => edit("weekdays", on ? form.weekdays.filter((x) => x !== wd) : [...form.weekdays, wd])}>
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="fld">
            <span className="lab">Starts</span>
            <select className="inp" value={form.startMin} onChange={(e) => edit("startMin", Number(e.target.value))}>
              {timeOptions.slice(0, -1).map((m) => (
                <option key={m} value={m}>
                  {formatClock(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="fld">
            <span className="lab">Ends</span>
            <select className="inp" value={form.endMin} onChange={(e) => edit("endMin", Number(e.target.value))}>
              {timeOptions.slice(1).map((m) => (
                <option key={m} value={m} disabled={m <= form.startMin}>
                  {formatClock(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="fld dt">
            <span className="lab">First date</span>
            <input type="date" className="inp" value={form.firstDay} onChange={(e) => edit("firstDay", e.target.value)} />
          </label>
          <label className="fld dt">
            <span className="lab">Last date</span>
            <input type="date" className="inp" value={form.lastDay} onChange={(e) => edit("lastDay", e.target.value)} />
          </label>
        </div>

        <div className="fsum">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>
          <span>
            {n ? (
              <>
                <b>{n} date{n === 1 ? "" : "s"}</b>: every {days.join(", ") || "…"}, {formatClock(form.startMin)}–{formatClock(form.endMin)}, in {space?.name ?? "…"}, from{" "}
                {shortDay(form.firstDay)} to {shortDay(form.lastDay)}.
              </>
            ) : (
              "Pick at least one weekday and a date range."
            )}
          </span>
        </div>

        {conflict && (
          <div role="alert" className="alert conf">
            <h3>Some dates are already booked</h3>
            <ul>
              {conflict.split(", ").map((d) => (
                <li key={d}>
                  <b>{shortDay(d)}</b>
                </li>
              ))}
            </ul>
            <p style={{ margin: 0 }}>Nothing has been added yet. Add the other dates and skip these, or go back and change the details.</p>
            <div className="factions">
              <button className="btn-s" disabled={busy} onClick={() => setConflict(null)}>
                Back to editing
              </button>
              <button className="btn-p" disabled={busy} onClick={() => submit(true)}>
                {busy ? "Adding…" : "Add the other dates"}
              </button>
            </div>
          </div>
        )}
        {error && <Alert kind="err">{error}</Alert>}
        {result && <Alert kind="ok">{result}</Alert>}

        {!conflict && (
          <div className="factions">
            <button className="btn-p" disabled={busy || !canSubmit} onClick={() => submit(false)}>
              {busy ? "Adding…" : n ? `Add ${n} date${n === 1 ? "" : "s"}` : "Add"}
            </button>
            {!form.title.trim() && <span className="hint">Give it a name first.</span>}
          </div>
        )}
      </div>
    </>
  );
}

function shortDay(day: string) {
  return formatDay(day).replace(/^(\w+), /, (_, w: string) => `${w.slice(0, 3)} `);
}

// ---------------------------------------------------------------------------
// Upcoming series (overview; cancelling happens from the calendar)

type SeriesRow = { series_id: string; title: string | null; kind: Kind; space_id: number; starts_at: string; ends_at: string };
type SeriesSummary = { id: string; title: string; kind: Kind; space: string; next: SeriesRow; count: number; days: string; last: string };

function SeriesList({ spaces, onAdd }: { spaces: Space[]; onAdd: () => void }) {
  const { supabase, ready } = useSupabase();
  const [series, setSeries] = useState<SeriesSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("bookings")
      .select("series_id, title, kind, space_id, starts_at, ends_at")
      .not("series_id", "is", null)
      .eq("status", "active")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at");
    if (error) return setError(error.message);
    const groups = new Map<string, SeriesRow[]>();
    for (const r of data as SeriesRow[]) groups.set(r.series_id, [...(groups.get(r.series_id) ?? []), r]);
    setSeries(
      [...groups.entries()].map(([id, rows]) => ({
        id,
        title: rows[0].title ?? "Untitled",
        kind: rows[0].kind,
        space: spaces.find((s) => s.id === rows[0].space_id)?.name ?? "?",
        next: rows[0],
        count: rows.length,
        days: [...new Set(rows.map((r) => isoWeekday(dayOf(new Date(r.starts_at)))))]
          .sort()
          .map((n) => WEEKDAYS[n - 1])
          .join(", "),
        last: dayOf(new Date(rows[rows.length - 1].starts_at)),
      })),
    );
    setError(null);
  }, [supabase, spaces]);

  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching external data
    load();
  }, [ready, load]);

  return (
    <>
      <ToolHead title="Classes & sessions">
        Every class and recurring session that still has dates ahead. To cancel, open a date on the calendar and choose “Cancel this
        date” or “Cancel this and later dates” (a reason is required).
      </ToolHead>
      {error && <Alert kind="err">{error}</Alert>}
      {series === null ? (
        <div className="surface empty">Loading…</div>
      ) : series.length === 0 ? (
        <div className="surface empty">No classes or sessions with dates ahead.</div>
      ) : (
        <div className="surface">
          <ul className="list">
            {series.map((s) => {
              const nextDay = dayOf(new Date(s.next.starts_at));
              const k = s.kind === "class" ? "class" : "session";
              return (
                <li key={s.id} className={`srow ${k}`}>
                  <span className="kic" aria-hidden="true">
                    <KindIcon k={k} />
                  </span>
                  <div>
                    <div className="st">
                      {s.title} <span className={`badge-x ${k}`}>{k === "class" ? "Class" : "Session"}</span>
                    </div>
                    <div className="sd">
                      {s.space} · {s.days} · {formatRange(s.next.starts_at, s.next.ends_at)}
                    </div>
                  </div>
                  <div className="snext">
                    <b>Next {shortDay(nextDay)}</b>
                    {s.count} left · until {shortDay(s.last)}
                  </div>
                  <Link className="btn-s" href={`/?day=${nextDay}`}>
                    View
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="listfoot">
        <span>{series ? `${series.length} series · past-only series drop off this list` : ""}</span>
        <button className="btn-g" onClick={onAdd}>
          + Add class or session
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// History: cancellations and overrides (booking_changes, staff-only)

type PersonRef = { email: string; display_name: string | null } | null;
type ChangeRow = {
  id: number;
  action: "cancel" | "override" | "move";
  reason: string | null;
  details: string[] | { from: { space: string; starts_at: string; ends_at: string }; to: { space: string; starts_at: string; ends_at: string } } | null;
  changed_at: string;
  by: PersonRef;
  booking: { space_id: number; starts_at: string; ends_at: string; kind: Kind; title: string | null; for: PersonRef } | null;
};
const HISTORY_DAYS = 30;
const who = (p: PersonRef) => (p ? p.display_name || p.email : null);

function History({ spaces }: { spaces: Space[] }) {
  const { supabase, ready } = useSupabase();
  const [rows, setRows] = useState<ChangeRow[] | null>(null);
  const [filter, setFilter] = useState<"all" | "cancel" | "override" | "move">("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
    const { data, error } = await supabase
      .from("booking_changes")
      .select(
        "id, action, reason, details, changed_at," +
          " by:profiles!booking_changes_changed_by_fkey(email, display_name)," +
          " booking:bookings(space_id, starts_at, ends_at, kind, title, for:profiles!bookings_booked_for_fkey(email, display_name))",
      )
      .gte("changed_at", since)
      .order("changed_at", { ascending: false })
      .limit(200);
    if (error) return setError(error.message);
    setRows(data as unknown as ChangeRow[]);
    setError(null);
  }, [supabase]);

  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching external data
    load();
  }, [ready, load]);

  const count = (f: "all" | "cancel" | "override" | "move") => rows?.filter((r) => f === "all" || r.action === f).length ?? 0;
  const shown = rows?.filter((r) => filter === "all" || r.action === filter) ?? [];
  return (
    <>
      <ToolHead
        title="History"
        right={
          <div className="seg" role="radiogroup" aria-label="Show">
            {(["all", "cancel", "move", "override"] as const).map((f) => (
              <button key={f} role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "cancel" ? "Cancellations" : f === "move" ? "Moves" : "Overrides"}
                <span className="n">{count(f)}</span>
              </button>
            ))}
          </div>
        }
      >
        Cancellations, moves and staff overrides from the last {HISTORY_DAYS} days: who did it, when, why, and which rules were set aside.
      </ToolHead>
      {error && <Alert kind="err">{error}</Alert>}
      {rows === null ? (
        <div className="surface empty">Loading…</div>
      ) : shown.length === 0 ? (
        <div className="surface empty">Nothing in the last {HISTORY_DAYS} days.</div>
      ) : (
        <div className="surface">
          <ul className="list">
            {shown.map((r) => {
              const b = r.booking;
              const space = b ? (spaces.find((s) => s.id === b.space_id)?.name ?? "?") : null;
              const what = b
                ? b.kind === "class" || b.kind === "recurring"
                  ? (b.title ?? "Class")
                  : `${who(b.for) ?? (b.kind === "walkin" ? "Walk-in" : "Booking")}${b.kind === "walkin" ? " (walk-in)" : ""}`
                : "Deleted booking";
              return (
                <li key={r.id} className="hrow">
                  <div>
                    <span className={`badge-x ${r.action === "cancel" ? "cancel" : r.action === "move" ? "new" : "override"}`}>
                      {r.action === "cancel" ? "Cancelled" : r.action === "override" ? "Override" : "Moved"}
                    </span>
                    <div className="hwhat">
                      {what} {space && <span>· {space}</span>}
                    </div>
                    {b && (
                      <div className="hwhen">
                        {shortDay(dayOf(new Date(b.starts_at)))} · {formatRange(b.starts_at, b.ends_at)}
                      </div>
                    )}
                  </div>
                  <div>
                    {r.reason ? <p className="reason">“{r.reason}”</p> : <p className="reason none">No reason given</p>}
                    {r.action === "move" && r.details && !Array.isArray(r.details) && <p className="hwhen" style={{ marginTop: 6 }}>{moveText(r.details)}</p>}
                    {r.action === "override" && Array.isArray(r.details) && r.details.length > 0 && (
                      <ul className="rules">
                        <span className="kk">Rule set aside</span>
                        {r.details.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="hby">
                    <span>
                      by <b>{who(r.by) ?? "?"}</b>
                    </span>
                    <span>{new Date(r.changed_at).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// People and roles

type PersonRow = { id: string; email: string; display_name: string | null; role: Role };

function initials(p: PersonRow) {
  const src = p.display_name || p.email.split("@")[0];
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function People({ me }: { me: Profile }) {
  const { supabase, ready } = useSupabase();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<PersonRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(
    async (term: string) => {
      let query = supabase.from("profiles").select("id, email, display_name, role").order("email").limit(50);
      const t = term.replace(/[,()%*\\]/g, " ").trim();
      if (t) query = query.or(`email.ilike.*${t}*,display_name.ilike.*${t}*`);
      const { data, error } = await query;
      if (error) return setError(error.message);
      setPeople(data as PersonRow[]);
      setError(null);
    },
    [supabase],
  );

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => load(q), 200);
    return () => clearTimeout(t);
  }, [ready, q, load]);

  async function setRole(p: PersonRow, role: Role) {
    setSavingId(p.id);
    const { error } = await supabase.rpc("set_user_role", { p_user_id: p.id, p_role: role });
    setSavingId(null);
    if (error) return setError(error.message);
    load(q);
  }

  const byRole = (r: Role) => people?.filter((p) => p.role === r).length ?? 0;
  return (
    <>
      <ToolHead title="People and roles">
        Everyone starts as a student after their first sign-in, and appears here once they have signed in. Only staff can change roles.
      </ToolHead>
      <div className="ptools">
        <label className="search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <span className="sr">Search people</span>
          <input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" />
        </label>
        {people && (
          <span className="rolecount">
            {byRole("student")} students · {byRole("instructor")} instructors · {byRole("staff")} staff
          </span>
        )}
      </div>
      {error && <Alert kind="err">{error}</Alert>}
      {people === null ? (
        <div className="surface empty">Loading…</div>
      ) : people.length === 0 ? (
        <div className="surface empty">No one found.</div>
      ) : (
        <div className="surface">
          <ul className="list">
            {people.map((p) => (
              <li key={p.id} className="prow">
                <span className={`pav ${p.role}`} aria-hidden="true">
                  {initials(p)}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="pn">
                    {p.display_name || p.email}
                    {p.id === me.id && <span className="you">You</span>}
                  </div>
                  {p.display_name && <div className="pe">{p.email}</div>}
                </div>
                <div className="rolebox">
                  <select
                    className="inp"
                    value={p.role}
                    disabled={savingId === p.id || p.id === me.id}
                    onChange={(e) => setRole(p, e.target.value as Role)}
                    aria-label={`Role for ${p.display_name || p.email}`}
                  >
                    <option value="student">Student</option>
                    <option value="instructor">Instructor</option>
                    <option value="staff">Staff</option>
                  </select>
                  {p.id === me.id && <span className="lockn">You can’t change your own role</span>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="rulenote">Students: 2 h per booking, 1 upcoming. Instructors: 3 h, 3 upcoming, and Room 208. Staff: no limits, all rooms, staff tools.</p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Icons

function KindIcon({ k }: { k: "class" | "session" }) {
  return k === "class" ? (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M2 3.5h4.5a1.5 1.5 0 011.5 1.5v8a1.5 1.5 0 00-1.5-1.5H2zM14 3.5H9.5A1.5 1.5 0 008 5v8a1.5 1.5 0 011.5-1.5H14z" /></svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 2l4 4-4 4" /><path d="M3 12V10a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 12v2a4 4 0 0 1-4 4H3" /></svg>
  );
}

function TabIcon({ name }: { name: (typeof TABS)[number]["icon"] }) {
  const p = { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "add") return <svg {...p}><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16M12 13v5M9.5 15.5h5" /></svg>;
  if (name === "list") return <svg {...p}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></svg>;
  if (name === "file") return <svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>;
  if (name === "people") return <svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></svg>;
  return <svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>;
}
