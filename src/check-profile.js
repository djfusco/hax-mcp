/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * check_site's course rules: what in a draft's pages doesn't fit the audience,
 * faith and video policy profiles chosen. Offline: it reads the pages and the
 * profiles only. Finding a YouTube video's own details is src/youtube.js.
 *
 * These rules guide the writing. A reading grade is an estimate, a
 * translation is only seen where the page names one, and nothing here can
 * verify doctrine; the output says so (see notChecked).
 */
import { Parser } from "htmlparser2";
import { analyze, textOf } from "./readability.js";
import { isYoutubeAddress, parseVideoId } from "./video-id.js";

// translations a scripture reference might name
const TRANSLATIONS = [
  "KJV",
  "NKJV",
  "NIV",
  "ESV",
  "NASB",
  "NLT",
  "CSB",
  "HCSB",
  "RSV",
  "NRSV",
  "NAB",
  "NABRE",
  "DRA",
  "DRBA",
  "MSG",
  "AMP",
  "WEB",
  "CEV",
  "GNT",
  "NET",
  "ICB",
  "NCV",
  "ERV",
];
const TRANSLATION = TRANSLATIONS.join("|");
// "(NIV)" or "John 3:16, NIV": a name given to a translation
const BOOK =
  "(?:[123] ?)?(?:Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Samuel|Kings|Chronicles|Ezra|Nehemiah|Esther|Job|Psalms?|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|Timothy|Titus|Philemon|Hebrews|James|Peter|Jude|Revelation)";
const REFERENCE_WITH_TRANSLATION = new RegExp(
  "\\b" +
    BOOK +
    "\\s+\\d{1,3}(?::\\d{1,3}(?:[-–]\\d{1,3})?)?\\s*(?:,\\s*|\\(\\s*|\\s+)(" +
    TRANSLATION +
    ")\\b",
  "g",
);
const PAREN_TRANSLATION = new RegExp(
  "\\(\\s*(" + TRANSLATION + ")\\s*\\)",
  "g",
);
const REFERENCE = new RegExp("\\b" + BOOK + "\\s+\\d{1,3}:\\d{1,3}");

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A case-insensitive whole-word pattern for a word or phrase to avoid. */
export function avoidPattern(word) {
  return new RegExp(
    "(?<![\\p{L}\\p{N}])" + escapeRegExp(word) + "(?![\\p{L}\\p{N}])",
    "iu",
  );
}

export const NOT_CHECKED = {
  audience:
    "The audience's required page elements and tone can't be checked by a program; check them yourself.",
  faith:
    "The faith profile guides the writing. A program can't verify doctrine or that a scripture quotation is accurate; ask a person from the tradition to read the course.",
};

/** The videos a page embeds: { id, source } from video-player and iframes. */
export function embeddedVideos(html) {
  const found = [];
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const tag = name.toLowerCase();
        const source =
          tag === "video-player"
            ? attributes.source
            : tag === "iframe"
              ? attributes.src
              : "";
        if (source) {
          found.push({ tag, source: String(source).trim().slice(0, 500) });
        }
      },
    },
    { lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(String(html || ""));
  parser.end();
  return found;
}

/**
 * @param {Array<{title: string, html: string}>} pages
 * @param {{ audience?: Object, faith?: Object, videoPolicy?: Object }} chosen
 *   the profiles' data (loaded by src/profiles.js)
 * @returns {{ problems: Array, videos: Array<{page: number, id: string}>, notChecked: string[] }}
 */
export function checkProfile(pages, chosen) {
  const { audience, faith, videoPolicy } = chosen;
  const problems = [];
  const videos = [];
  const notChecked = [];
  if (audience) {
    notChecked.push(NOT_CHECKED.audience);
  }
  if (faith) {
    notChecked.push(NOT_CHECKED.faith);
  }
  const avoid = [
    ...((audience && audience.avoid_words) || []),
    ...((faith && faith.avoid_words) || []),
  ];
  const avoidPatterns = avoid.map((word) => ({
    word,
    pattern: avoidPattern(word),
  }));
  const wantedTranslation = faith && faith.bible_translation.toUpperCase();

  pages.forEach((page, index) => {
    const add = (severity, rule, message) =>
      problems.push({
        page: index,
        pageTitle: page.title,
        severity,
        rule,
        message,
      });
    const text = textOf(page.html);

    if (audience) {
      const result = analyze(page.html, audience.max_sentence_words);
      if (
        result.grade !== null &&
        result.grade > audience.reading_level.max_grade
      ) {
        add(
          "warning",
          "reading-level",
          "Reading level is about grade " +
            result.grade +
            ", above the audience's limit of grade " +
            audience.reading_level.max_grade +
            " (aim for " +
            audience.reading_level.target_grade +
            "). Use shorter sentences and simpler words. This is an estimate.",
        );
      }
      for (const long of result.longSentences.slice(0, 5)) {
        add(
          "warning",
          "sentence-length",
          "A sentence has " +
            long.words +
            " words; this audience's limit is " +
            audience.max_sentence_words +
            ': "' +
            long.text +
            '"',
        );
      }
    }

    for (const { word, pattern } of avoidPatterns) {
      if (pattern.test(text) || pattern.test(page.title)) {
        add(
          "error",
          "avoid-words",
          'The page uses "' +
            word +
            '", which the chosen profiles say to avoid.',
        );
      }
    }

    if (faith) {
      const named = new Set();
      for (const re of [REFERENCE_WITH_TRANSLATION, PAREN_TRANSLATION]) {
        for (const match of text.matchAll(re)) {
          named.add(match[1].toUpperCase());
        }
      }
      for (const translation of named) {
        if (translation !== wantedTranslation) {
          add(
            "error",
            "scripture-translation",
            "A scripture reference names the " +
              translation +
              ", but this faith profile uses the " +
              faith.bible_translation +
              ". Use " +
              faith.bible_translation +
              " (and only quote verses the person gave you).",
          );
        }
      }
      if (named.size === 0 && REFERENCE.test(text)) {
        add(
          "warning",
          "scripture-translation",
          "The page has scripture references but doesn't name a translation. Add (" +
            faith.bible_translation +
            ") after them so a reader knows which one is used.",
        );
      }
    }

    if (videoPolicy) {
      for (const { tag, source } of embeddedVideos(page.html)) {
        if (!videoPolicy.allow_videos) {
          add(
            "error",
            "video-policy",
            "This video policy allows no videos, but the page has one (" +
              source.slice(0, 100) +
              "). Remove it.",
          );
          continue;
        }
        if (!isYoutubeAddress(source)) {
          add(
            "warning",
            "video-policy",
            "This video isn't from YouTube, so it can't be checked against the video policy: " +
              source.slice(0, 100) +
              ". Preview it yourself, or use a YouTube video.",
          );
          continue;
        }
        const id = parseVideoId(source);
        if (!id) {
          add(
            "error",
            "video-policy",
            "Couldn't find the video's id in " +
              source.slice(0, 100) +
              ". Use its normal address (https://www.youtube.com/watch?v=…).",
          );
          continue;
        }
        if (tag === "iframe") {
          add(
            "error",
            "video-embed",
            "Embed YouTube videos with video-player, not an iframe: HAX removes iframes, and video-player plays through youtube-nocookie.com with related videos turned off (rel=0).",
          );
        }
        videos.push({ page: index, id });
      }
    }
  });
  return { problems, videos, notChecked };
}
