// Pure calendar math for the v2 day view: a space's day as blocks (free or booked),
// "free until / in use until" status, and the phone timeline's proportional layout.
// All times are minutes after midnight, Chicago time.
import { CLOSE, OPEN, dayOf, minutesOf } from "./time";
import type { Slot } from "./types";

export type BlockKind = "free" | "class" | "session" | "booked" | "mine";

export type Block = {
  a: number; // shown from
  b: number; // shown to
  k: BlockKind;
  slot?: Slot;
  past?: boolean;
  /** Free stretch that starts right now. */
  now?: boolean;
  /** Earlier part of a block that continues past "now" (drawn without a label). */
  split?: boolean;
  /** Free stretches: the whole window, before splitting at "now" (for start-time choices). */
  a0?: number;
  b0?: number;
  y?: number;
  h?: number;
};

export function kindOf(s: Slot): Exclude<BlockKind, "free"> {
  if (s.kind === "class") return "class";
  if (s.kind === "recurring") return "session";
  return s.is_mine ? "mine" : "booked";
}

/** "Now" for a day: the current minute today, opening for future days, closing for past days. */
export function nowFor(day: string, today: string, nowMs: number): number {
  if (day > today) return OPEN;
  if (day < today) return CLOSE;
  return Math.min(CLOSE, Math.max(OPEN, minutesOf(new Date(nowMs))));
}

type Entry = { start: number; end: number; slot: Slot };

/** This space's bookings on this day, clipped to open hours, in order. */
export function entriesFor(slots: Slot[], spaceId: number, day: string): Entry[] {
  return slots
    .filter((s) => s.space_id === spaceId && dayOf(new Date(s.starts_at)) === day)
    .map((s) => ({
      start: Math.max(OPEN, minutesOf(new Date(s.starts_at))),
      end: Math.min(CLOSE, minutesOf(new Date(s.ends_at))),
      slot: s,
    }))
    .filter((e) => e.end > e.start)
    .sort((x, y) => x.start - y.start);
}

/** The whole day as blocks; free time is split at "now" into past and upcoming parts. */
export function buildBlocks(entries: Entry[], nowM: number): Block[] {
  const out: Block[] = [];
  let cur = OPEN;
  const free = (a: number, b: number) => {
    const a0 = a, b0 = b;
    if (a < nowM) {
      const e = Math.min(b, nowM);
      out.push({ a, b: e, k: "free", past: true, a0, b0 });
      a = e;
    }
    if (b > a) out.push({ a, b, k: "free", now: a === nowM && nowM > OPEN, a0, b0 });
  };
  for (const e of entries) {
    if (e.start > cur) free(cur, e.start);
    if (e.end > cur) out.push({ a: Math.max(e.start, cur), b: e.end, k: kindOf(e.slot), slot: e.slot, past: e.end <= nowM });
    cur = Math.max(cur, e.end);
  }
  if (cur < CLOSE) free(cur, CLOSE);
  return out;
}

/** Blocks from minute `from` on (a block in progress starts at `from`). */
export const blocksFrom = (blocks: Block[], from: number) =>
  blocks.filter((it) => it.b > from).map((it) => ({ ...it, a: Math.max(it.a, from) }));

/** Right now: in use until X (back-to-back bookings merged) or free until Y. */
export function statusAt(entries: Entry[], nowM: number): { busy: boolean; until: number } {
  const cur = entries.find((e) => e.start <= nowM && nowM < e.end);
  if (cur) {
    let until = cur.end;
    for (const e of entries) if (e.start <= until && e.end > until) until = e.end;
    return { busy: true, until };
  }
  const next = entries.find((e) => e.start > nowM);
  return { busy: false, until: next ? next.start : CLOSE };
}

/** Free minutes left in the day after `nowM`. */
export function freeMinutesLeft(entries: Entry[], nowM: number): number {
  let free = 0, cur = nowM;
  for (const e of entries) {
    if (e.end <= cur) continue;
    if (e.start > cur) free += e.start - cur;
    cur = Math.max(cur, e.end);
  }
  return free + Math.max(0, CLOSE - cur);
}

// ---------------------------------------------------------------------------
// Phone timeline layout

/**
 * Proportional layout that never squeezes a block below a tappable height:
 * blocks shorter than their minimum get the minimum; the rest share what's left.
 * Sets y/h on each block (starting at `top`) and returns a minute → y function.
 */
export function layout(list: Block[], H: number, top = 0): (m: number) => number {
  if (!list.length) return () => top;
  const pastMin = Math.min(22, H / list.length);
  const minOf = (it: Block) => (it.past ? pastMin : it.k === "free" ? 50 : 40);
  const fixed = new Set<number>();
  let k = 0;
  for (let n = 0; n < 6; n++) {
    let rest = H, dur = 0;
    list.forEach((it, i) => (fixed.has(i) ? (rest -= minOf(it)) : (dur += it.b - it.a)));
    k = dur ? Math.max(0, rest) / dur : 0;
    let changed = false;
    list.forEach((it, i) => {
      if (!fixed.has(i) && (it.b - it.a) * k < minOf(it)) {
        fixed.add(i);
        changed = true;
      }
    });
    if (!changed) break;
  }
  let y = top;
  list.forEach((it, i) => {
    it.h = fixed.has(i) ? minOf(it) : (it.b - it.a) * k;
    it.y = y;
    y += it.h;
  });
  return (m: number) => {
    for (const it of list) if (m >= it.a && m <= it.b) return it.y! + ((m - it.a) / (it.b - it.a || 1)) * it.h!;
    return m < list[0].a ? top : top + H;
  };
}

/** The rest of the day never gets more than this many px per minute (90 px per hour). */
export const CAP = 90 / 60;
export const EARLIER_ROW = 38; // height of the folded "Earlier" row + its gap

export type LaneMode = "full" | "folded" | "expanded" | "capped";

/**
 * Lay out one space's day in a lane of total height H (including room for the "Earlier" row).
 *  - full:     nothing is past (future day / before opening) or everything is (past day / after closing)
 *  - folded:   the past is one "Earlier" row; now → 5:00 fills the lane
 *  - expanded: the student opened "Earlier"; the whole day fills the lane
 *  - capped:   afternoons: now → 5:00 gets at most CAP px/min and the past is shown in miniature above it
 */
export function laneLayout(blocks: Block[], nowM: number, H: number, expanded: boolean) {
  if (nowM <= OPEN || nowM >= CLOSE) {
    const list = blocksFrom(blocks, OPEN);
    return { mode: "full" as LaneMode, from: OPEN, list, ...fit(list, H) };
  }
  const withRow = H - EARLIER_ROW;
  if (expanded) {
    const list = blocksFrom(blocks, OPEN);
    return { mode: "expanded" as LaneMode, from: OPEN, list, ...fit(list, withRow) };
  }
  const fut = blocksFrom(blocks, nowM);
  // The upcoming part never shrinks below its blocks' tappable minimums.
  const futH = Math.max((CLOSE - nowM) * CAP, minTotal(fut));
  if (futH < H - 60) {
    const pastH = H - futH;
    const past = blocks
      .filter((it) => it.a < nowM)
      .map((it) => ({ ...it, b: Math.min(it.b, nowM), past: true, split: it.b > nowM }));
    // The upcoming blocks sit below the miniature past; Yf already includes that offset.
    const Yp = layout(past, pastH), Yf = layout(fut, futH, pastH);
    return {
      mode: "capped" as LaneMode,
      from: OPEN,
      list: [...past, ...fut],
      laneH: H,
      scroll: false,
      Y: (m: number) => (m <= nowM ? Yp(m) : Yf(m)),
    };
  }
  return { mode: "folded" as LaneMode, from: nowM, list: fut, ...fit(fut, withRow) };
}

const minOfBlock = (it: Block) => (it.past ? 22 : it.k === "free" ? 50 : 40);
const minTotal = (list: Block[]) => list.reduce((n, it) => n + minOfBlock(it), 0);

/**
 * Fit blocks into height H. Short screens (landscape phones, small windows) can't hold every
 * block at a tappable size; then the lane scrolls at a comfortable scale (≥ 60 px per hour).
 */
function fit(list: Block[], H: number) {
  const need = minTotal(list);
  if (need <= H || !list.length) return { laneH: H, scroll: false, Y: layout(list, H) };
  const span = list[list.length - 1].b - list[0].a;
  const h = Math.max(need + 40, span); // 1 px per minute = 60 px per hour
  return { laneH: h, scroll: true, Y: layout(list, h) };
}

/** "2h 20m", "50m" */
export function shortDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h${r ? ` ${r}m` : ""}` : `${r}m`;
}
