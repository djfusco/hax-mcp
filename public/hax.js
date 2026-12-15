/**
 * Copyright 2026 The Pennsylvania State University
 * @license Apache-2.0, see LICENSE for full text.
 */
/*
 * The HAX elements these pages use, from the HAX CDN (the same build every
 * HAX site loads): d-d-d turns on the DDD design system for the page, and
 * hax-network-bar, simple-cta and the DDD steps list draw it.
 */
const CDN = "https://cdn.hax.cloud/cdn/build/es6/node_modules/@haxtheweb/";

export const ready = Promise.all(
  [
    "d-d-d/d-d-d.js",
    "hax-network-bar/hax-network-bar.js",
    "simple-cta/simple-cta.js",
    "d-d-d/lib/ddd-steps-list.js",
    "d-d-d/lib/ddd-steps-list-item.js",
  ].map((path) => import(CDN + path)),
);
