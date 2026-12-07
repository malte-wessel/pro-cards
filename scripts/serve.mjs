// A static file server for the test runs: `node scripts/serve.mjs <dir> <port> [base]`. Files as
// they are, uncompressed: Vite's preview gzips every response as it sends it, which for the test
// harness's bundle is a third of a page's load, on one process that serves every browser at once.
// A path without an extension also finds `<path>.html` and `<path>/index.html` (the docs site's
// clean URLs). Node 22, no deps.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const [dir, port, base = "/"] = process.argv.slice(2);
const root = resolve(dir);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
};
const fileAt = (path) => {
  for (const p of [path, `${path}.html`, join(path, "index.html")]) {
    try {
      const s = statSync(p);
      if (s.isFile()) return { path: p, size: s.size };
    } catch {
      // the next spelling
    }
  }
  return null;
};

createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const rel = url.startsWith(base) ? url.slice(base.length) : null;
  const path = rel === null ? null : normalize(join(root, rel));
  const file = path && path.startsWith(root) ? fileAt(path) : null;
  if (!file) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file.path)] ?? "application/octet-stream",
    "content-length": file.size,
    "cache-control": "no-cache",
  });
  if (req.method === "HEAD") res.end();
  else createReadStream(file.path).pipe(res);
}).listen(Number(port), "localhost");
