/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * The check_video tool: one YouTube video against a video policy, using the
 * YouTube Data API (src/youtube.js). Along with check_site's video lookup, it
 * is the only thing in this server that reaches another address while
 * answering a request, so it is annotated openWorldHint: true (SECURITY.md).
 */
import { z } from "zod";
import { getProfile, ids } from "./profiles.js";
import { HONESTY, checkVideos } from "./youtube.js";
import { parseVideoId } from "./video-id.js";

export const checkShape = z.object({
  name: z.string(),
  ok: z.boolean(),
  detail: z.string(),
});

export const resultShape = {
  id: z.string(),
  url: z.string(),
  title: z.string(),
  channel: z.string(),
  status: z.enum(["pass", "fail", "not_checked"]),
  reasons: z.array(z.string()),
  checks: z.array(checkShape),
};

export function registerVideoTool(server) {
  server.registerTool(
    "check_video",
    {
      title: "Check a YouTube video against a video policy",
      description:
        "Check one YouTube video before putting it in a course: age restriction, made-for-kids, embeddable, public or unlisted, length, approved or blocked channel, and words to avoid in its title, description and tags, as a video policy (strict, standard or off, see profiles://index) sets them. Returns pass, fail with each reason, or not checked (no API key, or YouTube couldn't be reached). It screens YouTube's information about the video only; it does not watch it, so the person must still preview it. Contacts YouTube's API.",
      inputSchema: {
        url_or_id: z
          .string()
          .min(1)
          .max(500)
          .describe(
            "The video's YouTube address (watch, youtu.be, embed) or its 11-character id.",
          ),
        video_policy: z
          .string()
          .min(1)
          .max(60)
          .describe("Video policy id: strict, standard or off."),
      },
      outputSchema: { ...resultShape, note: z.string() },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ url_or_id, video_policy }) => {
      const policy = getProfile("video_policy", video_policy);
      if (!policy) {
        return {
          content: [
            {
              type: "text",
              text:
                'There is no video policy called "' +
                video_policy +
                '". Choose one of: ' +
                ids("video_policy").join(", ") +
                ".",
            },
          ],
          isError: true,
        };
      }
      const id = parseVideoId(url_or_id);
      if (!id) {
        return {
          content: [
            {
              type: "text",
              text: "That isn't a YouTube address or video id. Use an address like https://www.youtube.com/watch?v=… or the 11-character id.",
            },
          ],
          isError: true,
        };
      }
      const [result] = await checkVideos([id], policy.data);
      const summary =
        result.status === "pass"
          ? "PASS: the video meets the " + policy.id + " policy."
          : result.status === "fail"
            ? "FAIL: " + result.reasons.join(" ")
            : result.reasons[0] + ".";
      const structured = { ...result, note: HONESTY };
      return {
        content: [
          {
            type: "text",
            text: summary + "\n\n" + JSON.stringify(structured, null, 2),
          },
        ],
        structuredContent: structured,
      };
    },
  );
}
