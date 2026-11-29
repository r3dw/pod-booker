// Printable door cards with a QR code for each space (CLC avatar in the center).
// Each code opens the calendar on that room: <base>/?space=215 (sign-in required).
//
//   node scripts/room-cards.mjs [baseUrl]      (default https://pod-booker.vercel.app)
//
// Writes docs/room-cards/index.html: self-contained, two cards per Letter page. Open it in a
// browser and print (100% scale, no headers/footers). The codes use the highest error
// correction (H, ~30%), which leaves room for the avatar on a white disc in the middle.
import QRCode from "qrcode";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.argv[2] ?? "https://pod-booker.vercel.app").replace(/\/$/, "");
const out = join(root, "docs", "room-cards");
mkdirSync(out, { recursive: true });

// Same spaces and access as the database (supabase/migrations/…_real_space_names.sql).
const SPACES = [
  { n: "206", name: "Pod 206", who: "Students, instructors and staff", seats: 5 },
  { n: "207", name: "Pod 207", who: "Students, instructors and staff", seats: 5 },
  { n: "215", name: "Pod 215", who: "Students, instructors and staff", seats: 5 },
  { n: "216", name: "Pod 216", who: "Students, instructors and staff", seats: 5 },
  { n: "208", name: "Room 208", who: "Instructors and staff", seats: 8 },
  { n: "213", name: "Room 213", who: "Staff only", seats: 8 },
];

// The official avatar, unmodified, embedded so the page works offline and prints anywhere.
const avatar = `data:image/png;base64,${readFileSync(join(root, "public/brand/clc-avatar.png")).toString("base64")}`;
const logo = `data:image/svg+xml;base64,${readFileSync(join(root, "public/brand/clc-logo.svg")).toString("base64")}`;

const cards = [];
for (const s of SPACES) {
  const url = `${base}/?space=${s.n}`;
  const svg = await QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "H",
    margin: 0,
    color: { dark: "#1b1714", light: "#ffffff" },
  });
  cards.push(`
  <section class="card" data-url="${url}">
    <img class="logo" src="${logo}" alt="The University of Chicago, Chicago Language Center">
    <h1>${s.name}</h1>
    <p class="who">${s.who} · ${s.seats} seats</p>
    <div class="qr">
      ${svg}
      <span class="badge"><img src="${avatar}" alt=""></span>
    </div>
    <p class="cta">Scan to see when it’s free and book</p>
    <p class="fine">Pod Booker · UChicago account required · ${base.replace(/^https?:\/\//, "")}</p>
  </section>`);
}

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Pod Booker door cards</title>
<style>
  @page { size: letter; margin: 0.4in; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #2a2520; background: #ece5d9; }
  .sheet { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.4in; padding: 0.4in; max-width: 8.5in; margin: 0 auto; }
  .card { background: #fff; border-radius: 0.25in; padding: 0.28in 0.25in 0.22in; text-align: center; break-inside: avoid; page-break-inside: avoid;
          border: 1px solid #d6ccbc; height: 4.7in; display: flex; flex-direction: column; align-items: center; }
  .logo { width: 1.55in; height: auto; margin-bottom: 0.12in; }
  h1 { margin: 0; font-family: ui-serif, "New York", "Iowan Old Style", Georgia, serif; font-weight: 400; font-size: 30pt; letter-spacing: -0.02em; line-height: 1; }
  .who { margin: 6pt 0 0; font-size: 10.5pt; color: #5b5249; }
  .qr { position: relative; width: 2.15in; height: 2.15in; margin: 0.16in 0 0.1in; }
  .qr svg { width: 100%; height: 100%; display: block; }
  /* Avatar on a plain white disc (as in the CLC guidelines), ~22% of the code's width. */
  .badge { position: absolute; left: 50%; top: 50%; width: 26%; height: 26%; transform: translate(-50%, -50%);
           background: #fff; border-radius: 50%; display: grid; place-items: center; }
  .badge img { width: 88%; height: 88%; border-radius: 50%; }
  .cta { margin: 0; font-family: ui-serif, Georgia, serif; font-size: 13pt; white-space: nowrap; }
  .fine { margin: auto 0 0; font-size: 7.5pt; color: #82786d; white-space: nowrap; }
  @media print { body { background: #fff; } .sheet { padding: 0; } .card { border-color: #bbb; } }
</style></head>
<body><div class="sheet">${cards.join("")}</div></body></html>`;

writeFileSync(join(out, "index.html"), html);
console.log(`docs/room-cards/index.html: ${SPACES.length} cards → ${base}/?space=…`);
