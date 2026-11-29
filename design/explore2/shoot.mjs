// Screenshots of the design explorations, phone + desktop.
// Usage (from the repo root):
//   node design/explore2/shoot.mjs              # every NN-*.html
//   node design/explore2/shoot.mjs 03-gantt.html 07-floor-plan.html
// Writes design/explore2/thumbs/<name>-phone.png and <name>-desktop.png
// and prints any console errors from each page.
import { chromium } from "playwright";
import { readdirSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const out = join(dir, "thumbs");
mkdirSync(out, { recursive: true });

const files = process.argv.slice(2).length
  ? process.argv.slice(2).map((f) => f.replace(/^.*\//, ""))
  : readdirSync(dir).filter((f) => /^\d\d-.*\.html$/.test(f)).sort();

const browser = await chromium.launch();
const views = [
  { tag: "phone", opts: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  { tag: "desktop", opts: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
];

for (const f of files) {
  const name = f.replace(/\.html$/, "");
  for (const v of views) {
    const ctx = await browser.newContext({ ...v.opts, reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(pathToFileURL(resolve(dir, f)).href);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${name}-${v.tag}.png`) });
    console.log(`${errors.length ? "ERR" : "ok "} ${name} ${v.tag}${errors.length ? "\n    " + errors.join("\n    ") : ""}`);
    await ctx.close();
  }
}
await browser.close();
