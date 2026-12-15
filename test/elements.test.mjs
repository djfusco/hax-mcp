/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
// get_element and check_site: element details from the build-time data, and
// the checks run on draft pages before make_site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPages } from "../src/check.js";
import { detailsByTag, elementByTag } from "../src/data.js";
import { callTool } from "./helpers.mjs";

const data = { elementByTag, detailsByTag };
const check = (html) => checkPages([{ title: "A page", html }], data).problems;

test("get_element gives attributes, editor settings and a working example", async () => {
  const result = await callTool("get_element", { tag: "multiple-choice" });
  const element = result.structuredContent;
  assert.equal(element.tag, "multiple-choice");
  assert.equal(element.haxCapable, true);
  assert.match(element.import, /^@haxtheweb\/multiple-choice\//);
  assert.ok(element.attributes.some((a) => a.name === "question"));
  // internal properties aren't offered as attributes
  assert.ok(element.attributes.every((a) => /^[a-z][a-z0-9-]*$/.test(a.name)));
  assert.ok(element.settings.some((s) => s.attribute === "question"));
  assert.match(element.example, /^<multiple-choice[\s>]/);
  assert.match(element.example, /data-correct="true"/);
  assert.match(element.example, /<\/multiple-choice>$/);
});

test("get_element takes a tag written as <tag>", async () => {
  const result = await callTool("get_element", { tag: "<video-player>" });
  assert.equal(result.structuredContent.tag, "video-player");
});

test("get_element names close matches for a tag HAX doesn't have", async () => {
  const result = await callTool("get_element", { tag: "multiple-chioce" });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /no element called multiple-chioce/);
});

test("every element example is that element's own markup", () => {
  for (const [tag, details] of detailsByTag) {
    if (details.example) {
      assert.ok(details.example.startsWith("<" + tag), tag);
      assert.ok(details.example.endsWith("</" + tag + ">"), tag);
    }
  }
});

test("check_site passes pages written the way get_element shows", () => {
  assert.deepEqual(
    check(
      '<h2>Quiz</h2><multiple-choice question="Which is up?" randomize>' +
        '<input value="Bull" data-correct="true"><input value="Bear">' +
        "</multiple-choice>" +
        '<media-image source="https://cdn.hax.cloud/x.png" alt="A bull"></media-image>' +
        '<p><img src="https://example.org/a.png" alt="A chart"></p>',
    ),
    [],
  );
});

test("check_site: images need alt text", () => {
  const problems = check(
    '<img src="https://example.org/a.png"><media-image source="https://example.org/b.png"></media-image><img src="https://example.org/c.png" alt="">',
  );
  assert.deepEqual(
    problems.map((p) => [p.severity, p.tag]),
    [
      ["error", "img"],
      ["error", "media-image"],
      ["error", "img"],
    ],
  );
});

test("check_site: graded questions need a right answer", () => {
  const problems = check(
    '<true-false-question question="Up?"><input value="True"><input value="False"></true-false-question>',
  );
  assert.equal(problems.length, 1);
  assert.equal(problems[0].severity, "error");
  assert.match(problems[0].message, /no right answer/);
});

test("check_site: scripts, handlers and unsafe addresses are errors", () => {
  const problems = check(
    '<script>alert(1)</script><p onclick="x()">a</p><a href="javascript:x()">b</a><iframe src="https://example.org"></iframe>',
  );
  assert.equal(problems.length, 4);
  assert.ok(problems.every((p) => p.severity === "error"));
});

test("check_site: unknown tags, attributes and h1 are warnings", () => {
  const problems = check(
    '<h1>Title again</h1><super-widget></super-widget><media-image source="https://cdn.hax.cloud/x.png" alt="x" sparkle data-width="50" aria-label="x"></media-image><a href="http://example.org">old</a>',
  );
  assert.deepEqual(
    problems.map((p) => [p.severity, p.tag]),
    [
      ["warning", "h1"],
      ["warning", "super-widget"],
      ["warning", "media-image"],
      ["warning", "a"],
    ],
  );
  assert.match(problems[2].message, /no sparkle attribute/);
});

test("check_site tool: counts, ok, and which elements were used", async () => {
  const result = await callTool("check_site", {
    pages: [
      { title: "Home", html: "<p>Hi</p><img src='https://example.org/a.png'>" },
      {
        title: "Quiz",
        html: '<self-check title="Q"><p slot="question">Q?</p><p>A.</p></self-check>',
      },
    ],
  });
  const out = result.structuredContent;
  assert.equal(out.ok, false);
  assert.equal(out.errors, 1);
  assert.equal(out.problems[0].page, 0);
  assert.equal(out.problems[0].pageTitle, "Home");
  assert.deepEqual(out.elementsUsed, ["self-check"]);
});
