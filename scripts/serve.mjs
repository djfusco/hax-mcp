#!/usr/bin/env node
/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Runs the connector locally the way Vercel serves it: public/ as static
 * files and /mcp as the MCP endpoint (api/mcp.js).
 *
 *   npm run serve            http://localhost:3000/mcp
 *   PORT=4000 npm run serve
 *
 * A .env file at the project root is loaded if there is one (for example
 * YOUTUBE_API_KEY, see .env.example). Variables already set win over it.
 *
 * Point the MCP Inspector at http://localhost:3000/mcp (Streamable HTTP).
 * make_site links use PUBLIC_ORIGIN, which defaults here to this server.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch (error) {
  // no .env is fine; one that can't be read is worth saying (never its text)
  if (error.code !== "ENOENT") {
    process.stderr.write("Couldn't read .env: " + error.code + "\n");
  }
}
const PORT = Number(process.env.PORT || 3000);
process.env.PUBLIC_ORIGIN =
  process.env.PUBLIC_ORIGIN || "http://localhost:" + PORT;
const { handle } = await import("../api/mcp.js");

// the headers vercel.json sets on every page (the Content-Security-Policy
// among them), so the pages are tested the way they are served
const VERCEL = JSON.parse(
  fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"),
);
const PAGE_HEADERS = Object.fromEntries(
  VERCEL.headers
    .filter((rule) => rule.source === "/(.*)")
    .flatMap((rule) => rule.headers)
    .map((h) => [h.key.toLowerCase(), h.value]),
);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
};

function staticFile(urlPath) {
  let relative;
  try {
    relative = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (relative.endsWith("/")) {
    relative += "index.html";
  }
  // stay inside public/
  const file = path.resolve(PUBLIC, "." + path.posix.normalize("/" + relative));
  if (!file.startsWith(PUBLIC + path.sep)) {
    return null;
  }
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:" + PORT);
  if (url.pathname === "/mcp" || url.pathname === "/api/mcp") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const request = new Request(url.href, {
      method: req.method,
      headers: req.headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });
    const response = await handle(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  const file = staticFile(url.pathname);
  if (!file) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
    return;
  }
  const headers = {
    ...PAGE_HEADERS,
    "content-type": TYPES[path.extname(file)] || "application/octet-stream",
  };
  // the Kit supplier definition, and the in-chat preview's scripts (a host
  // draws the preview in a frame on its own origin)
  if (
    url.pathname.startsWith("/.well-known/") ||
    url.pathname.startsWith("/preview/")
  ) {
    headers["access-control-allow-origin"] = "*";
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => {
  process.stdout.write(
    process.env.YOUTUBE_API_KEY
      ? "YOUTUBE_API_KEY is set: video checks will contact YouTube.\n"
      : 'No YOUTUBE_API_KEY: video checks will say "not checked".\n',
  );
  process.stdout.write(
    "HAX connector on http://localhost:" + PORT + "/ (MCP at /mcp)\n",
  );
});
