// Shared availability ring for round 3. Load after data.js:
//   <script src="../explore/data.js"></script>
//   <script src="ring.js"></script>
//
//   el.innerHTML = PodRing.html(spaceId, { size: 64, theme: "light" | "dark", label: true })
//
// Rules (from the user, Nov 29):
// - Green = free, red = in use, in every concept (not theme colors).
// - Never color alone: free = solid track + check icon + "Free"; in use = dashed track +
//   clock icon + "In use"; each with the time in words.
// - The arc shows how long the current state lasts: full ring = 3 h or more.
// - A small star badge marks a pod where the student has an upcoming booking.
// The ring itself is fixed; concepts style what's around it (placement, size, captions).
(function () {
  const FULL = 180; // minutes for a full ring
  const C = {
    light: { free: "#1F7A45", freeText: "#17633A", freeTint: "#E3F4E8",
             busy: "#B42318", busyText: "#9A1C13", busyTint: "#FDE7E5",
             track: "#D5DAD6", text: "#1F2421", star: "#B7791F", starBg: "#FFFFFF" },
    dark:  { free: "#5CC98A", freeText: "#8BE0AE", freeTint: "rgba(92,201,138,.14)",
             busy: "#F2776B", busyText: "#F7A39A", busyTint: "rgba(242,119,107,.14)",
             track: "rgba(255,255,255,.16)", text: "#F2F2F0", star: "#F2C14E", starBg: "#1E1E1E" },
  };

  function state(id) {
    const s = POD.status(id);
    const left = s.until - POD.NOW;
    const h = Math.floor(left / 60), m = left % 60;
    const dur = h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
    const mine = POD.forSpace(id).some((b) => b.mine && b.end > POD.NOW);
    return {
      busy: s.busy,
      frac: Math.max(0.04, Math.min(1, left / FULL)),
      until: POD.fmt(s.until),
      short: POD.fmt(s.until, true),
      dur,
      word: s.busy ? "In use" : "Free",
      sentence: s.busy ? `In use until ${POD.fmt(s.until)}` : `Free until ${POD.fmt(s.until)}`,
      mine,
    };
  }

  const check = (c) => `<path d="M-4.2 0.2 L-1.4 3 L4.4 -3" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  const clock = (c) => `<circle r="4.6" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M0 -2.6 V0.3 L2 1.6" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`;

  // What goes inside the ring depends on its rendered size, so text never drops below a
  // readable size (≈ 11 px for numbers, 10 px for durations):
  //   ≥ 60 px: icon + pod number + duration
  //   < 60 px: icon + pod number (or icon + duration when name: false); the time lives in
  //            the caption, the card, or the accessible label.
  const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif";
  function inner(st, sp, k, txt, size, name) {
    const u = 64 / size; // viewBox units per CSS pixel
    const icon = (dy, scale) => `<g transform="translate(0 ${dy}) scale(${scale})">${st.busy ? clock(txt) : check(txt)}</g>`;
    if (size >= 60) {
      // Duration sits low in the ring, where it's narrower: fit it to ~34 units wide.
      const nf = Math.max(12, 13 * u);
      const df = Math.min(Math.max(8.5, 10 * u), 30 / (st.dur.length * 0.6));
      return `${icon(-13, 1)}
  ${name ? `<text y="4" text-anchor="middle" font-size="${nf.toFixed(1)}" font-weight="700" fill="${k.text}" font-family="${FONT}">${sp.short}</text>` : ""}
  <text y="${name ? 15 : 8}" text-anchor="middle" font-size="${df.toFixed(1)}" font-weight="600" fill="${txt}" font-family="${FONT}">${st.dur}</text>`;
    }
    const main = name ? sp.short : st.dur;
    // Fit the main text inside the ring (inner diameter ≈ 46 units).
    const f = Math.min(Math.max(11 * u, 12), 38 / (main.length * 0.6));
    const iconScale = Math.min(1.3, Math.max(1, 0.9 * u));
    return `${icon(-8 - iconScale * 2, iconScale)}
  <text y="${(4 + f * 0.55).toFixed(1)}" text-anchor="middle" font-size="${f.toFixed(1)}" font-weight="700" fill="${name ? k.text : txt}" font-family="${FONT}">${main}</text>`;
  }

  /** SVG ring + optional caption. Returns an HTML string. */
  function html(id, { size = 64, theme = "light", label = true, name = true } = {}) {
    const k = C[theme] || C.light;
    const st = state(id);
    const sp = POD.spaces.find((s) => s.id === id);
    const col = st.busy ? k.busy : k.free;
    const txt = st.busy ? k.busyText : k.freeText;
    const r = 26, circ = 2 * Math.PI * r;
    const svg = `
<svg viewBox="-32 -32 64 64" width="${size}" height="${size}" aria-hidden="true" style="display:block;overflow:visible">
  <circle r="${r}" fill="${st.busy ? k.busyTint : k.freeTint}" stroke="${k.track}" stroke-width="5"
          ${st.busy ? 'stroke-dasharray="3 3.2"' : ""}/>
  <circle r="${r}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round"
          stroke-dasharray="${(st.frac * circ).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90)"/>
  ${inner(st, sp, k, txt, size, name)}
  ${st.mine ? `<g transform="translate(21 -21)"><circle r="7.5" fill="${k.starBg}" stroke="${k.star}" stroke-width="1.5"/><path d="M0 -4.4 L1.3 -1.4 L4.4 -1.2 L2 0.9 L2.7 4 L0 2.4 L-2.7 4 L-2 0.9 L-4.4 -1.2 L-1.3 -1.4Z" fill="${k.star}"/></g>` : ""}
</svg>`;
    const cap = label
      ? `<span class="pr-cap" style="display:block;font:600 12px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${txt};text-align:center;margin-top:4px">${st.word}<br><span style="font-weight:500;opacity:.9">until ${st.short}</span></span>`
      : "";
    return `<span class="pod-ring" role="img" aria-label="${sp.name}: ${st.sentence}${st.mine ? ", you have a booking here later" : ""}" style="display:inline-flex;flex-direction:column;align-items:center">${svg}${cap}</span>`;
  }

  window.PodRing = { html, state, colors: C, FULL };
})();
