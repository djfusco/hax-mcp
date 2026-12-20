/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Reading level of page HTML: the Flesch-Kincaid grade, and the longest
 * sentences. A rough guide for English text: syllables are counted by a
 * simple rule, so treat the grade as an estimate (about a grade either way),
 * not a verdict.
 */
import { Parser } from "htmlparser2";

const SKIP = new Set(["script", "style", "code", "pre"]);

/** The readable text of some HTML, with a space between blocks. */
export function textOf(html) {
  const out = [];
  let skip = 0;
  const parser = new Parser(
    {
      onopentag(name) {
        if (SKIP.has(name)) {
          skip++;
        }
        out.push(" ");
      },
      onclosetag(name) {
        if (SKIP.has(name) && skip > 0) {
          skip--;
        }
        out.push(" ");
      },
      ontext(text) {
        if (!skip) {
          out.push(text);
        }
      },
    },
    { lowerCaseTags: true, decodeEntities: true },
  );
  parser.write(String(html || ""));
  parser.end();
  return out.join("").replace(/\s+/g, " ").trim();
}

export function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) {
    return 0;
  }
  if (w.length <= 3) {
    return 1;
  }
  const stripped = w
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  const groups = stripped.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Split text into sentences (on . ! ? and line-like breaks). */
export function sentencesOf(text) {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z]/.test(s));
}

export function wordsOf(sentence) {
  return sentence.match(/[A-Za-z][A-Za-z'’-]*/g) || [];
}

/**
 * @returns {{ words: number, sentences: number, grade: number|null,
 *   longSentences: Array<{text: string, words: number}> }}
 */
export function analyze(html, maxSentenceWords = Infinity) {
  const text = textOf(html);
  const sentences = sentencesOf(text);
  let words = 0;
  let syllables = 0;
  const longSentences = [];
  for (const sentence of sentences) {
    const w = wordsOf(sentence);
    words += w.length;
    syllables += w.reduce((n, word) => n + countSyllables(word), 0);
    if (w.length > maxSentenceWords) {
      longSentences.push({ text: sentence.slice(0, 160), words: w.length });
    }
  }
  // too little text for the formula to mean anything
  if (words < 30 || !sentences.length) {
    return { words, sentences: sentences.length, grade: null, longSentences };
  }
  const grade =
    0.39 * (words / sentences.length) + 11.8 * (syllables / words) - 15.59;
  return {
    words,
    sentences: sentences.length,
    grade: Math.round(Math.max(0, grade) * 10) / 10,
    longSentences,
  };
}
