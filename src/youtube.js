/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Looks videos up with the YouTube Data API v3 (videos.list) and judges them
 * against a video policy. This is the one place the server reaches out while
 * answering a request (see SECURITY.md), so it is kept small:
 * - one fixed address, www.googleapis.com; only an 11-character video id
 *   (video-id.js) is ever sent, never an address someone typed
 * - the key (YOUTUBE_API_KEY) goes in a request header, never in an address,
 *   and never into any answer or error: text from YouTube is scrubbed of it
 * - a request is cut off after a few seconds
 *
 * This reads YouTube's information about a video (title, channel, ratings,
 * length). It does not watch the video, so it does not replace a person
 * previewing it.
 */
import { avoidPattern } from "./check-profile.js";

export const ENDPOINT = "https://www.googleapis.com/youtube/v3/videos";
export const TIMEOUT_MS = 8000;
const BATCH = 50;

export const HONESTY =
  "This screens YouTube's information about the video (age restriction, made-for-kids setting, length, channel, title and description). It does not watch the video: preview it yourself before using it with children.";

export function apiKey(env = process.env) {
  const key = String((env && env.YOUTUBE_API_KEY) || "").trim();
  return key || null;
}

/** Take the key (and anything shaped like one) out of text. */
export function scrub(text, key) {
  let out = String(text);
  if (key) {
    out = out.split(key).join("[key removed]");
  }
  return out.replace(/AIza[\w-]{20,}/g, "[key removed]");
}

/** ISO 8601 duration (PT1H2M3S) in seconds, or null. */
export function durationSeconds(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    String(iso || ""),
  );
  if (!m) {
    return null;
  }
  const [, d, h, min, sec] = m.map((v) => Number(v || 0));
  return d * 86400 + h * 3600 + min * 60 + sec;
}

const minutes = (seconds) => Math.round((seconds / 60) * 10) / 10;

/**
 * Judge one videos.list item (or undefined, when YouTube returned none)
 * against a video policy's data.
 */
export function evaluateVideo(id, item, policy) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok, detail });
  if (!policy.allow_videos) {
    check("videos-allowed", false, "This video policy allows no videos.");
  }
  if (!item) {
    check(
      "found",
      false,
      "YouTube has no public video with this id: it may be private, deleted or mistyped.",
    );
    return finish(id, undefined, checks);
  }
  const snippet = item.snippet || {};
  const status = item.status || {};
  const details = item.contentDetails || {};

  const rating = (details.contentRating || {}).ytRating;
  check(
    "age-restricted",
    rating !== "ytAgeRestricted",
    rating === "ytAgeRestricted"
      ? "The video is age-restricted by YouTube."
      : "Not marked age-restricted (YouTube doesn't always mark every adult video).",
  );
  const kids = status.madeForKids;
  if (policy.require_made_for_kids) {
    check(
      "made-for-kids",
      kids === true,
      kids === true
        ? "Marked made for kids."
        : "Not marked made for kids, which this policy requires.",
    );
  } else {
    check(
      "made-for-kids",
      true,
      kids === true
        ? "Marked made for kids."
        : "Not marked made for kids (not required).",
    );
  }
  check(
    "embeddable",
    status.embeddable === true,
    status.embeddable === true
      ? "The owner allows embedding."
      : "The owner does not allow embedding, so it won't play on the site.",
  );
  const privacy = status.privacyStatus;
  check(
    "privacy",
    privacy === "public" || privacy === "unlisted",
    privacy === "public"
      ? "Public."
      : privacy === "unlisted"
        ? "Unlisted: anyone with the link can watch, and the owner could remove it."
        : "Privacy status is " + (privacy || "unknown") + ", not public.",
  );
  const seconds = durationSeconds(details.duration);
  if (policy.max_minutes > 0) {
    if (seconds === null) {
      check("duration", false, "YouTube gave no usable length.");
    } else {
      check(
        "duration",
        seconds <= policy.max_minutes * 60,
        "Length " +
          minutes(seconds) +
          " minutes; this policy allows up to " +
          policy.max_minutes +
          ".",
      );
    }
  } else if (seconds !== null) {
    check(
      "duration",
      true,
      "Length " + minutes(seconds) + " minutes (no limit).",
    );
  }
  const channelId = snippet.channelId || "";
  const blocked = policy.blocked_channel_ids.includes(channelId);
  check(
    "channel-blocked",
    !blocked,
    blocked
      ? "The channel (" +
          (snippet.channelTitle || channelId) +
          ") is on the blocked list."
      : "Channel is not blocked.",
  );
  if (policy.approved_channel_ids.length) {
    const approved = policy.approved_channel_ids.includes(channelId);
    check(
      "channel-approved",
      approved,
      approved
        ? "The channel is on the approved list."
        : "The channel (" +
            (snippet.channelTitle || channelId) +
            ") is not on this policy's approved list.",
    );
  }
  const fields = [
    ["title", snippet.title],
    ["description", snippet.description],
    ["tags", (snippet.tags || []).join(" , ")],
  ];
  const found = [];
  for (const word of policy.avoid_words) {
    const pattern = avoidPattern(word);
    const where = fields.filter(([, text]) => text && pattern.test(text));
    if (where.length) {
      found.push(
        '"' + word + '" in the ' + where.map(([f]) => f).join(" and "),
      );
    }
  }
  check(
    "avoid-words",
    found.length === 0,
    found.length
      ? "Uses words to avoid: " + found.join("; ") + "."
      : "No words to avoid.",
  );
  return finish(id, snippet, checks);
}

function finish(id, snippet, checks) {
  const failed = checks.filter((c) => !c.ok);
  return {
    id,
    url: "https://www.youtube.com/watch?v=" + id,
    title: snippet && snippet.title ? snippet.title.slice(0, 200) : "",
    channel:
      snippet && snippet.channelTitle ? snippet.channelTitle.slice(0, 200) : "",
    status: failed.length ? "fail" : "pass",
    reasons: failed.map((c) => c.detail),
    checks,
  };
}

function notChecked(id, reason) {
  return {
    id,
    url: "https://www.youtube.com/watch?v=" + id,
    title: "",
    channel: "",
    status: "not_checked",
    reasons: [reason],
    checks: [],
  };
}

export const NO_KEY = "not checked: no API key configured";

function onYourListOnly(id) {
  return {
    id,
    url: "https://www.youtube.com/watch?v=" + id,
    title: "",
    channel: "",
    status: "approved_unchecked",
    reasons: [
      "on your list of videos, but not screened (no API key configured). Preview it yourself before using it",
    ],
    checks: [
      { name: "on-your-list", ok: true, detail: "On the person's list." },
    ],
  };
}

function notOnYourList(id) {
  return {
    id,
    url: "https://www.youtube.com/watch?v=" + id,
    title: "",
    channel: "",
    status: "fail",
    reasons: [
      "This video is not on the list of videos the person gave. Use only their videos, or ask them to add it.",
    ],
    checks: [
      {
        name: "on-your-list",
        ok: false,
        detail: "Not on the person's list of videos.",
      },
    ],
  };
}

/**
 * Check videos (by id) against a video policy's data. Never throws: a
 * problem reaching YouTube comes back as "not_checked" for each video.
 *
 * options.approved: the ids on the person's own list of videos (from a file
 * they supplied). When given, a video not on it fails, and with no API key a
 * video on it passes unscreened ("approved_unchecked"): the server can't
 * look at it, so the person vouches for it and must preview it.
 * @returns {Promise<Array>} one result per distinct id, in order
 */
export async function checkVideos(ids, policy, options = {}) {
  const distinct = [...new Set(ids)];
  if (!policy.allow_videos) {
    // no lookup needed: none are allowed
    return distinct.map((id) => evaluateVideo(id, undefined, policy));
  }
  const approved = options.approved ? new Set(options.approved) : null;
  const results = new Map();
  if (approved) {
    for (const id of distinct) {
      if (!approved.has(id)) {
        results.set(id, notOnYourList(id));
      }
    }
  }
  const toLookUp = distinct.filter((id) => !results.has(id));
  if (toLookUp.length) {
    const looked = await lookUp(toLookUp, policy, options, Boolean(approved));
    looked.forEach((result) => results.set(result.id, result));
  }
  return distinct.map((id) => results.get(id));
}

async function lookUp(distinct, policy, options, listed) {
  const key = "key" in options ? options.key : apiKey();
  if (!key) {
    return distinct.map((id) =>
      listed ? onYourListOnly(id) : notChecked(id, NO_KEY),
    );
  }
  const doFetch = options.fetch || globalThis.fetch;
  const items = new Map();
  try {
    for (let i = 0; i < distinct.length; i += BATCH) {
      const url = new URL(ENDPOINT);
      url.searchParams.set("part", "snippet,contentDetails,status");
      url.searchParams.set("id", distinct.slice(i, i + BATCH).join(","));
      url.searchParams.set("maxResults", String(BATCH));
      const response = await doFetch(url, {
        headers: { "x-goog-api-key": key, accept: "application/json" },
        signal: AbortSignal.timeout(options.timeoutMs || TIMEOUT_MS),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const why =
          (body.error &&
            body.error.errors &&
            body.error.errors[0] &&
            body.error.errors[0].reason) ||
          (body.error && body.error.status) ||
          "error";
        throw new Error(
          "YouTube answered " + response.status + " (" + why + ")",
        );
      }
      for (const item of body.items || []) {
        items.set(item.id, item);
      }
    }
  } catch (error) {
    const reason =
      "not checked: couldn't reach the YouTube API (" +
      scrub(
        error && error.name === "TimeoutError"
          ? "timed out"
          : (error && error.message) || "error",
        key,
      ).slice(0, 200) +
      ")";
    return distinct.map((id) => notChecked(id, reason));
  }
  return distinct.map((id) => evaluateVideo(id, items.get(id), policy));
}
