/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * What public/ serves: the Kit supplier definition against kit-schema, the
 * zip writer against a zip reader, and the pages' colors against WCAG 2.2
 * AA contrast.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { themes } from "../src/data.js";
import { kitSupplier } from "../scripts/build-public.mjs";
import { crc32, zipStore } from "../public/make/zip.js";
import { ROOT } from "./helpers.mjs";

const require = createRequire(import.meta.url);

test("the Kit supplier definition matches kit-schema", () => {
  const Ajv2020 = require("ajv/dist/2020.js");
  const addFormats = require("ajv-formats");
  const schema = require("@haxtheweb/kit-schema/schemas/kit-supplier.schema.json");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  const supplier = kitSupplier("https://mcp.hax.cloud", themes);
  assert.ok(validate(supplier), JSON.stringify(validate.errors, null, 2));
  assert.equal(supplier.kits.length, themes.length);
  assert.equal(supplier.capabilities.buildsInBrowser.available, false);
  // its icon is on its own origin, as the spec asks
  assert.equal(new URL(supplier.identity.icon).origin, "https://mcp.hax.cloud");
});

test("the committed kit-supplier.json is current", () => {
  const committed = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, "public", ".well-known", "kit-supplier.json"),
      "utf8",
    ),
  );
  assert.deepEqual(committed, kitSupplier("https://mcp.hax.cloud", themes));
});

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("the zip writer makes zips a zip reader accepts", (t) => {
  const python = spawnSync("python3", ["--version"]);
  if (python.status !== 0) {
    t.skip("python3 is not available to read the zip");
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hax-mcp-zip-"));
  try {
    const file = path.join(dir, "site.zip");
    fs.writeFileSync(
      file,
      zipStore([
        { name: "site.json", data: "{}" },
        { name: "pages/item-é/index.html", data: "<p>héllo</p>" },
      ]),
    );
    const out = spawnSync(
      "python3",
      [
        "-I",
        "-c",
        "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print('\\n'.join(z.namelist()));print(z.read('pages/item-é/index.html').decode())",
        file,
      ],
      { encoding: "utf8" },
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(
      out.stdout.trim(),
      "site.json\npages/item-é/index.html\n<p>héllo</p>",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// WCAG 2.2 relative luminance and contrast
function luminance(hex) {
  const value = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("page colors meet WCAG 2.2 AA contrast in light and dark mode", () => {
  const css = fs.readFileSync(path.join(ROOT, "public", "page.css"), "utf8");
  const blocks = css.split("@media (prefers-color-scheme: dark)");
  const vars = (block) =>
    Object.fromEntries(
      [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [
        m[1],
        m[2],
      ]),
    );
  const light = vars(blocks[0]);
  const dark = { ...light, ...vars(blocks[1].split("}\n}")[0]) };
  for (const [mode, v] of [
    ["light", light],
    ["dark", dark],
  ]) {
    for (const fg of ["page-fg", "muted", "link"]) {
      const ratio = contrast(v[fg], v["page-bg"]);
      assert.ok(
        ratio >= 4.5,
        mode + " " + fg + " is " + ratio.toFixed(2) + ":1",
      );
    }
    // the focus ring against the page (non-text contrast)
    assert.ok(contrast(v.link, v["page-bg"]) >= 3, mode + " focus ring");
    assert.ok(contrast(v["bar-fg"], v["bar-bg"]) >= 4.5, mode + " bar");
  }
  // open-in-hax's own button (Make's colors): white text on #001e44; the
  // button's edge against the page is its #001e44 fill on the light page
  // and its white border (currentColor) on the dark one
  assert.ok(contrast("#ffffff", "#001e44") >= 4.5);
  assert.ok(contrast("#001e44", light["page-bg"]) >= 3);
  assert.ok(contrast("#ffffff", dark["page-bg"]) >= 3);
});
