/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Turns what make_site was given into a HAXcms site (site.json and its
 * pages), and packs that into the #fragment of a link to this server's
 * /make/ page. The page unpacks it in the person's browser, builds the site
 * zip there and hands it to Make with the hax-handoff protocol.
 *
 * Rules this file keeps:
 * - The site is only ever in the link. A browser does not send a fragment to
 *   the server, so the site is never received or stored by mcp.hax.cloud
 *   when the person opens the link.
 * - The site.json it writes passes HAXcms's own import rules
 *   (haxcms-nodejs src/lib/shared/hax-site-check.js; the tests run them).
 * - Page HTML is passed through as given. Make imports the zip through
 *   HAXcms's import route, which sanitizes it like any import, and the /make/
 *   page shows only titles, as text.
 */
import { randomUUID } from "node:crypto";
import { deflateRawSync } from "node:zlib";

export const PAYLOAD_VERSION = 1;
export const LIMITS = Object.freeze({
  maxPages: 100,
  maxTitle: 200,
  maxDescription: 1000,
  maxPageHtml: 200000,
  // characters in the packed fragment; long links still open in every
  // current browser, but the chat has to carry them too
  maxFragment: 200000,
  // levels below the top of the menu
  maxDepth: 5,
});
export const DEFAULT_THEME = "clean-one";

export class SiteInputError extends Error {}

function slugify(value) {
  // words of letters and digits joined by "-", without regex backtracking
  // on what was typed
  const slug = String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]/)
    .filter(Boolean)
    .join("-")
    .slice(0, 60)
    .split("-")
    .filter(Boolean)
    .join("-");
  return slug || "page";
}

// the site's machine name, as HAXcms names site folders
export function machineName(title) {
  return slugify(title).slice(0, 50) || "site";
}

/**
 * The site.json and page files for a site.
 * @param {Object} input make_site's arguments (already shape-checked)
 * @param {Map<string, Object>} themes theme element -> theme entry
 * @param {Object} [options]
 * @param {() => string} [options.uuid] id source (tests pass a fixed one)
 * @param {number} [options.now] seconds since the epoch
 * @returns {{siteJson: Object, files: Object<string, string>}}
 */
export function buildSite(input, themes, options) {
  const uuid = (options && options.uuid) || randomUUID;
  const now = (options && options.now) || Math.floor(Date.now() / 1000);
  const title = String(input.title || "").trim();
  if (title === "") {
    throw new SiteInputError("The site needs a title.");
  }
  const themeElement = input.theme || DEFAULT_THEME;
  const theme = themes.get(themeElement);
  if (!theme) {
    throw new SiteInputError(
      "There is no theme called " +
        themeElement +
        ". Call list_themes for the themes HAX ships.",
    );
  }
  const pages = Array.isArray(input.pages) ? input.pages : [];
  if (pages.length === 0) {
    throw new SiteInputError("The site needs at least one page.");
  }
  if (pages.length > LIMITS.maxPages) {
    throw new SiteInputError(
      "A site made here can have at most " + LIMITS.maxPages + " pages.",
    );
  }
  const items = [];
  const files = {};
  const usedSlugs = new Set();
  const orderUnder = new Map();
  pages.forEach((page, i) => {
    const pageTitle = String(page.title || "").trim();
    if (pageTitle === "") {
      throw new SiteInputError("Page " + (i + 1) + " needs a title.");
    }
    let parent = null;
    if (page.parent !== undefined && page.parent !== null) {
      if (
        !Number.isInteger(page.parent) ||
        page.parent < 0 ||
        page.parent >= i
      ) {
        throw new SiteInputError(
          "Page " +
            (i + 1) +
            " (" +
            pageTitle +
            "): parent must be the number of an earlier page in the list, counting from 0.",
        );
      }
      parent = items[page.parent];
    }
    const indent = parent ? parent.indent + 1 : 0;
    if (indent > LIMITS.maxDepth) {
      throw new SiteInputError(
        "Page " +
          (i + 1) +
          " (" +
          pageTitle +
          ") is nested more than " +
          LIMITS.maxDepth +
          " levels deep.",
      );
    }
    const own = slugify(pageTitle);
    const base = parent ? parent.slug + "/" + own : own;
    let slug = base;
    for (let n = 2; usedSlugs.has(slug); n++) {
      slug = base + "-" + n;
    }
    usedSlugs.add(slug);
    const parentId = parent ? parent.id : null;
    const order = orderUnder.get(parentId) || 0;
    orderUnder.set(parentId, order + 1);
    const id = "item-" + uuid();
    const location = "pages/" + id + "/index.html";
    items.push({
      id,
      indent,
      location,
      slug,
      order,
      parent: parentId,
      title: pageTitle.slice(0, LIMITS.maxTitle),
      description: "",
      metadata: {
        published: true,
        hideInMenu: false,
        created: now,
        updated: now,
      },
    });
    files[location] = String(page.html || "");
  });
  const siteJson = {
    id: uuid(),
    title: title.slice(0, LIMITS.maxTitle),
    author: "",
    description: String(input.description || "").slice(
      0,
      LIMITS.maxDescription,
    ),
    license: "by-sa",
    metadata: {
      author: {},
      site: {
        name: machineName(title),
        settings: {
          lang: "en-US",
          publishPagesOn: true,
          canonical: true,
        },
        created: now,
        updated: now,
      },
      theme: {
        element: theme.element,
        path: theme.path,
        name: theme.name,
        variables: {},
      },
      node: { fields: {} },
      platform: {},
    },
    items,
  };
  return { siteJson, files };
}

/**
 * Pack a site into a link fragment: deflate-raw, then base64url.
 * @returns {string}
 */
export function packSite(built, kitId) {
  const json = JSON.stringify({
    v: PAYLOAD_VERSION,
    kit: kitId,
    site: built.siteJson,
    files: built.files,
  });
  return deflateRawSync(Buffer.from(json, "utf8"), { level: 9 }).toString(
    "base64url",
  );
}

/**
 * The /make/ link for a site, or a SiteInputError when it is too big for a
 * link.
 */
export function makeLink(publicOrigin, built, kitId) {
  const packed = packSite(built, kitId);
  if (packed.length > LIMITS.maxFragment) {
    throw new SiteInputError(
      "This site is too big to send in one link (" +
        packed.length +
        " characters packed, the most is " +
        LIMITS.maxFragment +
        "). Make it with fewer or shorter pages, then add the rest in Make.",
    );
  }
  return new URL("/make/", publicOrigin).href + "#" + packed;
}
