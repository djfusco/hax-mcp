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
  status: z.enum(["pass", "fail", "not_checked", "approved_unchecked"]),
  reasons: z.array(z.string()),
  checks: z.array(checkShape),
};

export const approvedVideosField = z
  .array(z.string().max(500))
  .max(200)
  .optional()
  .describe(
    "The videos the person gave you (addresses or ids, for example from their video list file). When given, a video not on it fails; and with no YouTube API key a video on it is allowed through unscreened, so the person must preview it.",
  );

/** The ids in a list of addresses or ids; what isn't a video is dropped. */
export function approvedIds(list) {
  return list
    ? list.map((value) => parseVideoId(value)).filter(Boolean)
    : undefined;
}

export function registerVideoTool(server) {
  server.registerTool(
    "check_video",
    {
      title: "Check a YouTube video against a video policy",
      description:
        "Check one YouTube video before putting it in a course: age restriction, made-for-kids, embeddable, public or unlisted, length, approved or blocked channel, and words to avoid in its title, description and tags, as a video policy (strict, standard or off, see profiles://index) sets them. Returns pass, fail with each reason, or not checked (no API key, or YouTube couldn't be reached). It screens YouTube's information about the video only; it does not watch it, so the person must still preview it. If the person gave a list of videos, pass it as approved_videos. Contacts YouTube's API.",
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
        approved_videos: approvedVideosField,
      },
      outputSchema: { ...resultShape, note: z.string() },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ url_or_id, video_policy, approved_videos }) => {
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
      const [result] = await checkVideos([id], policy.data, {
        approved: approvedIds(approved_videos),
      });
      const summary =
        result.status === "pass"
          ? "PASS: the video meets the " + policy.id + " policy."
          : result.status === "fail"
            ? "FAIL: " + result.reasons.join(" ")
            : result.status === "approved_unchecked"
              ? "ON YOUR LIST, NOT SCREENED: " + result.reasons[0] + "."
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
