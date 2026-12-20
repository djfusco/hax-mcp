/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  defaultFaith,
  ids,
  loadProfiles,
  profileProblems,
  profiles,
} from "../src/profiles.js";
import { analyze, countSyllables } from "../src/readability.js";
import { parseVideoId } from "../src/video-id.js";
import { rpc } from "./helpers.mjs";

test("every bundled profile loads without problems", () => {
  assert.deepEqual(profileProblems, []);
  assert.deepEqual(ids("audience"), [
    "age-5",
    "ages-6-8",
    "college-intro",
    "grade-9",
    "professional",
  ]);
  assert.deepEqual(ids("video_policy"), ["off", "standard", "strict"]);
  assert.equal(defaultFaith().id, "christian-general");
});

test("draft faith profiles are marked for review", () => {
  for (const id of ["catholic", "nondenominational-evangelical"]) {
    const profile = profiles.faith.get(id);
    assert.equal(profile.data.draft, true, id);
    assert.equal(profile.data.default, false, id);
    assert.match(
      profile.yaml,
      /DRAFT – needs review by a member of this tradition/,
    );
    assert.match(profile.title, /DRAFT/);
  }
});

test("a broken file is skipped and explained, the rest still load", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "profiles-"));
  try {
    for (const kind of ["audience", "faith", "video_policy"]) {
      fs.mkdirSync(path.join(dir, kind));
    }
    const good = fs.readFileSync("profiles/audience/age-5.yaml", "utf8");
    fs.writeFileSync(path.join(dir, "audience", "good.yaml"), good);
    fs.writeFileSync(
      path.join(dir, "audience", "bad.yaml"),
      good.replace("max_sentence_words: 8", "max_sentence_words: lots"),
    );
    fs.writeFileSync(path.join(dir, "audience", "Not Ok.yaml"), good);
    fs.writeFileSync(
      path.join(dir, "audience", "typo.yaml"),
      good + "colour: x\n",
    );
    fs.writeFileSync(
      path.join(dir, "audience", "broken.yaml"),
      "a: [unclosed\n",
    );
    fs.writeFileSync(
      path.join(dir, "audience", "backwards.yaml"),
      good.replace("target_grade: 0", "target_grade: 9"),
    );
    fs.writeFileSync(
      path.join(dir, "video_policy", "v.yaml"),
      "title: v\nallow_videos: true\napproved_channel_ids: [nope]\n",
    );
    const { profiles: loaded, problems } = loadProfiles(dir);
    assert.deepEqual([...loaded.audience.keys()], ["good"]);
    const text = problems.join("\n");
    assert.match(text, /bad\.yaml: max_sentence_words/);
    assert.match(text, /Not Ok\.yaml: the file name must be lowercase/);
    assert.match(text, /typo\.yaml:.*colour/);
    assert.match(text, /broken\.yaml: can't read it/);
    assert.match(text, /backwards\.yaml: target_grade can't be higher/);
    assert.match(text, /v\.yaml: approved_channel_ids\.0: is not a channel ID/);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test("profiles are resources, with an index and a problems list", async () => {
  const { resources } = await rpc("resources/list");
  const uris = resources.map((r) => r.uri);
  for (const uri of [
    "profiles://audience/age-5",
    "profiles://faith/christian-general",
    "profiles://video_policy/strict",
    "profiles://index",
    "profiles://problems",
  ]) {
    assert.ok(uris.includes(uri), uri);
  }
  const read = await rpc("resources/read", {
    uri: "profiles://audience/grade-9",
  });
  assert.match(read.contents[0].text, /target_grade: 9/);
  const index = JSON.parse(
    (await rpc("resources/read", { uri: "profiles://index" })).contents[0].text,
  );
  assert.equal(index.defaultFaith, "christian-general");
  assert.ok(index.faith.find((f) => f.id === "catholic").draft);
  const problems = JSON.parse(
    (await rpc("resources/read", { uri: "profiles://problems" })).contents[0]
      .text,
  );
  assert.deepEqual(problems.problems, []);
});

test("reading level: simple text grades low, dense text grades high", () => {
  const simple =
    "<p>The cat sat on the mat. It was a sunny day and the dog ran to the park to play with a big red ball. We had fun. Then we went home to eat and sleep in our warm beds.</p>";
  const dense =
    "<p>Consequently, the photosynthetic apparatus necessitates considerable illumination in order to function properly, and institutional deliberations regarding methodological approaches remain extraordinarily complicated.</p><p>Notwithstanding administrative considerations, comprehensive evaluations demonstrate significant organizational improvements throughout interdisciplinary environments.</p>";
  assert.ok(analyze(simple).grade < 3);
  assert.ok(analyze(dense).grade > 14);
  assert.equal(analyze("<p>Too short.</p>").grade, null);
  assert.equal(
    analyze("<script>var a = 1. b = 2.</script><p>Hi.</p>").words,
    1,
  );
  assert.equal(analyze(simple, 15).longSentences.length, 1);
  assert.equal(countSyllables("cat"), 1);
  assert.equal(countSyllables("photosynthesis"), 5);
});

test("video ids come only from YouTube addresses or 11-character ids", () => {
  const id = "dQw4w9WgXcQ";
  for (const value of [
    id,
    "https://www.youtube.com/watch?v=" + id + "&t=4",
    "https://youtu.be/" + id,
    "https://www.youtube-nocookie.com/embed/" + id + "?rel=0",
    "https://www.youtube.com/shorts/" + id,
  ]) {
    assert.equal(parseVideoId(value), id, value);
  }
  for (const value of [
    "",
    "short",
    "https://evil.example/watch?v=" + id,
    "https://www.youtube.com.evil.example/watch?v=" + id,
    "https://www.youtube.com/watch?v=" + id + "x",
    "javascript:alert(1)",
  ]) {
    assert.equal(parseVideoId(value), null, value);
  }
});
