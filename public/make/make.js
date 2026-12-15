/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * The page a make_site link opens. It reads the site from the link's
 * #fragment, checks it with HAXcms's own import rules (hax-site-check.js,
 * served by Make), builds the site zip here in the browser, and hands it to
 * Make with Make's open-in-hax.js (the hax-handoff protocol,
 * https://github.com/haxtheweb/issues/issues/3405). Make asks the person
 * before it takes the site.
 *
 * Rules this file keeps:
 * - The site never leaves this tab except to the Make named in the page's
 *   hax-make-origin meta tag, and only after the person presses the button
 *   and Make's own prompt.
 * - Everything from the link is shown as text (textContent), never as HTML.
 * - The offer names this page without its fragment, so the site is not
 *   copied into the offer's generator address.
 * - The HAX elements (hax.js) only draw the page; it still works without
 *   them.
 */
import { readPayload, siteEntries, PayloadError } from "./payload.js";
import { zipStore } from "./zip.js";
import { ready as haxElements } from "../hax.js";

const MAKE_ORIGIN = new URL(
  document.querySelector('meta[name="hax-make-origin"]').content,
).origin;

const ERRORS = {
  declined:
    "You chose not to open the site in Make. Press the button again whenever you like.",
  "too-large": "The site is too big for Make to take in one go.",
  "not-a-zip": "The site could not be packed for Make.",
  "invalid-site":
    "Make could not read this site. Ask your assistant to make it again.",
  timeout: "Make did not answer in time. Press the button to try again.",
  "import-failed":
    "Make could not import the site. Press the button to try again.",
  "license-forbids-remix": "The site's license does not allow remixing.",
  "popup-blocked":
    "Your browser blocked the new tab. Allow pop-ups for this page, then press the button again.",
  closed:
    "The Make tab was closed before the site arrived. Press the button to try again.",
};

const byId = (id) => document.getElementById(id);

function show(id) {
  for (const section of ["loading", "ready", "problem"]) {
    byId(section).hidden = section !== id;
  }
}

function problem(message, details) {
  byId("problem-message").textContent = message;
  const list = byId("problem-details");
  list.replaceChildren();
  for (const detail of details || []) {
    const li = document.createElement("li");
    li.textContent = detail;
    list.append(li);
  }
  list.hidden = !details || details.length === 0;
  show("problem");
  byId("problem-heading").focus();
}

function pageTree(items) {
  const byParent = new Map();
  for (const item of items) {
    const key = item.parent || "";
    if (!byParent.has(key)) {
      byParent.set(key, []);
    }
    byParent.get(key).push(item);
  }
  const build = (parent) => {
    const children = (byParent.get(parent) || [])
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    if (children.length === 0) {
      return null;
    }
    const ul = document.createElement("ul");
    for (const child of children) {
      const li = document.createElement("li");
      li.textContent = String(child.title || child.slug || child.id);
      const sub = build(child.id);
      if (sub) {
        li.append(sub);
      }
      ul.append(li);
    }
    return ul;
  };
  return build("") || document.createElement("ul");
}

async function loadScript(src) {
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("could not load " + src));
    document.head.append(script);
  });
}

async function start(fragment) {
  let payload;
  try {
    payload = await readPayload(fragment);
  } catch (error) {
    problem(
      error instanceof PayloadError
        ? error.message
        : "This link could not be read.",
    );
    return;
  }
  const zip = zipStore(siteEntries(payload));
  const title = String(payload.site.title || "Your site");
  try {
    await loadScript(new URL("/hax-site-check.js", MAKE_ORIGIN).href);
    const check = globalThis.HAXSiteCheck.checkHaxSite({
      siteJson: payload.site,
      files: ["site.json"].concat(Object.keys(payload.files)),
      zipBytes: zip.byteLength,
    });
    const errors = check.problems.filter((p) => p.level !== "warning");
    if (errors.length > 0) {
      problem(
        "HAX would not accept this site. Ask your assistant to make it again.",
        errors.map((p) => p.message),
      );
      return;
    }
  } catch (error) {
    console.warn("[hax-connector] site check", error);
    problem(
      "Make could not be reached. Check your connection, then reload this page.",
    );
    return;
  }
  let openInHax;
  try {
    ({ openInHax } = await import(
      new URL("/open-in-hax.js", MAKE_ORIGIN).href
    ));
  } catch (error) {
    console.warn("[hax-connector] open-in-hax", error);
    problem(
      "Make could not be reached. Check your connection, then reload this page.",
    );
    return;
  }
  // the page still works with plain markup if the HAX CDN is slow or away
  await Promise.race([
    haxElements.catch((error) =>
      console.warn("[hax-connector] elements", error),
    ),
    new Promise((resolve) => setTimeout(resolve, 8000)),
  ]);

  byId("site-title").textContent = title;
  const theme =
    payload.site.metadata && payload.site.metadata.theme
      ? payload.site.metadata.theme.name || payload.site.metadata.theme.element
      : "";
  byId("site-theme").textContent = theme ? " · Theme: " + theme : "";
  byId("site-count").textContent =
    payload.site.items.length === 1
      ? "1 page"
      : payload.site.items.length + " pages";
  byId("site-pages").replaceChildren(pageTree(payload.site.items));

  const kit = payload.kit
    ? {
        supplier: new URL(
          "/.well-known/kit-supplier.json",
          globalThis.location.origin,
        ).href,
        id: payload.kit,
      }
    : undefined;
  // a link to Make, so it reads and works as one; pressing it runs the
  // handoff instead of plain navigation
  const button = document.createElement("simple-cta");
  button.setAttribute("label", "Open in Make");
  button.setAttribute("icon", "icons:open-in-new");
  button.setAttribute("link", new URL("/", MAKE_ORIGIN).href);
  button.setAttribute("large", "");
  let busy = false;
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    busy = true;
    button.setAttribute("disabled", "");
    const status = byId("status");
    status.textContent =
      "Waiting for Make. Answer its question in the new tab.";
    let result;
    try {
      result = await openInHax({
        getSite: () => new Blob([zip], { type: "application/zip" }),
        title,
        generator: {
          name: "HAX connector",
          url: new URL("/make/", globalThis.location.origin).href,
        },
        kit,
        target: new URL("/?handoff=1", MAKE_ORIGIN).href,
      });
    } finally {
      busy = false;
      button.removeAttribute("disabled");
    }
    status.textContent = result.ok
      ? "Done. The site is open in Make" +
        (result.name ? " as " + result.name : "") +
        ". You can close this tab."
      : ERRORS[result.error] || "The site could not be opened in Make.";
    if (result.ok) {
      document.querySelector("ddd-steps-list").setAttribute("current", "3");
    }
  });
  byId("open-slot").replaceChildren(button);
  show("ready");
}

// open-in-hax.js names the generator by this page's address. The site (the
// fragment) is kept out of that address: it is read once, kept in this
// tab's sessionStorage so a reload still finds it, and taken out of the
// address bar.
const STORE_KEY = "hax-connector-site";
function takeFragment() {
  const fragment = globalThis.location.hash;
  if (fragment) {
    try {
      globalThis.sessionStorage.setItem(STORE_KEY, fragment);
    } catch (e) {
      // storage can be off; a reload then needs the link again
    }
    globalThis.history.replaceState(
      null,
      "",
      globalThis.location.pathname + globalThis.location.search,
    );
    return fragment;
  }
  try {
    return globalThis.sessionStorage.getItem(STORE_KEY) || "";
  } catch (e) {
    return "";
  }
}

start(takeFragment());
