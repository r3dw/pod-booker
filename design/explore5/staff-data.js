// Sample data for the Staff tools mockups (window.STAFF). Mirrors what the real page shows.
(function () {
  const spaces = [
    { id: 3, name: "Pod 206", access: "Everyone", seats: 5 },
    { id: 4, name: "Pod 207", access: "Everyone", seats: 5 },
    { id: 1, name: "Room 208", access: "Instructors + staff", seats: 8 },
    { id: 2, name: "Room 213", access: "Staff only", seats: 8 },
    { id: 5, name: "Pod 215", access: "Everyone", seats: 5 },
    { id: 6, name: "Pod 216", access: "Everyone", seats: 5 },
  ];

  // Tab 1: "Add class or session" form defaults and options.
  const form = {
    kinds: ["Class", "Recurring session"],
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    defaults: { kind: "Class", title: "", space: "Room 208", days: ["Tue", "Thu"], start: "10:30", end: "11:50",
                first: "Mon, Jan 4, 2027", last: "Fri, Mar 12, 2027" },
    times: ["8:30", "8:45", "9:00", "9:15", "9:30", "10:00", "10:30", "11:00", "11:30", "11:50", "12:00", "12:30", "1:00", "1:30", "2:00", "3:00", "4:00", "5:00"],
  };

  // Tab 2: "Classes & sessions" with dates still ahead.
  const series = [
    { title: "CATA 12200 (Sec. 1, Lecture)", kind: "Class", space: "Room 208", days: "Tue, Thu", time: "10:30–11:30 AM", next: "Tue, Dec 1", left: 4, until: "Thu, Dec 10" },
    { title: "SPAN 10200 (Sec. 3, Discussion)", kind: "Class", space: "Pod 206", days: "Mon, Wed, Fri", time: "9:00–10:30 AM", next: "Mon, Nov 30", left: 6, until: "Fri, Dec 11" },
    { title: "FREN 20300 (Sec. 1, Seminar)", kind: "Class", space: "Room 208", days: "Mon, Wed", time: "9:30–11:00 AM", next: "Mon, Nov 30", left: 4, until: "Wed, Dec 9" },
    { title: "GRMN 10300 (Sec. 2, Lecture)", kind: "Class", space: "Room 208", days: "Mon", time: "1:30–3:00 PM", next: "Mon, Nov 30", left: 2, until: "Mon, Dec 7" },
    { title: "Tutoring drop-in", kind: "Recurring session", space: "Pod 216", days: "Mon, Wed", time: "12:30–2:00 PM", next: "Mon, Nov 30", left: 4, until: "Wed, Dec 9" },
    { title: "Staff meeting", kind: "Recurring session", space: "Room 213", days: "Mon", time: "2:00–3:00 PM", next: "Mon, Nov 30", left: 2, until: "Mon, Dec 7" },
  ];

  // Tab 3: "Import from Registrar": a parsed file preview (some rows have problems).
  const importFile = "Winter_2027_Classes_in_Pods.xlsx";
  const importRows = [
    { row: 2, title: "CATA 12200 (Sec. 1, Lecture)", space: "Room 208", days: "TR", time: "10:30–11:30 AM", from: "10:30–11:20 AM", dates: "Jan 5 – Mar 11", problems: [], dupes: 1 },
    { row: 4, title: "SPAN 10300 (Sec. 2, Discussion)", space: "Pod 207", days: "MWF", time: "12:30–2:00 PM", from: "12:30–1:50 PM", dates: "Jan 4 – Mar 12", problems: [], dupes: 0 },
    { row: 5, title: "FREN 10100 (Sec. 4, Lecture)", space: "Room 208", days: "MW", time: "9:30–10:30 AM", from: null, dates: "Jan 4 – Mar 10", problems: [], dupes: 0 },
    { row: 6, title: "ITAL 20100 (Sec. 1, Seminar)", space: "C 312 - Classroom", days: "T", time: "3:00–4:20 PM", from: null, dates: "Jan 5 – Mar 9", problems: ["Room “C 312 - Classroom” isn’t one of our spaces"], dupes: 0 },
    { row: 7, title: "PORT 10100 (Sec. 1, Lecture)", space: "Pod 215", days: "MWF", time: "5:00–6:20 PM", from: null, dates: "Jan 4 – Mar 12", problems: ["Outside open hours (8:30 AM–5:00 PM)"], dupes: 0 },
  ];
  // What the import reported after running (shown when a mockup demos the "done" state).
  const importResults = {
    2: { added: 18, past: 0, closed: 1, conflicts: [] },
    4: { added: 27, past: 0, closed: 1, conflicts: ["Wed, Jan 20"] },
    5: { added: 18, past: 0, closed: 1, conflicts: [] },
  };

  // Tab 4: "People and roles".
  const people = [
    { name: "Alex Kim", email: "alexkim@uchicago.edu", role: "student", me: false },
    { name: "Priya Shah", email: "pshah@uchicago.edu", role: "student", me: false },
    { name: "Dr. Elena Ruiz", email: "eruiz@uchicago.edu", role: "instructor", me: false },
    { name: "Marcus Lee", email: "marcusl@uchicago.edu", role: "student", me: false },
    { name: "Jordan Taylor", email: "jtaylor@uchicago.edu", role: "staff", me: true },
    { name: "Sam Okafor", email: "sokafor@uchicago.edu", role: "staff", me: false },
    { name: "Wei Chen", email: "weichen@uchicago.edu", role: "instructor", me: false },
  ];

  // Tab 5: "History": cancellations and overrides from the last 30 days (newest first).
  const history = [
    { action: "override", what: "Alex Kim (walk-in)", space: "Pod 215", when: "Mon, Nov 30 · 11:10 AM–12:00 PM", by: "Jordan Taylor", at: "Nov 29, 3:46 PM",
      reason: "Exam week exception", details: ["Already has 1 upcoming booking (limit 1): Pod 207, Mon Nov 30, 1:00–2:00 PM"] },
    { action: "cancel", what: "Priya Shah", space: "Pod 206", when: "Tue, Dec 1 · 2:00–3:00 PM", by: "Sam Okafor", at: "Nov 29, 2:15 PM",
      reason: "Room needed for an oral exam", details: [] },
    { action: "cancel", what: "GRMN 10300 (Sec. 2, Lecture)", space: "Room 208", when: "Mon, Dec 14 · 1:30–3:00 PM", by: "Jordan Taylor", at: "Nov 28, 10:02 AM",
      reason: "Last class moved online", details: [] },
    { action: "override", what: "Wei Chen", space: "Room 213", when: "Wed, Dec 2 · 9:00–10:00 AM", by: "Sam Okafor", at: "Nov 27, 4:30 PM",
      reason: null, details: ["Room 213 isn’t open to instructors"] },
    { action: "cancel", what: "Marcus Lee", space: "Pod 216", when: "Thu, Nov 26 · 10:00–11:00 AM", by: "Marcus Lee", at: "Nov 25, 8:12 PM",
      reason: null, details: [] },
  ];

  // Today at a glance (for dashboard-style concepts).
  const today = { date: "Sunday, November 29", bookingsToday: 23, walkinsToday: 4, overridesWeek: 2, cancelledWeek: 3, classesAhead: 6, people: 7 };

  window.STAFF = { me: { name: "Jordan Taylor", initials: "JT" }, spaces, form, series, importFile, importRows, importResults, people, history, today };
})();
