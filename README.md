# HAX connector (mcp.hax.cloud)

> **This is a fork.** It is based on [haxtheweb/mcp](https://github.com/haxtheweb/mcp), the HAX connector, and is **not** the official HAX server and not run by the HAX team. It adds [course profiles](#this-fork-course-profiles) for teachers and homeschool parents. Everything else below describes the upstream server it builds on. Licensed Apache-2.0 like upstream; see `LICENSE`.

HAX's remote MCP server. An AI assistant that speaks the [Model Context Protocol](https://modelcontextprotocol.io/), such as Claude, can search HAX and start a site for someone: it writes the pages, or picks one of HAX's starter sites, and hands the person a link that opens the site in [Make](https://browser.hax.cloud/), HAX in the browser. Make asks the person before it takes anything.

- **Address:** `https://mcp.hax.cloud/mcp` (Streamable HTTP, no sign-in)
- **Planned listing:** Anthropic's Connectors Directory ([haxtheweb/issues#3536](https://github.com/haxtheweb/issues/issues/3536))

## Tools

| Tool                  | What it does                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `make_site`           | Builds a HAX site from pages the assistant writes (HTML) and returns a link that opens it in Make; clients with MCP Apps also show a preview                                  |
| `check_site`          | Checks draft pages before `make_site`: alt text, right answers on questions, tags and attributes HAX has. In this fork it can also check them against course profiles (below) |
| `check_video`         | **Fork only.** Checks one YouTube video against a video policy (age restriction, made-for-kids, embeddable, length, channels, words to avoid)                                 |
| `get_element`         | One HAX element's attributes, editor settings and a working example of its markup                                                                                             |
| `list_skeletons`      | HAX's starter sites (blog, online course, portfolio, department, landing page and more)                                                                                       |
| `start_from_skeleton` | A Make link with a skeleton picked and the site name filled in (`?skeleton=&name=`)                                                                                           |
| `remix_site`          | A Make link that opens a published HAX site in its import (`?remix=`)                                                                                                         |
| `search_elements`     | HAX web components by what they do, with gallery demo links                                                                                                                   |
| `list_themes`         | The themes HAX ships; `make_site` takes one by its element name                                                                                                               |
| `search_docs`         | [Learn HAX](https://learn.hax.cloud/) tutorials and [PRAW](https://hax.cloud/) documents                                                                                      |
| `get_install_steps`   | Running HAX in the browser, with the HAX CLI, or on a server                                                                                                                  |

Every tool is annotated read-only and not destructive: tools answer from data bundled with the server or return a link, and nothing anywhere changes until the person opens a link and says yes in Make. Every tool is also closed world, except this fork's `check_video` and `check_site` with a `video_policy`, which ask the YouTube API about a video (see [SECURITY.md](SECURITY.md)).

## How `make_site` gets a site into Make

1. The tool turns the pages into a HAXcms site (`site.json` plus `pages/<id>/index.html`, `src/site.js`) and packs it, deflated and base64url, into the **fragment** of a link to `https://mcp.hax.cloud/make/#…`.
2. When the person opens the link, their browser loads `/make/` without sending the fragment, so the server never receives the site. The page unpacks it, checks it with HAXcms's own import rules (`hax-site-check.js`, served by Make), and builds the site zip in the browser.
3. **Open in Make** hands the zip to Make with Make's `open-in-hax.js`: the [`hax-handoff` protocol](https://github.com/haxtheweb/haxcms-browser#open-in-hax-hand-a-site-over-from-another-website) ([haxtheweb/issues#3405](https://github.com/haxtheweb/issues/issues/3405)). Make names this server in its prompt (it is a [Kit supplier](https://github.com/haxtheweb/kit-schema): `/.well-known/kit-supplier.json`, one Kit per theme), and imports the site through HAXcms's import route, which sanitizes it like any import.

### The preview in the conversation

`make_site` names an [MCP App](https://modelcontextprotocol.io/extensions/apps/overview) resource, `ui://hax/site-preview.html` (`src/preview.js`). Hosts that show MCP Apps, such as Claude, draw it beside the tool's answer: the site's pages drawn with real HAX elements from the HAX CDN, a page list, and **Open in Make**, which opens the same link through the host. The page's script is `public/preview/preview.js`, served from this server; it imports the MCP Apps client and DOMPurify from `public/preview/vendor/`, which `npm run build:public` copies from `node_modules` (not committed). Page HTML is sanitized before it is drawn (SECURITY.md). The theme's own layout, and images from other websites, show once the site is in Make. Clients without MCP Apps get the link as before.

Starting from a skeleton and remixing need no handoff: Make already takes `?skeleton=<name>&name=<site>` and `?remix=<address>`.

## This fork: course profiles

For non-technical teachers and homeschool parents who want an age-appropriate, optionally faith-based course site built with HAX, with the rules kept by the server and not only by the prompt. It adds:

- **Profiles** in [`profiles/`](profiles/README.md), plain YAML files, served as MCP resources (`profiles://audience/age-5`, `profiles://faith/christian-general`, `profiles://video_policy/strict`, `profiles://index`, and `profiles://problems` for files with mistakes):
  - `audience/`: reading grade, longest sentence, tone, page parts. Ships `age-5`, `ages-6-8`, `grade-9`, `college-intro`, `professional`.
  - `faith/`: Bible translation, what to include and avoid, guidance for "go deeper" questions. Ships `christian-general` (the default) and two **placeholders**, `catholic` and `nondenominational-evangelical`, marked "DRAFT – needs review by a member of this tradition".
  - `video_policy/`: `strict`, `standard`, `off`: made-for-kids, longest video, approved and blocked channel ids, words to avoid.
- **The `build_course_site` prompt** (`audience`, `topic`, optional `faith` and `video_policy`). It gives the assistant the chosen profiles and tells it to use only the person's own materials, show an outline and wait for approval, write the pages, run `check_site` with the profiles, fix every issue, and then call `make_site`.
- **More in `check_site`** (all optional; without the new inputs it behaves as before): reading grade and sentence length against the audience (warnings), words to avoid (errors), scripture references that name a different Bible translation than the faith profile's (errors), and every YouTube embed checked against the video policy.
- **`check_video`**: one video against a video policy, using the YouTube Data API v3.

HAX's `video-player` plays YouTube through `youtube-nocookie.com` with related videos off (`rel=0`) whatever address you give it (checked in `@haxtheweb/a11y-media-player` 26.12), so videos go in a `video-player`, which `check_site` requires; an `<iframe>` is an error (HAX removes it on import).

### What the checks can and can't do

- **Video checks screen YouTube's information about a video, not the video.** They can't see what is in it. Always preview a video yourself before using it with children. YouTube doesn't mark every adult video as age-restricted.
- **Faith profiles guide the writing.** Nothing here can verify doctrine or that a quotation is accurate; ask a person from the tradition to read the finished course. A translation mismatch is caught only where the page names a translation, such as "John 3:16 (NIV)".
- **Reading level is an estimate** (Flesch–Kincaid, English text), usually within a grade or so.
- Required page parts and tone in an audience profile are passed to the assistant but can't be checked by a program; `check_site` lists them under `notChecked`.

### Set `YOUTUBE_API_KEY`

Create a key in the Google Cloud console with the **YouTube Data API v3** enabled, and restrict it to that API. Don't restrict it by IP address or website: a server calls it, and Vercel's addresses change. It costs 1 quota unit a call (10,000 a day by default), and `check_site` looks up all of a site's videos in one call.

- **Locally:** `cp .env.example .env`, put your key in `.env` (git ignores it), and run `npm run serve`; it loads `.env`. Tests never read `.env` and never call YouTube.
- **On Vercel:** Project, Settings, Environment Variables, add `YOUTUBE_API_KEY` for Production (and Preview if you use it), then redeploy. Or: `vercel env add YOUTUBE_API_KEY production`.
- **Without a key** videos aren't looked up. If the person gave a list of videos (for example [examples/videos.txt](examples/videos.txt)), the assistant passes it as `approved_videos`: a video on the list is allowed through as "on your list, not screened" (a warning: the person must preview it), and any video not on the list fails. With no list, `check_video` answers `not checked: no API key configured` and `check_site` warns for each video.
- **To stop others using your key,** delete `YOUTUBE_API_KEY` under Project, Settings, Environment Variables, and redeploy. Everything keeps working on people's own video lists, with no YouTube lookups at all. Add the key back when you want the full checks.

The key is sent in a request header, never in an address, and is removed from every answer and error.

### Examples

[examples/README.md](examples/README.md) has prompts to copy (a course from your own PDFs, a list of videos you already picked, no videos, your own faith profile, checking one video) and a [video list template](examples/videos.txt).

### Edit or add profiles

Copy a file in `profiles/` (for example `profiles/audience/grade-9.yaml` to `my-class.yaml`), edit it in any text editor, and restart or redeploy. The file name is its id. A file with a mistake is skipped, and `profiles://problems` says where. Details: [profiles/README.md](profiles/README.md).

### Run and deploy

Run locally as under [Develop](#develop) (`npm ci`, `npm run serve`, and the MCP Inspector at `http://localhost:3000/mcp`). Deploy as under [Deploy (Vercel)](#deploy-vercel); `vercel.json` already ships `profiles/` with the function.

### Keeping it upstreamable

The general parts, with no outside service, are `profiles/`, `src/profiles.js`, `src/readability.js`, `src/course.js` and `src/check-profile.js`. The YouTube parts are `src/youtube.js`, `src/video-tool.js`, `src/video-id.js` and the lookup in `check_site`; they are the only code that makes a request while answering one.

## Where the search data comes from

`npm run build` writes `data/*.json` (`scripts/build-data.mjs`) and then `public/.well-known/kit-supplier.json` (`scripts/build-public.mjs`):

| File                        | Source                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `data/elements.json`        | [webcomponents.hax.cloud/elements-catalog.json](https://webcomponents.hax.cloud/elements-catalog.json)                                         |
| `data/element-details.json` | each HAX-capable element's `haxProperties` (settings, `demoSchema`) from the HAX CDN, and its `custom-elements.json` from webcomponents master |
| `data/skeletons.json`       | haxcms-nodejs main, `src/coreConfig/skeletons/*.json`                                                                                          |
| `data/themes.json`          | haxcms-nodejs main, `src/coreConfig/themes.json` (not hidden)                                                                                  |
| `data/docs.json`            | Learn's and hax.cloud's `site.json` and `llms.txt`, and [PRAW's llms.txt](https://github.com/haxtheweb/praw/blob/main/llms.txt)                |

Vercel runs the build on every deploy, and `.github/workflows/vercel-nightly.yml` asks for a build of main every night, so the data follows HAX without commits here. A source that can't be reached keeps the copy committed in this repository (`--strict` fails instead). The server only reads these files: it fetches nothing while answering a request.

## Develop

Node.js 22 or later.

```bash
npm ci
npm run serve        # http://localhost:3000/ with MCP at /mcp
npm run precheck     # format check, lint, tests
```

The endpoint speaks MCP 2026-07-28 (stateless: no `initialize`, each request names its protocol version) and still answers clients on the 2025 revisions.

Point the MCP Inspector (`npx @modelcontextprotocol/inspector`) at `http://localhost:3000/mcp` with the Streamable HTTP transport. With `npm run serve`, `make_site` links point at the local server and hand sites to the real Make.

The tests run HAXcms's own site zip importer on what `make_site` produces, from a haxcms-nodejs checkout with its dependencies installed:

```bash
git clone --depth 1 https://github.com/haxtheweb/haxcms-nodejs .haxcms-nodejs
(cd .haxcms-nodejs && yarn install --frozen-lockfile --ignore-scripts)
npm test
```

Without it those tests are skipped locally; CI always runs them against haxcms-nodejs main. `HAXCMS_NODEJS_DIR` points at another checkout.

## Deploy (Vercel)

`vercel.json` holds it all: `npm run build`, `public/` as the static output, `api/mcp.js` as the function, `/mcp` rewritten to it, and the security headers. Set the production domain to `mcp.hax.cloud`. Optional environment variables:

- `PUBLIC_ORIGIN`: where this server is served (default `https://mcp.hax.cloud`), used in `make_site` links and the Kit supplier definition
- `MAKE_ORIGIN`: the Make to send people to (default `https://browser.hax.cloud`). A self-hosted copy also changes the `hax-make-origin` meta tag and the `script-src` in `vercel.json`.
- `YOUTUBE_API_KEY` (this fork): lets `check_video` and `check_site` look videos up. Add it under Project, Settings, Environment Variables, and redeploy. See [Set `YOUTUBE_API_KEY`](#set-youtube_api_key).

## Before submitting to the directory

Anthropic's [submission guide](https://claude.com/docs/connectors/building/submission) and [review criteria](https://claude.com/docs/connectors/building/review-criteria). Checklist:

- [ ] Deployed at `https://mcp.hax.cloud/mcp`, with the nightly deploy hook set
- [ ] Every tool exercised in the MCP Inspector
- [ ] Every tool exercised as a custom connector in Claude (Settings, Connectors, Add custom connector)
- [ ] A `make_site` link opened and handed to Make on desktop and phone
- [ ] Submitted from the organization account at claude.ai/directory/manage
- [ ] Listed in the open MCP Registry too (below)

## The open MCP Registry

`server.json` is this server's entry in the [MCP Registry](https://registry.modelcontextprotocol.io), as `io.github.haxtheweb/mcp`: a remote-only entry pointing at `https://mcp.hax.cloud/mcp`, with the same icon the server names in `initialize`. `test/registry.test.mjs` keeps its version, address and icon in step with the server.

To publish, bump the version in `package.json`, `server.json` and `SERVER_VERSION` (`src/server.js`) together, deploy, then run the **mcp-registry** workflow from the Actions tab. It validates `server.json` with the registry's own `mcp-publisher` (pinned and signature-checked) and signs in with GitHub OIDC, so it needs no secret. Give the `mcp-registry` environment a required reviewer so each publish waits for approval.

## Related

- [haxtheweb/haxcms-browser](https://github.com/haxtheweb/haxcms-browser): Make, which this hands sites to
- [haxtheweb/kit-schema](https://github.com/haxtheweb/kit-schema): Kit suppliers and the handoff protocol
- [haxtheweb/haxcms-mcp](https://github.com/haxtheweb/haxcms-mcp): the MCP server for working on sites in a HAXcms you run (separate; needs sign-in)

## License

Apache-2.0. Issues go to the unified queue: [haxtheweb/issues](https://github.com/haxtheweb/issues/issues).
