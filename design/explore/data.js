// Shared sample data for the Pod Booker design explorations.
// Every mockup loads this with <script src="data.js"></script> and reads window.POD.
// Times are minutes after midnight (America/Chicago). Open 8:30 (510) – 17:00 (1020).
(function () {
  const OPEN = 510;
  const CLOSE = 1020;
  const NOW = 11 * 60 + 10; // 11:10 AM: some of the day is past, some is ahead

  // kind: "class" | "recurring" | "reservation" | "walkin"
  // title is what a student sees: class/session name, or "Booked" for personal bookings.
  // mine: the signed-in student's own booking.
  const spaces = [
    { id: 1, name: "Room 208", short: "208", kind: "room", capacity: 8, studentCanBook: false,
      photo: "../../public/spaces/room-208.jpg", access: "Instructors & staff" },
    { id: 2, name: "Room 213", short: "213", kind: "room", capacity: 8, studentCanBook: false,
      photo: "../../public/spaces/room-213.jpg", access: "Staff only" },
    { id: 3, name: "Pod 206", short: "206", kind: "pod", capacity: 5, studentCanBook: true,
      photo: "../../public/spaces/pod-216.jpg", access: "Everyone" },
    { id: 4, name: "Pod 207", short: "207", kind: "pod", capacity: 5, studentCanBook: true,
      photo: "../../public/spaces/pod-216.jpg", access: "Everyone" },
    { id: 5, name: "Pod 215", short: "215", kind: "pod", capacity: 5, studentCanBook: true,
      photo: "../../public/spaces/pod-216.jpg", access: "Everyone" },
    { id: 6, name: "Pod 216", short: "216", kind: "pod", capacity: 5, studentCanBook: true,
      photo: "../../public/spaces/pod-216.jpg", access: "Everyone" },
  ];

  const t = (h, m = 0) => h * 60 + m;
  const bookings = [
    // Room 208
    { space: 1, start: t(9, 30), end: t(11), kind: "class", title: "FREN 20300 (Sec. 1, Seminar)" },
    { space: 1, start: t(13, 30), end: t(15), kind: "class", title: "GRMN 10300 (Sec. 2, Lecture)" },
    // Room 213
    { space: 2, start: t(10), end: t(12), kind: "reservation", title: "Booked" },
    { space: 2, start: t(14), end: t(15), kind: "recurring", title: "Staff meeting" },
    // Pod 206
    { space: 3, start: t(9), end: t(10, 30), kind: "class", title: "SPAN 10200 (Sec. 3, Discussion)" },
    { space: 3, start: t(12), end: t(13, 30), kind: "reservation", title: "Booked" },
    { space: 3, start: t(15), end: t(16), kind: "walkin", title: "Booked" },
    // Pod 207 (in use right now)
    { space: 4, start: t(8, 30), end: t(9, 30), kind: "reservation", title: "Booked" },
    { space: 4, start: t(10, 30), end: t(11, 30), kind: "class", title: "CATA 12200 (Sec. 1, Lecture)" },
    { space: 4, start: t(14), end: t(15, 30), kind: "reservation", title: "Booked" },
    // Pod 215 (has the student's own booking)
    { space: 5, start: t(9, 30), end: t(11), kind: "reservation", title: "Booked" },
    { space: 5, start: t(13, 30), end: t(14, 30), kind: "reservation", title: "Your booking", mine: true },
    { space: 5, start: t(16), end: t(17), kind: "reservation", title: "Booked" },
    // Pod 216 (free right now)
    { space: 6, start: t(12, 30), end: t(14), kind: "recurring", title: "Tutoring drop-in" },
    { space: 6, start: t(15, 30), end: t(16, 30), kind: "reservation", title: "Booked" },
  ];

  /** 690 → "11:30 AM"; fmt(690, true) → "11:30" */
  function fmt(min, short = false) {
    const h = Math.floor(min / 60), m = min % 60;
    const h12 = ((h + 11) % 12) + 1;
    const s = `${h12}:${String(m).padStart(2, "0")}`;
    return short ? s : `${s} ${h < 12 ? "AM" : "PM"}`;
  }
  const range = (a, b) => `${fmt(a, true)}–${fmt(b)}`;

  const forSpace = (id) => bookings.filter((b) => b.space === id).sort((a, b) => a.start - b.start);

  /** Right now for one space: { busy, booking?, until } */
  function status(id, now = NOW) {
    const list = forSpace(id);
    const cur = list.find((b) => b.start <= now && now < b.end);
    if (cur) {
      // busy until the end of back-to-back bookings
      let until = cur.end;
      for (const b of list) if (b.start === until) until = b.end;
      return { busy: true, booking: cur, until };
    }
    const next = list.find((b) => b.start > now);
    return { busy: false, until: next ? next.start : CLOSE };
  }

  /** Free windows from now to closing for one space: [{start, end}] */
  function freeWindows(id, now = NOW) {
    const out = [];
    let cursor = Math.max(OPEN, Math.ceil(now / 30) * 30);
    for (const b of forSpace(id)) {
      if (b.end <= cursor) continue;
      if (b.start > cursor) out.push({ start: cursor, end: b.start });
      cursor = Math.max(cursor, b.end);
    }
    if (cursor < CLOSE) out.push({ start: cursor, end: CLOSE });
    return out;
  }

  /** Half-hour slots 8:30–5:00 for one space: [{start, end, booking?, past}] */
  function slots(id, now = NOW) {
    const out = [];
    for (let s = OPEN; s < CLOSE; s += 30) {
      const booking = forSpace(id).find((b) => b.start <= s && s < b.end) || null;
      out.push({ start: s, end: s + 30, booking, past: s + 30 <= now });
    }
    return out;
  }

  window.POD = {
    OPEN, CLOSE, NOW,
    day: "Thursday, November 19",
    dayShort: "Thu, Nov 19",
    user: { name: "Alex Kim", initials: "AK", role: "student" },
    rules: "Students can book up to 2 hours, one upcoming booking at a time, up to 7 days ahead. Open Monday–Friday, 8:30 AM–5:00 PM.",
    spaces,
    pods: spaces.filter((s) => s.kind === "pod"), // what a student sees on a phone
    bookings,
    forSpace, status, freeWindows, slots, fmt, range,
  };
})();
