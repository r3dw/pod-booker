"use client";

import { useState } from "react";
import { parseCsv, parseRegistrarRows, type ImportRow } from "@/lib/registrar-import";
import { useSupabase } from "@/lib/supabase-browser";
import { formatClock, formatDay } from "@/lib/time";
import type { Space } from "@/lib/types";

const DAY_LETTERS = ["", "M", "T", "W", "R", "F"];
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const short = (day: string) => formatDay(day).replace(/^\w+, /, "").replace(/(\w{3})\w* /, "$1 ");

type Result = { ok: true; created: number; conflicts: string[]; closed: number; past: number } | { ok: false; error: string };

/** Staff: import classes from a Registrar (Astra) export (.xlsx or .csv). */
export function ImportTab({ spaces }: { spaces: Space[] }) {
  const { supabase } = useSupabase();
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<number, Result>>({});
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    setRows(null);
    setResults({});
    setError(null);
    if (!file) return;
    setFileName(file.name);
    try {
      let data: (string | number | boolean | Date | null)[][];
      if (/\.csv$/i.test(file.name)) {
        data = parseCsv(await file.text());
      } else {
        // Read in the browser; the file is never uploaded.
        const { readSheet } = await import("read-excel-file/browser");
        data = (await readSheet(file)) as unknown as typeof data;
      }
      const parsed = parseRegistrarRows(data, spaces);
      if (parsed.error) return setError(parsed.error);
      setRows(parsed.rows);
    } catch (e) {
      setError(`Couldn’t read that file: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const ready = rows?.filter((r) => r.problems.length === 0) ?? [];
  const done = Object.keys(results).length > 0;

  async function runImport() {
    setBusy(true);
    const next: Record<number, Result> = {};
    for (const r of ready) {
      const { data, error } = await supabase.rpc("create_series", {
        p_space_id: r.space!.id,
        p_kind: "class",
        p_title: r.title,
        p_first_day: r.firstDay,
        p_last_day: r.lastDay,
        p_weekdays: r.weekdays,
        p_start: toTime(r.startMin),
        p_end: toTime(r.endMin),
        p_skip_conflicts: true, // conflicting dates are listed below, never silently dropped
        p_skip_past: true, // meetings that already started this term are skipped
      });
      if (error) next[r.line] = { ok: false, error: error.message };
      else {
        const d = data as { created: number; skipped: string[]; closed: string[]; past: number };
        next[r.line] = { ok: true, created: d.created, conflicts: d.skipped, closed: d.closed.length, past: d.past };
      }
      setResults({ ...next });
    }
    setBusy(false);
  }

  const totalCreated = Object.values(results).reduce((n, r) => n + (r.ok ? r.created : 0), 0);

  const problems = rows ? rows.length - ready.length : 0;
  const fileInput = (
    <input
      type="file"
      accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
      className="sr"
      onChange={(e) => onFile(e.target.files?.[0])}
    />
  );

  return (
    <>
      <div className="tool-h">
        <div>
          <h2>Import from Registrar</h2>
          <p>
            Upload a Registrar class export (.xlsx or .csv). Each class becomes a series of bookings. Times are rounded out to the quarter
            hour; meetings that already started and closed days are skipped; any date that’s already booked is listed, not overwritten.
          </p>
        </div>
      </div>

      {!rows && (
        <div className="surface drop">
          <div className="ic" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 17v-6M9.5 13.5 12 11l2.5 2.5" /></svg>
          </div>
          <h3>Choose a Registrar export</h3>
          <p>The file is read in your browser and never uploaded. You’ll see a preview before anything is added.</p>
          <label className="btn-p" style={{ cursor: "pointer" }}>
            Choose file…
            {fileInput}
          </label>
          <div className="steps">
            <span>1 · Choose the file</span>
            <span>2 · Check the preview</span>
            <span>3 · Import</span>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="alert conf">
          {error}
        </div>
      )}

      {rows && (
        <>
          <div className="surface filebar">
            <span className="fileic" aria-hidden="true">{/\.csv$/i.test(fileName ?? "") ? "CSV" : "XLSX"}</span>
            <div>
              <div className="fn">{fileName}</div>
              <div className="fs">
                {ready.length} class{ready.length === 1 ? "" : "es"} ready
                {problems > 0 && <span className="warnc"> · {problems} with problems (won’t be imported)</span>}
              </div>
            </div>
            <div className="fbtns">
              <label className="btn-s" style={{ cursor: "pointer" }}>
                Choose another…
                {fileInput}
              </label>
              <button className="btn-p" disabled={busy || done || ready.length === 0} onClick={runImport}>
                {busy ? "Importing…" : done ? `Done: ${totalCreated} added` : `Import ${ready.length} class${ready.length === 1 ? "" : "es"}`}
              </button>
            </div>
          </div>
          <p className="swipe">Swipe the table sideways for the status →</p>
          <div className="tscroll surface">
            <table className="imp">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Space</th>
                  <th>Days</th>
                  <th>Time</th>
                  <th>Dates</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const res = results[r.line];
                  return (
                    <tr key={r.line} className={r.problems.length ? "bad" : ""}>
                      <td>
                        <div className="t1">{r.title || r.raw}</div>
                        <div className="t2">
                          Row {r.line}
                          {r.duplicates > 0 && ` · ${r.duplicates} duplicate row${r.duplicates === 1 ? "" : "s"} merged`}
                        </div>
                      </td>
                      <td>{r.space?.name ?? <span className="raw">{r.roomRaw}</span>}</td>
                      <td>{r.weekdays.map((d) => DAY_LETTERS[d]).join("")}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {r.problems.some((p) => p.includes("time")) ? (
                          r.timesRaw
                        ) : (
                          <>
                            {formatClock(r.startMin)}–{formatClock(r.endMin)}
                            {r.rounded && <div className="t2">from {r.timesRaw}</div>}
                          </>
                        )}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{r.firstDay && r.lastDay ? `${short(r.firstDay)} – ${short(r.lastDay)}` : "—"}</td>
                      <td>
                        {r.problems.length > 0 ? (
                          <div className="stat prob">
                            <span aria-hidden="true">⚠</span>
                            <span>{r.problems.join("; ")}</span>
                          </div>
                        ) : !res ? (
                          busy ? (
                            <div className="stat ready"><span className="spin" aria-hidden="true" />Waiting…</div>
                          ) : (
                            <div className="stat ready">Ready</div>
                          )
                        ) : res.ok ? (
                          <div>
                            <div className="stat added">✓ Added {res.created} date{res.created === 1 ? "" : "s"}</div>
                            {res.past > 0 && <div className="res-sub">{res.past} already past</div>}
                            {res.closed > 0 && <div className="res-sub">{res.closed} on closed days</div>}
                            {res.conflicts.length > 0 && <div className="res-sub conf">Already booked, skipped: {res.conflicts.map(short).join(", ")}</div>}
                          </div>
                        ) : (
                          <div className="stat prob">{res.error}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {done && !busy && (
            <div role="status" className="alert ok">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
              <div>
                Done: {totalCreated} booking{totalCreated === 1 ? "" : "s"} added. They’re on the calendar now and listed under Classes &amp; sessions.
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
