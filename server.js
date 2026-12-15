// Server tĩnh nhỏ để chạy CV Builder trên máy: node server.js  (đổi cổng: PORT=3000 node server.js)
// Chỉ dùng Node có sẵn, không cần cài thư viện. Chỉ mở cho chính máy này (127.0.0.1).
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = __dirname, PORT = Number(process.env.PORT) || 5173;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8"
};
const HIDDEN = new Set(["server.js", "package.json", "start.bat"]);

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.join(ROOT, path.normalize(rel));
  if (!file.startsWith(ROOT + path.sep) || HIDDEN.has(path.basename(file)) || !TYPES[path.extname(file)]) {
    res.writeHead(404).end("Not found"); return;
  }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404).end("Not found"); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)], "Cache-Control": "no-cache" });
    res.end(body);
  });
}).listen(PORT, "127.0.0.1", () => console.log(`CV Builder đang chạy: http://localhost:${PORT}  (Ctrl+C để tắt)`))
  .on("error", e => { console.error(e.code === "EADDRINUSE" ? `Cổng ${PORT} đang bận. Thử: PORT=3000 node server.js` : e.message); process.exit(1); });
