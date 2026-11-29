// Local viewer for the design mockups (Safari blocks file:// pages from loading
// files in other folders). Serves ONLY design/ and public/ from the repo, on
// 127.0.0.1, never dotfiles, so .env files and the rest of the repo stay private.
//
//   node design/serve.mjs        → http://127.0.0.1:4321/design/explore2/
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const allowed = ["design", "public"];
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".json": "application/json", ".md": "text/plain; charset=utf-8",
};
const PORT = Number(process.env.PORT) || 4321;

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path === "/") path = "/design/explore2/";
    const parts = normalize(path).split(/[\\/]/).filter(Boolean);
    if (!allowed.includes(parts[0]) || parts.some((p) => p.startsWith(".") || p === "..")) {
      res.writeHead(404).end("Not found");
      return;
    }
    let file = join(root, ...parts);
    if (!file.startsWith(root + sep)) throw new Error("outside root");
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Design mockups: http://127.0.0.1:${PORT}/design/explore2/  (round 1: /design/explore/)`);
});
