/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Reads the site make_site packed into the link's #fragment (src/site.js
 * packSite): base64url, deflate-raw, JSON { v, kit, site, files }.
 *
 * Rules this file keeps:
 * - Nothing is trusted because it arrived: the version, shapes, sizes and
 *   every file path are checked, and a file is taken only when site.json
 *   names it as a page's location.
 * - Errors are thrown as PayloadError with a message fit to show a person.
 */
export const PAYLOAD_VERSION = 1;
export const MAX_FRAGMENT = 200000;
export const MAX_INFLATED = 25 * 1024 * 1024;
const PAGE_PATH = /^pages\/[A-Za-z0-9_.:-]{1,255}\/index\.html$/;
const KIT_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

export class PayloadError extends Error {}

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) {
    throw new PayloadError(
      "This link is damaged: it has characters a site link never has.",
    );
  }
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "===".slice((base64.length + 3) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function inflate(bytes) {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.length;
    if (size > MAX_INFLATED) {
      await reader.cancel();
      throw new PayloadError("This site is bigger than a site link can carry.");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
}

/**
 * @param {string} fragment location.hash, with or without the leading #
 * @returns {Promise<{kit: string|null, site: Object, files: Object<string, string>}>}
 */
export async function readPayload(fragment) {
  const text = String(fragment || "").replace(/^#/, "");
  if (text === "") {
    throw new PayloadError(
      "This link has no site in it. Ask your assistant to make the site again.",
    );
  }
  if (text.length > MAX_FRAGMENT) {
    throw new PayloadError("This link is longer than a site link can be.");
  }
  let data;
  try {
    data = JSON.parse(await inflate(fromBase64Url(text)));
  } catch (error) {
    if (error instanceof PayloadError) {
      throw error;
    }
    throw new PayloadError(
      "This link is damaged or cut short, so the site in it cannot be read. Copy the whole link, or ask your assistant to make the site again.",
    );
  }
  if (!isPlainObject(data) || data.v !== PAYLOAD_VERSION) {
    throw new PayloadError(
      "This link was made by a different version of the HAX connector. Ask your assistant to make the site again.",
    );
  }
  if (
    !isPlainObject(data.site) ||
    !Array.isArray(data.site.items) ||
    !isPlainObject(data.files)
  ) {
    throw new PayloadError("The site in this link is incomplete.");
  }
  const locations = new Set(
    data.site.items
      .map((item) => (isPlainObject(item) ? item.location : null))
      .filter((location) => typeof location === "string"),
  );
  const files = {};
  for (const name of Object.keys(data.files)) {
    const value = data.files[name];
    if (
      !PAGE_PATH.test(name) ||
      !locations.has(name) ||
      typeof value !== "string"
    ) {
      throw new PayloadError(
        "The site in this link has a file that is not one of its pages.",
      );
    }
    files[name] = value;
  }
  return {
    kit:
      typeof data.kit === "string" && KIT_ID.test(data.kit) ? data.kit : null,
    site: data.site,
    files,
  };
}

/**
 * The zip's entries: site.json, then each page.
 * @returns {Array<{name: string, data: string}>}
 */
export function siteEntries(payload) {
  const entries = [
    { name: "site.json", data: JSON.stringify(payload.site, null, 2) },
  ];
  for (const name of Object.keys(payload.files)) {
    entries.push({ name, data: payload.files[name] });
  }
  return entries;
}
