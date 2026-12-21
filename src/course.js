/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Course profiles as MCP resources, and the build_course_site prompt that
 * puts them to work. Read-only: the profiles are files bundled with the
 * server (src/profiles.js), and nothing here fetches anything.
 */
import { z } from "zod";
import {
  KINDS,
  defaultFaith,
  getProfile,
  ids,
  profileProblems,
  profiles,
} from "./profiles.js";

const KIND_TITLES = {
  audience: "Audience profile",
  faith: "Faith profile",
  video_policy: "Video policy",
};
export const DEFAULT_VIDEO_POLICY = "standard";

export function profileUri(kind, id) {
  return "profiles://" + kind + "/" + id;
}

export function registerProfileResources(server, set = profiles) {
  for (const kind of KINDS) {
    for (const profile of set[kind].values()) {
      server.registerResource(
        kind + "-" + profile.id,
        profileUri(kind, profile.id),
        {
          title: KIND_TITLES[kind] + ": " + profile.title,
          description:
            KIND_TITLES[kind] +
            " as a YAML file. Pass its id (" +
            profile.id +
            ") to build_course_site or check_site.",
          mimeType: "application/yaml",
        },
        async (uri) => ({
          contents: [
            {
              uri: uri.href,
              mimeType: "application/yaml",
              text: profile.yaml,
            },
          ],
        }),
      );
    }
  }
  server.registerResource(
    "profiles-index",
    "profiles://index",
    {
      title: "Course profiles: what is available",
      description:
        "The ids of every audience, faith and video policy profile, and which faith profile is the default.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(profileIndex(set), null, 2),
        },
      ],
    }),
  );
  server.registerResource(
    "profiles-problems",
    "profiles://problems",
    {
      title: "Course profile files that could not be loaded",
      description:
        "Mistakes found in the profile files when the server started. Empty when every file loaded.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({ problems: profileProblems }, null, 2),
        },
      ],
    }),
  );
}

export function profileIndex(set = profiles) {
  const dflt = defaultFaith(set);
  return {
    defaultFaith: dflt ? dflt.id : null,
    defaultVideoPolicy: DEFAULT_VIDEO_POLICY,
    ...Object.fromEntries(
      KINDS.map((kind) => [
        kind,
        [...set[kind].values()].map((p) => ({
          id: p.id,
          title: p.title,
          uri: profileUri(kind, p.id),
          ...(p.data.draft ? { draft: true } : {}),
        })),
      ]),
    ),
  };
}

class PromptInputError extends Error {}

function pick(kind, id, set) {
  const found = getProfile(kind, id, set);
  if (!found) {
    throw new PromptInputError(
      "There is no " +
        KIND_TITLES[kind].toLowerCase() +
        ' called "' +
        id +
        '". Choose one of: ' +
        ids(kind, set).join(", ") +
        ".",
    );
  }
  return found;
}

/** The instructions build_course_site gives the model. */
export function coursePromptText({ audience, faith, videoPolicy, topic }) {
  const section = (title, profile) =>
    "### " +
    title +
    " (" +
    profile.id +
    ", " +
    profileUri(profile.kind, profile.id) +
    ")\n\n```yaml\n" +
    profile.yaml.trim() +
    "\n```";
  return [
    "You are helping a teacher or parent build a course website with HAX on the topic: " +
      topic,
    "",
    "The person is not technical. Use plain words, and don't mention tool names to them unless it helps.",
    "",
    "## The profiles for this course",
    "",
    "These are the three profiles chosen. They are also resources you can read again at the addresses shown.",
    "",
    section("Audience", audience),
    "",
    section("Faith", faith),
    "",
    section("Video policy", videoPolicy),
    "",
    faith.data.draft
      ? "**The faith profile is a DRAFT that no one from that tradition has reviewed. Tell the person this before you start, and ask them to review the finished course.**\n"
      : "",
    "## How to work",
    "",
    "1. **Use only the person's materials.** Base every page on the notes, files, links and text they have given you in this conversation or project. Don't add facts, scripture quotations or videos they didn't supply. If something is missing, ask. If they have given you nothing yet, ask for it first.",
    "2. **Show an outline and wait.** Give a short outline: page titles, one line each, and which of their materials each page uses. Stop and wait for the person to approve or change it. Don't write pages before they say yes.",
    "3. **Write the pages** as HTML for make_site. Follow the audience profile's reading level, sentence length, tone and required elements. Follow the faith profile's include, avoid and deeper-questions guidance, and use its Bible translation for every scripture reference, written like \"John 3:16 (" +
      faith.data.bible_translation +
      ')". Put only videos the person gave you in a video-player element (get_element video-player shows how).',
    '4. **Run check_site** on all the pages with audience "' +
      audience.id +
      '", faith "' +
      faith.id +
      '" and video_policy "' +
      videoPolicy.id +
      '". Fix every error and every warning it reports, then run it again until it is clean. If the person gave you a list of videos (a file or links), pass every address from it as approved_videos each time, so a video that is not theirs fails. If a video fails, say why in plain words and ask the person for a different one. If check_site says a video could not be checked, or is on their list but not screened (the server has no YouTube key), tell the person that it was not screened and that they must preview it themselves.',
    "5. **Then call make_site** and give the person the link.",
    "",
    "## Be honest with the person",
    "",
    "- The checks are guides, not guarantees. Reading level is an estimate. Video checks look only at YouTube's information about a video, not at the video itself, so ask the person to preview every video before using it with children.",
    "- The faith profile guides the writing. You can't verify doctrine, so ask a person from the tradition to read the finished course.",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

export function registerCoursePrompt(server, set = profiles) {
  server.registerPrompt(
    "build_course_site",
    {
      title: "Build a course site",
      description:
        "Guide the assistant through building an age-appropriate course site with HAX from the person's own materials: read the chosen profiles, outline and wait for approval, write the pages, check them, fix every issue, then make the site. Read profiles://index for the available ids.",
      argsSchema: z.object({
        audience: z
          .string()
          .min(1)
          .max(60)
          .describe("Audience profile id, such as age-5 or grade-9."),
        topic: z.string().min(1).max(300).describe("What the course is about."),
        faith: z
          .string()
          .max(60)
          .optional()
          .describe(
            "Faith profile id (default: the profile marked default, christian-general).",
          ),
        video_policy: z
          .string()
          .max(60)
          .optional()
          .describe(
            "Video policy id: strict, standard or off (default standard).",
          ),
      }),
    },
    ({ audience, faith, video_policy, topic }) => {
      const fallbackFaith = defaultFaith(set);
      if (!faith && !fallbackFaith) {
        throw new PromptInputError(
          "No faith profile was chosen and none is marked default: true.",
        );
      }
      const text = coursePromptText({
        audience: pick("audience", audience, set),
        faith: faith ? pick("faith", faith, set) : fallbackFaith,
        videoPolicy: pick(
          "video_policy",
          video_policy || DEFAULT_VIDEO_POLICY,
          set,
        ),
        topic,
      });
      return {
        description: "Build a course site about " + topic,
        messages: [{ role: "user", content: { type: "text", text } }],
      };
    },
  );
}
