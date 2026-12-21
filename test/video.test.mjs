/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
// YouTube is always mocked here: no test makes a live call, and none uses a
// real key.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { profiles } from "../src/profiles.js";
import {
  NO_KEY,
  checkVideos,
  durationSeconds,
  evaluateVideo,
  scrub,
} from "../src/youtube.js";
import { callTool } from "./helpers.mjs";

const FAKE_KEY = "AIzaFAKE-test-key-0123456789abcdefgh";
const ID = "dQw4w9WgXcQ";
const policy = (id) => profiles.video_policy.get(id).data;

function item(overrides = {}) {
  return {
    id: ID,
    snippet: {
      title: "How bees make honey",
      description: "A gentle look at a hive.",
      channelId: "UC" + "a".repeat(22),
      channelTitle: "Bee Friends",
      tags: ["bees", "nature"],
    },
    contentDetails: { duration: "PT4M30S", contentRating: {} },
    status: { privacyStatus: "public", embeddable: true, madeForKids: true },
    ...overrides,
  };
}
const merge = (extra) => {
  const base = item();
  return {
    ...base,
    ...extra,
    snippet: { ...base.snippet, ...(extra.snippet || {}) },
    contentDetails: { ...base.contentDetails, ...(extra.contentDetails || {}) },
    status: { ...base.status, ...(extra.status || {}) },
  };
};

let calls;
let realFetch;
let respond;
beforeEach(() => {
  calls = [];
  realFetch = globalThis.fetch;
  process.env.YOUTUBE_API_KEY = FAKE_KEY;
  respond = () => ({ items: [item()] });
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const body = respond(url);
    return new Response(JSON.stringify(body.body || body), {
      status: body.status || 200,
      headers: { "content-type": "application/json" },
    });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.YOUTUBE_API_KEY;
});

const failedNames = (result) =>
  result.checks.filter((c) => !c.ok).map((c) => c.name);

test("a good video passes the strict policy", () => {
  const result = evaluateVideo(ID, item(), policy("strict"));
  assert.equal(result.status, "pass");
  assert.deepEqual(result.reasons, []);
});

test("each rule fails on its own, with a reason", () => {
  const cases = [
    [
      { contentDetails: { contentRating: { ytRating: "ytAgeRestricted" } } },
      "age-restricted",
    ],
    [{ status: { madeForKids: false } }, "made-for-kids"],
    [{ status: { embeddable: false } }, "embeddable"],
    [{ status: { privacyStatus: "private" } }, "privacy"],
    [{ contentDetails: { duration: "PT1H2M" } }, "duration"],
    [{ snippet: { title: "A scary prank" } }, "avoid-words"],
    [{ snippet: { tags: ["Violence"] } }, "avoid-words"],
    [{ snippet: { description: "so scary!" } }, "avoid-words"],
  ];
  for (const [change, name] of cases) {
    const result = evaluateVideo(ID, merge(change), policy("strict"));
    assert.equal(result.status, "fail", name);
    assert.deepEqual(failedNames(result), [name], name);
    assert.ok(result.reasons[0].length > 10, name);
  }
  assert.equal(evaluateVideo(ID, undefined, policy("strict")).status, "fail");
});

test("the standard policy doesn't need made-for-kids; unlisted passes", () => {
  const result = evaluateVideo(
    ID,
    merge({ status: { madeForKids: false, privacyStatus: "unlisted" } }),
    policy("standard"),
  );
  assert.equal(result.status, "pass");
});

test("channel allow and block lists", () => {
  const channel = "UC" + "a".repeat(22);
  const other = "UC" + "b".repeat(22);
  const blocked = { ...policy("standard"), blocked_channel_ids: [channel] };
  assert.deepEqual(failedNames(evaluateVideo(ID, item(), blocked)), [
    "channel-blocked",
  ]);
  const approved = { ...policy("standard"), approved_channel_ids: [other] };
  assert.deepEqual(failedNames(evaluateVideo(ID, item(), approved)), [
    "channel-approved",
  ]);
  const ok = { ...policy("standard"), approved_channel_ids: [channel] };
  assert.equal(evaluateVideo(ID, item(), ok).status, "pass");
});

test("durations", () => {
  assert.equal(durationSeconds("PT4M30S"), 270);
  assert.equal(durationSeconds("PT1H"), 3600);
  assert.equal(durationSeconds("P0D"), 0);
  assert.equal(durationSeconds("nope"), null);
  const unlimited = { ...policy("standard"), max_minutes: 0 };
  assert.equal(
    evaluateVideo(
      ID,
      merge({ contentDetails: { duration: "PT5H" } }),
      unlimited,
    ).status,
    "pass",
  );
});

test("checkVideos asks YouTube once, with the key in a header, not the address", async () => {
  const results = await checkVideos([ID, ID, "aaaaaaaaaaa"], policy("strict"));
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.match(url, /^https:\/\/www\.googleapis\.com\/youtube\/v3\/videos\?/);
  assert.match(url, /part=snippet%2CcontentDetails%2Cstatus/);
  assert.match(url, new RegExp("id=" + ID + "%2Caaaaaaaaaaa"));
  assert.ok(!url.includes(FAKE_KEY) && !/key=/.test(url));
  assert.equal(init.headers["x-goog-api-key"], FAKE_KEY);
  assert.equal(results.length, 2);
  assert.equal(results[0].status, "pass");
  assert.equal(results[1].status, "fail"); // YouTube returned nothing for it
});

test("many ids are asked in batches of 50", async () => {
  const ids = Array.from({ length: 120 }, (_, i) =>
    String(i).padStart(11, "x"),
  );
  respond = () => ({ items: [] });
  await checkVideos(ids, policy("standard"));
  assert.equal(calls.length, 3);
});

test("a policy that allows no videos needs no key and no lookup", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const [result] = await checkVideos([ID], policy("off"));
  assert.equal(result.status, "fail");
  assert.equal(calls.length, 0);
});

test("check_video: pass, with an honest note", async () => {
  const result = await callTool("check_video", {
    url_or_id: "https://youtu.be/" + ID,
    video_policy: "strict",
  });
  const sc = result.structuredContent;
  assert.equal(sc.status, "pass");
  assert.equal(sc.id, ID);
  assert.match(sc.note, /does not watch the video/);
  assert.match(result.content[0].text, /^PASS/);
});

test("check_video: fail lists every reason", async () => {
  respond = () => ({
    items: [
      merge({
        status: { madeForKids: false, embeddable: false },
        contentDetails: { duration: "PT30M" },
      }),
    ],
  });
  const result = await callTool("check_video", {
    url_or_id: ID,
    video_policy: "strict",
  });
  const sc = result.structuredContent;
  assert.equal(sc.status, "fail");
  assert.equal(sc.reasons.length, 3);
  assert.match(result.content[0].text, /^FAIL/);
});

test("check_video without a key says so, and doesn't call YouTube", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const result = await callTool("check_video", {
    url_or_id: ID,
    video_policy: "strict",
  });
  assert.notEqual(result.isError, true);
  assert.equal(result.structuredContent.status, "not_checked");
  assert.equal(result.structuredContent.reasons[0], NO_KEY);
  assert.equal(calls.length, 0);
});

test("check_video: bad input is refused without calling YouTube", async () => {
  const badUrl = await callTool("check_video", {
    url_or_id: "https://evil.example/watch?v=" + ID,
    video_policy: "strict",
  });
  assert.equal(badUrl.isError, true);
  const badPolicy = await callTool("check_video", {
    url_or_id: ID,
    video_policy: "lax",
  });
  assert.equal(badPolicy.isError, true);
  assert.match(badPolicy.content[0].text, /off, standard, strict/);
  assert.equal(calls.length, 0);
});

test("the key never appears in any answer, even when YouTube echoes it", async () => {
  const outcomes = [];
  respond = () => ({
    status: 403,
    body: {
      error: {
        message: "bad key " + FAKE_KEY,
        errors: [{ reason: "keyInvalid" }],
      },
    },
  });
  outcomes.push(
    await callTool("check_video", { url_or_id: ID, video_policy: "strict" }),
  );
  globalThis.fetch = async () => {
    throw new Error("connect failed for https://x/?key=" + FAKE_KEY);
  };
  outcomes.push(
    await callTool("check_video", { url_or_id: ID, video_policy: "strict" }),
  );
  outcomes.push(
    await callTool("check_site", {
      video_policy: "strict",
      pages: [
        {
          title: "V",
          html:
            '<video-player source="https://youtu.be/' +
            ID +
            '"></video-player>',
        },
      ],
    }),
  );
  for (const outcome of outcomes) {
    assert.ok(!JSON.stringify(outcome).includes(FAKE_KEY));
    assert.ok(!/AIza/.test(JSON.stringify(outcome)));
  }
  assert.equal(outcomes[0].structuredContent.status, "not_checked");
  assert.match(outcomes[0].structuredContent.reasons[0], /403 \(keyInvalid\)/);
  assert.match(
    outcomes[1].structuredContent.reasons[0],
    /couldn't reach the YouTube API/,
  );
  assert.equal(scrub("x " + FAKE_KEY, FAKE_KEY), "x [key removed]");
});

test("check_site checks each embedded video with the policy", async () => {
  respond = () => ({
    items: [
      item(),
      merge({ id: "bbbbbbbbbbb", status: { madeForKids: false } }),
    ],
  });
  const embed = (id) =>
    '<video-player source="https://www.youtube.com/watch?v=' +
    id +
    '"></video-player>';
  const result = await callTool("check_site", {
    video_policy: "strict",
    pages: [
      { title: "One", html: "<p>Bees.</p>" + embed(ID) },
      { title: "Two", html: embed("bbbbbbbbbbb") },
    ],
  });
  const sc = result.structuredContent;
  assert.equal(calls.length, 1);
  assert.equal(sc.ok, false);
  assert.deepEqual(
    sc.videos.map((v) => [v.page, v.status]),
    [
      [0, "pass"],
      [1, "fail"],
    ],
  );
  const problem = sc.problems.find((p) => p.rule === "video-check");
  assert.equal(problem.severity, "error");
  assert.equal(problem.page, 1);
  assert.match(problem.message, /made for kids/);
  assert.match(sc.notChecked.join(" "), /does not watch the video/);
});

test("check_site without a key: videos are warned as not checked", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const result = await callTool("check_site", {
    video_policy: "standard",
    pages: [
      {
        title: "V",
        html:
          '<video-player source="https://youtu.be/' + ID + '"></video-player>',
      },
    ],
  });
  const sc = result.structuredContent;
  assert.equal(sc.ok, true);
  assert.equal(sc.problems[0].severity, "warning");
  assert.match(sc.problems[0].message, /not checked: no API key configured/);
  assert.equal(sc.videos[0].status, "not_checked");
});

test("check_site makes no YouTube call without a video_policy", async () => {
  const result = await callTool("check_site", {
    audience: "grade-9",
    pages: [
      {
        title: "V",
        html:
          '<video-player source="https://youtu.be/' + ID + '"></video-player>',
      },
    ],
  });
  assert.equal(calls.length, 0);
  assert.equal(result.structuredContent.videos, undefined);
});

const OTHER = "bbbbbbbbbbb";
const embed = (id) =>
  '<video-player source="https://www.youtube.com/watch?v=' +
  id +
  '"></video-player>';

test("no key and a list: listed videos pass unscreened, others fail, no lookup", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const results = await checkVideos([ID, OTHER], policy("strict"), {
    approved: [ID],
  });
  assert.equal(results[0].status, "approved_unchecked");
  assert.match(results[0].reasons[0], /not screened/);
  assert.equal(results[1].status, "fail");
  assert.match(results[1].reasons[0], /not on the list/);
  assert.equal(calls.length, 0);
});

test("a policy that allows no videos still blocks a listed video", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const [result] = await checkVideos([ID], policy("off"), { approved: [ID] });
  assert.equal(result.status, "fail");
});

test("with a key and a list: only listed videos are looked up, and still checked", async () => {
  respond = () => ({
    items: [merge({ status: { madeForKids: false } })],
  });
  const results = await checkVideos([ID, OTHER], policy("strict"), {
    approved: [ID],
  });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes("id=" + ID) && !calls[0].url.includes(OTHER));
  assert.equal(results[0].status, "fail"); // listed, but not made for kids
  assert.match(results[0].reasons[0], /made for kids/);
  assert.equal(results[1].status, "fail"); // not on the list
});

test("check_site with approved_videos and no key: warn on listed, error on others", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const result = await callTool("check_site", {
    video_policy: "strict",
    approved_videos: ["https://youtu.be/" + ID, "not a video at all"],
    pages: [
      { title: "One", html: embed(ID) },
      { title: "Two", html: embed(OTHER) },
    ],
  });
  const sc = result.structuredContent;
  assert.equal(calls.length, 0);
  assert.deepEqual(
    sc.videos.map((v) => [v.page, v.status]),
    [
      [0, "approved_unchecked"],
      [1, "fail"],
    ],
  );
  const bySeverity = Object.fromEntries(
    sc.problems
      .filter((p) => p.rule === "video-check")
      .map((p) => [p.page, p.severity]),
  );
  assert.deepEqual(bySeverity, { 0: "warning", 1: "error" });
  assert.equal(sc.ok, false);
  assert.match(
    sc.problems.find((p) => p.page === 0 && p.rule === "video-check").message,
    /on your list of videos, but not screened/,
  );
});

test("check_site: a listed video alone with no key is ok, with a warning", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const result = await callTool("check_site", {
    video_policy: "standard",
    approved_videos: [ID],
    pages: [{ title: "One", html: embed(ID) }],
  });
  assert.equal(result.structuredContent.ok, true);
  assert.equal(result.structuredContent.warnings, 1);
});

test("check_video with a list: unlisted fails, listed is unscreened without a key", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const listed = await callTool("check_video", {
    url_or_id: ID,
    video_policy: "strict",
    approved_videos: ["https://www.youtube.com/watch?v=" + ID],
  });
  assert.equal(listed.structuredContent.status, "approved_unchecked");
  assert.match(listed.content[0].text, /^ON YOUR LIST, NOT SCREENED/);
  const unlisted = await callTool("check_video", {
    url_or_id: OTHER,
    video_policy: "strict",
    approved_videos: [ID],
  });
  assert.equal(unlisted.structuredContent.status, "fail");
});
