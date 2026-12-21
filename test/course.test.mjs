/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkProfile, embeddedVideos } from "../src/check-profile.js";
import { profiles } from "../src/profiles.js";
import { callTool, rpc } from "./helpers.mjs";

const data = (kind, id) => profiles[kind].get(id).data;
const page = (html, title = "Lesson") => [{ title, html }];

test("build_course_site is listed and puts the chosen profiles in the prompt", async () => {
  const { prompts } = await rpc("prompts/list");
  const prompt = prompts.find((p) => p.name === "build_course_site");
  assert.ok(prompt);
  const required = prompt.arguments
    .filter((a) => a.required)
    .map((a) => a.name);
  assert.deepEqual(required.sort(), ["audience", "topic"]);
  const got = await rpc("prompts/get", {
    name: "build_course_site",
    arguments: {
      audience: "ages-6-8",
      topic: "Honeybees",
      video_policy: "strict",
    },
  });
  const text = got.messages[0].content.text;
  assert.match(text, /Honeybees/);
  assert.match(text, /max_sentence_words: 12/); // audience
  assert.match(text, /bible_translation: "ESV"/); // default faith
  assert.match(text, /max_minutes: 10/); // strict
  assert.match(text, /Use only the person's materials/);
  assert.match(text, /Show an outline and wait/);
  assert.match(text, /Run check_site/);
  assert.match(
    text,
    /audience "ages-6-8" and faith "christian-general" and video_policy "strict"|faith "christian-general"/,
  );
  assert.match(text, /pass every address from it as approved_videos/);
  assert.match(text, /on their list but not screened/);
  assert.match(text, /Then call make_site/);
  assert.match(text, /not at the video itself/);
  assert.doesNotMatch(text, /DRAFT that no one/);
});

test("a draft faith profile is flagged in the prompt; unknown ids are refused", async () => {
  const got = await rpc("prompts/get", {
    name: "build_course_site",
    arguments: {
      audience: "grade-9",
      topic: "Church history",
      faith: "catholic",
    },
  });
  assert.match(
    got.messages[0].content.text,
    /DRAFT that no one from that tradition has reviewed/,
  );
  await assert.rejects(
    rpc("prompts/get", {
      name: "build_course_site",
      arguments: { audience: "kindergarten", topic: "x" },
    }),
    /There is no audience profile called "kindergarten".*age-5/,
  );
});

test("avoid words are errors, whole words only", () => {
  const audience = { ...data("audience", "grade-9"), avoid_words: ["Hell"] };
  const hit = checkProfile(page("<p>What the hell.</p>"), { audience });
  assert.equal(hit.problems.filter((p) => p.rule === "avoid-words").length, 1);
  const miss = checkProfile(page("<p>Hello shell.</p>"), { audience });
  assert.equal(miss.problems.filter((p) => p.rule === "avoid-words").length, 0);
});

test("reading level and sentence length are warnings against the audience", () => {
  const html =
    "<p>Consequently, the photosynthetic apparatus necessitates considerable illumination in order to function properly in the vicinity of vegetation. Plants are cool and they like the sun a lot when it is out.</p>";
  const { problems } = checkProfile(page(html), {
    audience: data("audience", "age-5"),
  });
  const rules = problems.map((p) => p.rule);
  assert.ok(rules.includes("reading-level"));
  assert.ok(rules.includes("sentence-length"));
  assert.ok(problems.every((p) => p.severity === "warning"));
  const fine = checkProfile(page(html), {
    audience: data("audience", "college-intro"),
  });
  assert.equal(
    fine.problems.filter((p) => p.rule === "sentence-length").length,
    0,
  );
});

test("scripture translation: a different one named is an error", () => {
  const faith = data("faith", "christian-general"); // ESV
  const wrong = [
    "<p>See John 3:16 (NIV) and also Psalm 23:1, KJV.</p>",
    "<p>God so loved the world (KJV)</p>",
  ];
  for (const html of wrong) {
    const { problems } = checkProfile(page(html), { faith });
    assert.ok(
      problems.some(
        (p) => p.rule === "scripture-translation" && p.severity === "error",
      ),
      html,
    );
  }
  const right = checkProfile(page("<p>John 3:16 (ESV)</p>"), { faith });
  assert.deepEqual(right.problems, []);
  const unnamed = checkProfile(page("<p>Read John 3:16 tonight.</p>"), {
    faith,
  });
  assert.equal(unnamed.problems[0].severity, "warning");
  assert.match(unnamed.problems[0].message, /\(ESV\)/);
  const none = checkProfile(page("<p>Be kind.</p>"), { faith });
  assert.deepEqual(none.problems, []);
});

test("videos: found by id, none allowed under off, non-YouTube warned", () => {
  const html =
    '<video-player source="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></video-player>' +
    '<video-player source="https://example.com/a.mp4"></video-player>' +
    '<video-player source="https://www.youtube.com/watch?v=short"></video-player>';
  assert.equal(embeddedVideos(html).length, 3);
  const standard = checkProfile(page(html), {
    videoPolicy: data("video_policy", "standard"),
  });
  assert.deepEqual(standard.videos, [{ page: 0, id: "dQw4w9WgXcQ" }]);
  assert.deepEqual(
    standard.problems.map((p) => p.severity),
    ["warning", "error"],
  );
  const off = checkProfile(page(html), {
    videoPolicy: data("video_policy", "off"),
  });
  assert.equal(off.problems.length, 3);
  assert.ok(off.problems.every((p) => p.severity === "error"));
  assert.deepEqual(off.videos, []);
});

test("a YouTube iframe is told to use video-player", () => {
  const { problems, videos } = checkProfile(
    page('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'),
    { videoPolicy: data("video_policy", "standard") },
  );
  assert.equal(videos.length, 1);
  assert.match(
    problems[0].message,
    /video-player.*youtube-nocookie\.com.*rel=0/,
  );
});

test("check_site with profiles keeps the old checks and adds the new", async () => {
  const result = await callTool("check_site", {
    audience: "age-5",
    faith: "christian-general",
    pages: [
      {
        title: "A",
        html: '<img src="https://x.test/a.png"><p>John 3:16 (NIV)</p>',
      },
    ],
  });
  const sc = result.structuredContent;
  assert.equal(sc.ok, false);
  const rules = sc.problems.map((p) => p.rule);
  assert.ok(rules.includes("scripture-translation"));
  assert.ok(sc.problems.some((p) => /alt text/.test(p.message))); // the old check
  assert.equal(sc.notChecked.length, 2);
  assert.match(sc.notChecked.join(" "), /verify doctrine/);
});

test("check_site without profiles is unchanged; an unknown profile is refused", async () => {
  const plain = await callTool("check_site", {
    pages: [{ title: "A", html: "<p>Hello there.</p>" }],
  });
  assert.equal(plain.structuredContent.ok, true);
  assert.equal(plain.structuredContent.notChecked, undefined);
  const bad = await callTool("check_site", {
    audience: "nope",
    pages: [{ title: "A", html: "<p>x</p>" }],
  });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /no audience profile called "nope".*age-5/);
});
