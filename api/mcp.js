/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * The MCP endpoint, served at /mcp (vercel.json rewrites it here). It speaks
 * MCP 2026-07-28, whose core is stateless: every request carries its own
 * protocol version and client capabilities, so every POST gets a fresh server
 * and the answer comes back as JSON, with nothing kept between requests.
 * Clients still on the 2025 revisions are routed to a fresh stateless
 * Streamable HTTP transport per request, answered as plain JSON as before. GET (a server-to-client
 * stream) and DELETE (ending a session) have no meaning here and are refused
 * with 405. OPTIONS answers CORS preflights.
 */
import {
  createMcpHandler,
  isLegacyRequest,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { createServer } from "../src/server.js";

// a JSON-RPC request body bigger than this is refused (a make_site call
// carrying every page at its largest still fits)
export const MAX_BODY_BYTES = 4 * 1024 * 1024;

function options() {
  return {
    publicOrigin: process.env.PUBLIC_ORIGIN || undefined,
    makeOrigin: process.env.MAKE_ORIGIN || undefined,
  };
}

// Any web page may call this server: it has no sign-in and no cookies, so
// there is nothing for another origin to borrow.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers":
    // mcp-method and mcp-name ride on every 2026-07-28 request (SEP-2243);
    // without them a browser client's preflight fails
    "content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

function withCors(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function refuse(status, message) {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message },
      id: null,
    }),
    {
      status,
      headers: { "content-type": "application/json", allow: "POST" },
    },
  );
}

export async function handle(request) {
  if (request.method === "OPTIONS") {
    return withCors(new Response(null, { status: 204 }));
  }
  return withCors(await answer(request));
}

async function answer(request) {
  if (request.method !== "POST") {
    return refuse(405, "Method not allowed: this server takes POST only.");
  }
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) {
    return refuse(413, "Request too large.");
  }
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return refuse(413, "Request too large.");
  }
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return refuse(400, "Parse error: the body is not JSON.");
  }
  if (
    await isLegacyRequest(request, parsed, {
      maxRequestBodySize: MAX_BODY_BYTES,
    })
  ) {
    return legacy(request, parsed);
  }
  return handler().fetch(request, { parsedBody: parsed });
}

// 2025-era clients: one server and transport per request, JSON answers
async function legacy(request, parsed) {
  const server = createServer(options());
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody: parsed });
  } finally {
    await transport.close();
    await server.close();
  }
}

let cached;
// one handler per process; it makes a fresh server for each request
function handler() {
  if (!cached) {
    cached = createMcpHandler(() => createServer(options()), {
      legacy: "reject",
      responseMode: "json",
      maxRequestBodySize: MAX_BODY_BYTES,
    });
  }
  return cached;
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
export const OPTIONS = handle;
