/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { handle, MAX_BODY_BYTES } from "../api/mcp.js";

const URL_ = "https://mcp.hax.cloud/mcp";

test("GET and DELETE are refused: the server keeps no sessions", async () => {
  for (const method of ["GET", "DELETE"]) {
    const response = await handle(new Request(URL_, { method }));
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get("allow"), "POST");
  }
});

test("OPTIONS answers a CORS preflight", async () => {
  const response = await handle(new Request(URL_, { method: "OPTIONS" }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.match(
    response.headers.get("access-control-allow-headers"),
    /mcp-protocol-version/,
  );
});

test("a body that is not JSON is a parse error", async () => {
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: "{nope",
    }),
  );
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("a body over the limit is refused", async () => {
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: "x".repeat(MAX_BODY_BYTES + 1),
    }),
  );
  assert.equal(response.status, 413);
});

test("answers carry CORS headers and no session id", async () => {
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("mcp-session-id"), null);
  const body = await response.json();
  assert.ok(Array.isArray(body.result.tools));
});

// MCP 2026-07-28: no initialize; every request names its protocol version
// and client capabilities in _meta, and the method and name in headers
const MODERN = "2026-07-28";
function modern(method, params, name) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": MODERN,
    "mcp-method": method,
  };
  if (name) {
    headers["mcp-name"] = name;
  }
  return handle(
    new Request(URL_, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": MODERN,
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": {
              name: "test",
              version: "1",
            },
          },
        },
      }),
    }),
  );
}

test("the CORS preflight allows the 2026-07-28 routing headers", async () => {
  const response = await handle(new Request(URL_, { method: "OPTIONS" }));
  const allowed = response.headers
    .get("access-control-allow-headers")
    .split(",")
    .map((h) => h.trim());
  for (const header of ["mcp-protocol-version", "mcp-method", "mcp-name"]) {
    assert.ok(allowed.includes(header), header);
  }
});

test("server/discover answers on 2026-07-28 with the server's identity", async () => {
  const response = await modern("server/discover", {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  const body = await response.json();
  assert.ok(body.result, JSON.stringify(body));
  assert.ok(body.result.supportedVersions.includes(MODERN));
  assert.ok(body.result.capabilities.tools);
  assert.ok(body.result.instructions);
  assert.equal(
    body.result._meta["io.modelcontextprotocol/serverInfo"].title,
    "HAX",
  );
});

test("tools/list and tools/call work on 2026-07-28 without a handshake", async () => {
  const list = await (await modern("tools/list", {})).json();
  const names = list.result.tools.map((t) => t.name);
  assert.ok(names.includes("search_elements"));
  // the tool list only changes with a deploy, so clients may keep it
  assert.ok(list.result.ttlMs > 0);
  assert.equal(list.result.cacheScope, "public");
  const call = await (
    await modern(
      "tools/call",
      { name: "search_elements", arguments: { query: "video" } },
      "search_elements",
    )
  ).json();
  assert.ok(!call.result.isError, JSON.stringify(call));
  assert.ok(Array.isArray(call.result.structuredContent.results));
});

test("a 2026-07-28 request whose Mcp-Name disagrees with its body is refused", async () => {
  const response = await modern(
    "tools/call",
    { name: "search_elements", arguments: { query: "video" } },
    "make_site",
  );
  assert.equal(response.status, 400);
});
