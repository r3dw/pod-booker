"use client";

import { useSearchParams } from "next/navigation";
import DayView from "@/components/day-view";
import { chicagoTime, stepOpenDay, todayChicago, firstOpenDay } from "@/lib/time";
import type { Kind, Profile, Role, Slot, Space } from "@/lib/types";

// Same sample day as the design mockups (design/explore/data.js).
const SPACES: Space[] = [
  { id: 1, name: "Room 208", kind: "room", capacity: 8, bookable_by: ["instructor", "staff"], photo_url: "/spaces/room-208.jpg" },
  { id: 2, name: "Room 213", kind: "room", capacity: 8, bookable_by: ["staff"], photo_url: "/spaces/room-213.jpg" },
  { id: 3, name: "Pod 206", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"], photo_url: "/spaces/pod-206.jpg" },
  { id: 4, name: "Pod 207", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"], photo_url: "/spaces/pod-207.jpg" },
  { id: 5, name: "Pod 215", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"], photo_url: "/spaces/pod-215.jpg" },
  { id: 6, name: "Pod 216", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"], photo_url: "/spaces/pod-216.jpg" },
];

const t = (h: number, m = 0) => h * 60 + m;
const RAW: [number, number, number, Kind, string | null, boolean?][] = [
  [1, t(9, 30), t(11), "class", "FREN 20300 (Sec. 1, Seminar)"],
  [1, t(13, 30), t(15), "class", "GRMN 10300 (Sec. 2, Lecture)"],
  [2, t(10), t(12), "reservation", null],
  [2, t(14), t(15), "recurring", "Staff meeting"],
  [3, t(9), t(10, 30), "class", "SPAN 10200 (Sec. 3, Discussion)"],
  [3, t(12), t(13, 30), "reservation", null],
  [3, t(15), t(16), "walkin", null],
  [4, t(8, 30), t(9, 30), "reservation", null],
  [4, t(10, 30), t(11, 30), "class", "CATA 12200 (Sec. 1, Lecture)"],
  [4, t(14), t(15, 30), "reservation", null],
  [5, t(9, 30), t(11), "reservation", null],
  [5, t(13, 30), t(14, 30), "reservation", null, true],
  [5, t(16), t(17), "reservation", null],
  [6, t(12, 30), t(14), "recurring", "Tutoring drop-in"],
  [6, t(15, 30), t(16, 30), "reservation", null],
];

export default function Preview() {
  const q = useSearchParams();
  const role = (["student", "instructor", "staff"].includes(q.get("role") ?? "") ? q.get("role") : "student") as Role;
  const [h, m] = (q.get("now") ?? "11:10").split(":").map(Number);
  // A weekday close to today, so the "7 days ahead" rule behaves like real life.
  const day = q.get("day") ?? firstOpenDay(stepOpenDay(todayChicago(), 1));
  const slots: Slot[] = RAW.map(([space_id, a, b, kind, title, mine], i) => ({
    id: `demo-${i}`,
    space_id,
    starts_at: chicagoTime(day, a).toISOString(),
    ends_at: chicagoTime(day, b).toISOString(),
    kind,
    title: title ?? (role === "staff" ? null : "Booked"),
    is_mine: !!mine,
    booked_for: role === "staff" && !mine && kind !== "class" && kind !== "recurring" ? { email: `student${i}@uchicago.edu`, display_name: `Student ${i}` } : null,
  }));
  const profile: Profile = { id: "demo", email: "alex@uchicago.edu", display_name: "Alex Kim", role };
  const space = q.get("space") ?? undefined;
  return <DayView profile={profile} spaces={SPACES} initialDay={day} initialSpace={space} demo={{ slots, now: chicagoTime(day, h * 60 + (m || 0)).getTime() }} />;
}
