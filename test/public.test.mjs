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

test("page colors are DDD tokens that meet WCAG 2.2 AA contrast", () => {
  const css = fs.readFileSync(path.join(ROOT, "public", "page.css"), "utf8");
  // every color is a DDD token; a hex value only ever appears as the
  // token's own fallback
  for (const match of css.matchAll(/#[0-9a-f]{3,6}\b/gi)) {
    const before = css.slice(Math.max(0, match.index - 60), match.index);
    assert.match(
      before,
      /var\(--ddd-[A-Za-z0-9-]+,\s*[^,]*$/,
      "bare color " + match[0],
    );
  }
  // the pairs page.css uses (light-dark(light, dark)), with DDD's values
  const DDD = {
    white: "#ffffff",
    coalyGray: "#262626",
    link: "#005fa9",
    linkLight: "#cce9ff",
    slateGray: "#314d64",
    limestoneLight: "#e4e5e7",
  };
  const pairs = [
    ["text, light", "coalyGray", "white"],
    ["text, dark", "white", "coalyGray"],
    ["link, light", "link", "white"],
    ["link, dark", "linkLight", "coalyGray"],
    ["muted, light", "slateGray", "white"],
    ["muted, dark", "limestoneLight", "coalyGray"],
  ];
  for (const [what, fg, bg] of pairs) {
    assert.ok(css.includes("--ddd-theme-default-" + fg), what + " uses " + fg);
    const ratio = contrast(DDD[fg], DDD[bg]);
    assert.ok(ratio >= 4.5, what + " is " + ratio.toFixed(2) + ":1");
  }
});

test("pages load their scripts and styles by absolute path", () => {
  // the host may serve /make/ as /make (no trailing slash), where "./x.js"
  // would point at /x.js; absolute paths work at both addresses
  for (const page of ["index.html", "privacy.html", "make/index.html"]) {
    const html = fs.readFileSync(path.join(ROOT, "public", page), "utf8");
    for (const match of html.matchAll(
      /<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g,
    )) {
      const ref = match[1];
      assert.ok(
        ref.startsWith("/") || /^https:\/\//.test(ref),
        page + " loads " + ref + " by a relative path",
      );
    }
  }
});

test("vercel.json does not redirect /make/ to /make", () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"),
  );
  assert.notEqual(config.trailingSlash, false);
});
