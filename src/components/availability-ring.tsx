// The shared availability ring (approved in design round 3, design/explore3/ring.js).
// - Green = free, red = in use, in every theme.
// - Never color alone: free = solid track + check; in use = dashed track + clock; plus words in
//   the caption / accessible label.
// - The arc shows how long the current state lasts (full ring = 3 h or more).
// - A star badge marks a space where the user has an upcoming booking.
// - What's inside depends on the size, so text never gets too small to read:
//   ≥ 60 px: icon + name + duration; smaller: icon + name (or icon + duration if no name).

const FULL = 180;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif";
const COLORS = {
  light: { free: "#1F7A45", freeText: "#17633A", freeTint: "#E3F4E8", busy: "#B42318", busyText: "#9A1C13", busyTint: "#FDE7E5",
           none: "#8a8178", noneTint: "#F1EEE9", track: "#D5DAD6", text: "#1F2421", star: "#B7791F", starBg: "#FFFFFF" },
  dark:  { free: "#5CC98A", freeText: "#8BE0AE", freeTint: "rgba(92,201,138,.14)", busy: "#F2776B", busyText: "#F7A39A", busyTint: "rgba(242,119,107,.14)",
           none: "#9a9188", noneTint: "rgba(255,255,255,.06)", track: "rgba(255,255,255,.16)", text: "#F2F2F0", star: "#F2C14E", starBg: "#1E1E1E" },
};

export type RingTone = "free" | "busy" | "none";

export type RingProps = {
  /** Short name shown inside, e.g. "215". */
  name?: string;
  tone: RingTone;
  /** Minutes the current state lasts (sets the arc and the duration text). */
  minutes: number;
  /** Text inside the ring instead of a duration (e.g. "—" when closed). */
  innerText?: string;
  mine?: boolean;
  size?: number;
  theme?: "light" | "dark";
};

export function AvailabilityRing({ name, tone, minutes, innerText, mine, size = 54, theme = "light" }: RingProps) {
  const k = COLORS[theme];
  const busy = tone === "busy";
  const col = tone === "free" ? k.free : busy ? k.busy : k.none;
  const txt = tone === "free" ? k.freeText : busy ? k.busyText : k.none;
  const tint = tone === "free" ? k.freeTint : busy ? k.busyTint : k.noneTint;
  const r = 26, circ = 2 * Math.PI * r;
  const frac = tone === "none" ? 0 : Math.max(0.04, Math.min(1, minutes / FULL));
  const dur = innerText ?? durationText(minutes);
  const u = 64 / size;
  const icon = (dy: number, scale: number) => (
    <g transform={`translate(0 ${dy}) scale(${scale})`}>
      {busy ? (
        <>
          <circle r="4.6" fill="none" stroke={txt} strokeWidth="1.8" />
          <path d="M0 -2.6 V0.3 L2 1.6" fill="none" stroke={txt} strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : tone === "free" ? (
        <path d="M-4.2 0.2 L-1.4 3 L4.4 -3" fill="none" stroke={txt} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M-3.5 0 H3.5" stroke={txt} strokeWidth="2.2" strokeLinecap="round" />
      )}
    </g>
  );

  let inner;
  if (size >= 60) {
    const nf = Math.max(12, 13 * u);
    const df = Math.min(Math.max(8.5, 10 * u), 30 / (dur.length * 0.6));
    inner = (
      <>
        {icon(-13, 1)}
        {name && (
          <text y="4" textAnchor="middle" fontSize={nf.toFixed(1)} fontWeight="700" fill={k.text} fontFamily={FONT}>
            {name}
          </text>
        )}
        <text y={name ? 15 : 8} textAnchor="middle" fontSize={df.toFixed(1)} fontWeight="600" fill={txt} fontFamily={FONT}>
          {dur}
        </text>
      </>
    );
  } else {
    const main = name ?? dur;
    const f = Math.min(Math.max(11 * u, 12), 38 / (main.length * 0.6));
    const iconScale = Math.min(1.3, Math.max(1, 0.9 * u));
    inner = (
      <>
        {icon(-8 - iconScale * 2, iconScale)}
        <text y={(4 + f * 0.55).toFixed(1)} textAnchor="middle" fontSize={f.toFixed(1)} fontWeight="700" fill={name ? k.text : txt} fontFamily={FONT}>
          {main}
        </text>
      </>
    );
  }

  return (
    <svg viewBox="-32 -32 64 64" width={size} height={size} aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
      <circle r={r} fill={tint} stroke={k.track} strokeWidth="5" strokeDasharray={busy ? "3 3.2" : undefined} />
      {frac > 0 && (
        <circle
          r={r}
          fill="none"
          stroke={col}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(frac * circ).toFixed(1)} ${circ.toFixed(1)}`}
          transform="rotate(-90)"
        />
      )}
      {inner}
      {mine && (
        <g transform="translate(21 -21)">
          <circle r="7.5" fill={k.starBg} stroke={k.star} strokeWidth="1.5" />
          <path d="M0 -4.4 L1.3 -1.4 L4.4 -1.2 L2 0.9 L2.7 4 L0 2.4 L-2.7 4 L-2 0.9 L-4.4 -1.2 L-1.3 -1.4Z" fill={k.star} />
        </g>
      )}
    </svg>
  );
}

function durationText(min: number) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h${r ? ` ${r}m` : ""}` : `${r}m`;
}
