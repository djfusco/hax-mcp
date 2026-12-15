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
