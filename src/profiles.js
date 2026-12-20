/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Course profiles: audience, faith and video policy, kept as YAML files in
 * profiles/ so a person who isn't a programmer can copy and edit one. They
 * are read from disk when the server starts, like data/*.json: bundled with
 * the deploy, never fetched. A file that is broken is left out and reported
 * (problems), so one typo doesn't take the server down.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";

export const PROFILES_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "profiles",
);
export const KINDS = ["audience", "faith", "video_policy"];
const MAX_FILE_BYTES = 20000;

const words = z.array(z.string().min(1).max(100)).max(500).default([]);
const lines = z.array(z.string().min(1).max(500)).max(50).default([]);

const SCHEMAS = {
  audience: z.strictObject({
    title: z.string().min(1).max(100),
    description: z.string().max(500).default(""),
    reading_level: z.strictObject({
      target_grade: z.number().min(0).max(20),
      max_grade: z.number().min(0).max(20),
    }),
    max_sentence_words: z.number().int().min(3).max(200),
    tone: z.string().max(1000).default(""),
    required_elements: lines,
    avoid_words: words,
  }),
  faith: z.strictObject({
    title: z.string().min(1).max(100),
    default: z.boolean().default(false),
    draft: z.boolean().default(false),
    bible_translation: z.string().min(1).max(30),
    include: lines,
    avoid: lines,
    avoid_words: words,
    deeper_questions: z.string().max(2000).default(""),
  }),
  video_policy: z.strictObject({
    title: z.string().min(1).max(100),
    allow_videos: z.boolean(),
    require_made_for_kids: z.boolean().default(false),
    max_minutes: z.number().min(0).max(1000).default(0),
    approved_channel_ids: z
      .array(z.string().regex(/^UC[\w-]{22}$/, "is not a channel ID (UC…)"))
      .max(500)
      .default([]),
    blocked_channel_ids: z
      .array(z.string().regex(/^UC[\w-]{22}$/, "is not a channel ID (UC…)"))
      .max(500)
      .default([]),
    avoid_words: words,
  }),
};

function describeIssue(issue) {
  const where = issue.path.length ? issue.path.join(".") : "the file";
  return where + ": " + issue.message;
}

/**
 * Read every profile in a folder with one sub-folder per kind.
 * @returns {{ profiles: Object, problems: string[] }} profiles[kind] is a
 *   Map of id to { id, kind, title, data, yaml }
 */
export function loadProfiles(dir = PROFILES_DIR) {
  const profiles = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
  const problems = [];
  for (const kind of KINDS) {
    const folder = path.join(dir, kind);
    let files;
    try {
      files = fs.readdirSync(folder).sort();
    } catch {
      problems.push(kind + ": the folder profiles/" + kind + " is missing.");
      continue;
    }
    for (const file of files) {
      if (!/\.ya?ml$/.test(file)) {
        continue;
      }
      const id = file.replace(/\.ya?ml$/, "");
      const label = "profiles/" + kind + "/" + file;
      if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)) {
        problems.push(
          label +
            ": the file name must be lowercase letters, numbers and dashes (for example my-class.yaml).",
        );
        continue;
      }
      try {
        const full = path.join(folder, file);
        if (fs.statSync(full).size > MAX_FILE_BYTES) {
          problems.push(label + ": the file is too big.");
          continue;
        }
        const text = fs.readFileSync(full, "utf8");
        const parsed = SCHEMAS[kind].safeParse(parse(text));
        if (!parsed.success) {
          problems.push(
            label + ": " + parsed.error.issues.map(describeIssue).join("; "),
          );
          continue;
        }
        const data = parsed.data;
        if (
          kind === "audience" &&
          data.reading_level.target_grade > data.reading_level.max_grade
        ) {
          problems.push(
            label + ": target_grade can't be higher than max_grade.",
          );
          continue;
        }
        profiles[kind].set(id, {
          id,
          kind,
          title: data.title,
          data,
          yaml: text,
        });
      } catch (error) {
        problems.push(label + ": can't read it (" + error.message + ")");
      }
    }
  }
  const defaults = [...profiles.faith.values()].filter((p) => p.data.default);
  if (defaults.length > 1) {
    problems.push(
      "profiles/faith: more than one file says default: true (" +
        defaults.map((p) => p.id).join(", ") +
        "); using " +
        defaults[0].id +
        ".",
    );
  }
  return { profiles, problems };
}

const loaded = loadProfiles();
export const profiles = loaded.profiles;
export const profileProblems = loaded.problems;

export function getProfile(kind, id, set = profiles) {
  return set[kind].get(id) || null;
}

/** The faith profile used when none is chosen, or null. */
export function defaultFaith(set = profiles) {
  return [...set.faith.values()].find((p) => p.data.default) || null;
}

export function ids(kind, set = profiles) {
  return [...set[kind].keys()];
}
