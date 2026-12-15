/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * Word search over the snapshot data. Small and predictable on purpose: the
 * lists are a few hundred entries, and an agent can always ask again with
 * other words.
 */

// the words of a text, lower case, at least two characters
export function words(value) {
  return String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
}

/**
 * Rank entries by how well their fields match the query.
 * @param {Array<Object>} entries
 * @param {string} query
 * @param {Object<string, number>} weights field name -> weight; a field may
 *   hold text or a list of text
 * @param {number} limit
 * @returns {Array<Object>} the best matches, best first
 */
export function rank(entries, query, weights, limit) {
  const terms = words(query);
  if (terms.length === 0) {
    return entries.slice(0, limit);
  }
  const phrase = String(query).toLowerCase().trim();
  const scored = [];
  for (const entry of entries) {
    let score = 0;
    let matched = 0;
    for (const term of terms) {
      let best = 0;
      for (const field of Object.keys(weights)) {
        const value = entry[field];
        const fieldWords = words(
          Array.isArray(value) ? value.join(" ") : value,
        );
        if (fieldWords.includes(term)) {
          best = Math.max(best, weights[field] * 2);
        } else if (fieldWords.some((w) => w.startsWith(term))) {
          best = Math.max(best, weights[field]);
        }
      }
      if (best > 0) {
        matched++;
        score += best;
      }
    }
    if (matched === 0) {
      continue;
    }
    // every word found beats some words found; a whole-phrase hit on the
    // first field (tag, title) beats both
    score += matched === terms.length ? 10 : 0;
    const first = entry[Object.keys(weights)[0]];
    if (typeof first === "string" && first.toLowerCase() === phrase) {
      score += 50;
    }
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.entry);
}
