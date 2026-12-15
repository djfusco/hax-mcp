/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * The in-chat preview of a make_site site (MCP Apps: a ui:// resource of
 * type text/html;profile=mcp-app that hosts such as Claude draw in a
 * sandboxed frame beside the tool's answer).
 *
 * The resource is a small fixed page. Its script, public/preview/preview.js,
 * is served from this server's own origin and reads the site from the tool
 * result's structuredContent.preview, which make_site fills from what it
 * built. Rules the preview keeps (SECURITY.md):
 * - Page HTML is sanitized before it is drawn: no scripts, no event
 *   handlers, no javascript:, vbscript: or data: addresses, HAX elements and
 *   plain HTML only.
 * - HAX elements load only from the HAX CDN, and only the ones this server
 *   names from its own element list (elementImports below).
 * - Open in Make opens only this server's own /make/ link, through the
 *   host, which asks the person first.
 */

export const PREVIEW_URI = "ui://hax/site-preview.html";
export const HAX_CDN = "https://cdn.hax.cloud";

// what a catalog import may look like to be loaded from the CDN
export const IMPORT_PATH =
  /^@haxtheweb\/[a-z0-9-]+\/(?:[a-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.js$/;

/**
 * The HAX element modules a preview of these pages needs: one per custom
 * element tag that is in the element list, plus d-d-d for the design system.
 * @param {string[]} htmls page bodies
 * @param {Map<string, {import: string}>} elementByTag
 */
export function elementImports(htmls, elementByTag) {
  const imports = new Set(["@haxtheweb/d-d-d/d-d-d.js"]);
  const tag = /<([a-z][a-z0-9]*-[a-z0-9-]*)[\s/>]/gi;
  for (const html of htmls) {
    for (const match of String(html).matchAll(tag)) {
      const element = elementByTag.get(match[1].toLowerCase());
      if (element && IMPORT_PATH.test(element.import)) {
        imports.add(element.import);
      }
    }
  }
  return [...imports].slice(0, 120);
}

/**
 * What the frame may load: this server (the preview script), the HAX CDN
 * (elements, DDD, theme thumbnails) and video hosts video-player embeds.
 */
export function previewCsp(publicOrigin) {
  const own = new URL(publicOrigin).origin;
  return {
    resourceDomains: [own, HAX_CDN],
    connectDomains: [HAX_CDN],
    frameDomains: [
      "https://www.youtube-nocookie.com",
      "https://www.youtube.com",
      "https://player.vimeo.com",
    ],
  };
}

/**
 * The page the host draws. It holds no site: the site arrives as the tool
 * result, so this page is the same for every call.
 */
export function previewHtml(publicOrigin) {
  const script = new URL("/preview/preview.js", publicOrigin).href;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>HAX site preview</title>
    <style>
      :root { color-scheme: light dark; }
      html, body { margin: 0; }
      body {
        font-family: var(--ddd-font-navigation, system-ui, sans-serif);
        background: light-dark(var(--ddd-theme-default-white, #fff), var(--ddd-theme-default-coalyGray, #262626));
        color: light-dark(var(--ddd-theme-default-coalyGray, #262626), var(--ddd-theme-default-white, #fff));
      }
      #preview { display: flex; flex-direction: column; height: 640px; }
      header {
        display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
        padding: 12px 16px;
        border-bottom: 1px solid light-dark(var(--ddd-theme-default-limestoneGray, #ccc), var(--ddd-theme-default-slateGray, #666));
      }
      header img { width: 64px; height: 40px; object-fit: cover; border-radius: 4px; }
      header .site { flex: 1 1 200px; min-width: 0; }
      header h1 { font-size: 18px; margin: 0; }
      header p { font-size: 13px; margin: 2px 0 0; }
      .body { display: flex; flex: 1; min-height: 0; }
      nav { width: 220px; flex: none; overflow: auto; padding: 8px; border-right: 1px solid light-dark(var(--ddd-theme-default-limestoneGray, #ccc), var(--ddd-theme-default-slateGray, #666)); }
      nav ol { list-style: none; margin: 0; padding: 0; }
      nav button {
        display: block; width: 100%; text-align: start; font: inherit; font-size: 14px;
        padding: 6px 8px; margin: 2px 0; border: 0; border-radius: 4px; cursor: pointer;
        background: none; color: inherit;
      }
      nav button[aria-current="page"] {
        background: light-dark(var(--ddd-theme-default-skyLight, #e6f2fa), var(--ddd-theme-default-potentialMidnight, #001e44));
        font-weight: 700;
      }
      nav button:focus-visible, header button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      main { flex: 1; overflow: auto; padding: 16px 24px; }
      main > h2.page-title { margin-top: 0; }
      .note { font-size: 13px; padding: 8px 16px; margin: 0; }
      #problem[hidden], #preview[hidden] { display: none; }
      @media (max-width: 560px) {
        /* on a phone the page grows with its content and the frame with it */
        #preview { height: auto; }
        main { overflow: visible; }
        .body { flex-direction: column; }
        nav { width: auto; max-height: 140px; border-right: 0; border-bottom: 1px solid light-dark(var(--ddd-theme-default-limestoneGray, #ccc), var(--ddd-theme-default-slateGray, #666)); }
      }
    </style>
    <script type="module" src="${script}"></script>
  </head>
  <body>
    <p id="waiting" class="note" role="status">Getting the preview ready…</p>
    <div id="preview" hidden>
      <header>
        <img id="theme-image" alt="" hidden />
        <div class="site">
          <h1 id="site-title"></h1>
          <p id="site-meta"></p>
        </div>
        <span id="open-slot"></span>
      </header>
      <div class="body">
        <nav aria-label="Pages"><ol id="pages"></ol></nav>
        <main id="page" tabindex="-1"></main>
      </div>
      <p class="note" id="footnote"></p>
    </div>
    <p id="problem" class="note" role="alert" hidden></p>
  </body>
</html>
`;
}
