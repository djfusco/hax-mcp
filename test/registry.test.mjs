/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * server.json, this server's entry in the open MCP Registry, and the icon
 * the server names: they must describe the server that is actually served.
 * The registry itself checks server.json against its schema when the
 * publish workflow runs (mcp-publisher validate).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DEFAULT_PUBLIC_ORIGIN,
  ICON_SIZE,
  SERVER_VERSION,
} from "../src/server.js";
import { ROOT, rpc } from "./helpers.mjs";

const read = (file) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

// width x height from a PNG's IHDR chunk
function pngSize(file) {
  const bytes = fs.readFileSync(path.join(ROOT, file));
  assert.equal(bytes.toString("ascii", 1, 4), "PNG", file + " is a PNG");
  return bytes.readUInt32BE(16) + "x" + bytes.readUInt32BE(20);
}

test("server.json matches the server it lists", () => {
  const entry = read("server.json");
  const pkg = read("package.json");
  assert.equal(entry.name, "io.github.haxtheweb/mcp");
  assert.equal(entry.version, SERVER_VERSION);
  assert.equal(entry.version, pkg.version);
  assert.deepEqual(entry.remotes, [
    { type: "streamable-http", url: DEFAULT_PUBLIC_ORIGIN + "/mcp" },
  ]);
  assert.equal(entry.websiteUrl, DEFAULT_PUBLIC_ORIGIN + "/");
  assert.equal(entry.repository.url, "https://github.com/haxtheweb/mcp");
  // the registry caps the description at 100 characters
  assert.ok(entry.description.length <= 100, entry.description.length);
  // no packages: a remote-only entry needs no package ownership proof
  assert.equal(entry.packages, undefined);
});

test("the server and its registry entry name the same icon, at its real size", async () => {
  assert.equal(pngSize("public/icon.png"), ICON_SIZE);
  const result = await rpc("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  const icons = result.serverInfo.icons;
  assert.deepEqual(icons, [
    {
      src: DEFAULT_PUBLIC_ORIGIN + "/icon.png",
      mimeType: "image/png",
      sizes: [ICON_SIZE],
    },
  ]);
  assert.deepEqual(read("server.json").icons, icons);
});
