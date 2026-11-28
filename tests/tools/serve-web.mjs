// Serves the web version (out/) like GitHub Pages does: under /atelier-roman/, folders → index.html.
// Usage: node tests/tools/serve-web.mjs [port]   (default 3200)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("out");
const base = process.env.BASE_PATH ?? "/atelier-roman";
const port = Number(process.argv[2] || 3200);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".ico": "image/x-icon" };

createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (!url.pathname.startsWith(base)) { response.writeHead(404).end("Not found"); return; }
  let file = path.join(root, decodeURIComponent(url.pathname.slice(base.length)));
  if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
  } catch {
    if (!path.extname(file)) file = `${file}.html`;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    const notFound = await readFile(path.join(root, "404.html")).catch(() => Buffer.from("Not found"));
    response.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(notFound);
  }
}).listen(port, "127.0.0.1", () => console.log(`web version on http://127.0.0.1:${port}${base}/`));
