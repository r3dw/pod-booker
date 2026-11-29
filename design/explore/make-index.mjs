// Builds the contact sheet: design/explore/index.html (clickable) and contact-sheet.png.
// Run after shoot.mjs:  node design/explore/make-index.mjs
import { chromium } from "playwright";
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const pages = readdirSync(dir)
  .filter((f) => /^\d\d-.*\.html$/.test(f))
  .sort()
  .map((f) => {
    const html = readFileSync(join(dir, f), "utf8");
    const name = f.replace(/\.html$/, "");
    const title = (html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? name).trim();
    const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] ?? "").trim();
    return { f, name, num: Number(f.slice(0, 2)), title, desc };
  });

const card = (p) => `
  <figure>
    <a class="phone" href="${p.f}" title="Open ${esc(p.title)}">
      ${existsSync(join(dir, "thumbs", `${p.name}-phone.png`)) ? `<img src="thumbs/${p.name}-phone.png" alt="">` : "<span>no screenshot</span>"}
    </a>
    <a class="desk" href="${p.f}" title="Desktop view">
      ${existsSync(join(dir, "thumbs", `${p.name}-desktop.png`)) ? `<img src="thumbs/${p.name}-desktop.png" alt="">` : ""}
    </a>
    <figcaption><b>${esc(p.title)}</b><span>${esc(p.desc)}</span></figcaption>
  </figure>`;

const groups = [
  ["All four pods at once", pages.filter((p) => p.num <= 11)],
  ["One pod at a time (swipe, rotate, slide)", pages.filter((p) => p.num >= 12)],
];

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pod Booker · 25 design explorations</title>
<style>
  :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  body { margin: 0; background: #f2f2f4; color: #18181b; }
  header { padding: 28px 32px 8px; }
  h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
  header p { margin: 6px 0 0; color: #52525b; font-size: 14px; max-width: 70ch; }
  h2 { margin: 28px 32px 12px; font-size: 15px; text-transform: uppercase; letter-spacing: .08em; color: #3f3f46; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 22px; padding: 0 32px 12px; }
  figure { margin: 0; background: #fff; border-radius: 16px; padding: 12px; box-shadow: 0 1px 2px #0001, 0 4px 16px #0000000d; display: flex; flex-direction: column; gap: 10px; }
  .phone { display: block; aspect-ratio: 390 / 844; border-radius: 14px; overflow: hidden; background: #e4e4e7; outline: 1px solid #0000001a; }
  .phone img, .desk img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
  .desk { display: block; aspect-ratio: 1440 / 900; border-radius: 6px; overflow: hidden; background: #e4e4e7; outline: 1px solid #0000001a; }
  .phone:hover, .desk:hover { outline: 2px solid #2563eb; }
  figcaption { font-size: 13px; line-height: 1.35; display: flex; flex-direction: column; gap: 3px; }
  figcaption span { color: #52525b; }
  footer { padding: 16px 32px 32px; color: #71717a; font-size: 12px; }
</style></head><body>
<header>
  <h1>Pod Booker: 25 design explorations</h1>
  <p>Student view on a phone (390×844), with the desktop version (1440×900, all 6 spaces) below each. Same sample day in every concept: Thursday, Nov 19, now 11:10 AM; your booking is Pod 215, 1:30–2:30. Click a thumbnail to open the live page (try swiping in the one-at-a-time concepts, or narrow the window).</p>
</header>
${groups.map(([h, list]) => `<h2>${esc(h)} · ${list.length}</h2><div class="grid">${list.map(card).join("")}</div>`).join("\n")}
<footer>Static mockups in design/explore/. Regenerate: node design/explore/shoot.mjs && node design/explore/make-index.mjs</footer>
</body></html>`;

writeFileSync(join(dir, "index.html"), html);
console.log(`index.html: ${pages.length} concepts`);

// A single image of the whole sheet (phone thumbnails are what matter at a glance).
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(dir, "index.html")).href);
await page.waitForLoadState("networkidle");
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
await page.screenshot({ path: join(dir, "contact-sheet.png"), fullPage: true });
await browser.close();
console.log("contact-sheet.png written");
