/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Finds the YouTube video id in an address or a bare id. Only ever returns an
 * 11-character id, so nothing else a person typed can travel any further.
 */
const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** Is this address on a YouTube host? */
export function isYoutubeAddress(value) {
  try {
    const url = new URL(String(value).trim());
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      HOSTS.has(url.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

/**
 * @param {string} value a YouTube address (watch, youtu.be, embed, shorts,
 *   live) or a bare 11-character id
 * @returns {string|null}
 */
export function parseVideoId(value) {
  const text = String(value || "").trim();
  if (ID.test(text)) {
    return text;
  }
  if (!isYoutubeAddress(text)) {
    return null;
  }
  const url = new URL(text);
  let candidate;
  if (url.hostname.toLowerCase() === "youtu.be") {
    candidate = url.pathname.split("/")[1];
  } else if (url.pathname === "/watch") {
    candidate = url.searchParams.get("v");
  } else {
    const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/);
    candidate = match ? match[1] : null;
  }
  return candidate && ID.test(candidate) ? candidate : null;
}
