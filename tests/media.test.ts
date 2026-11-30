import assert from "node:assert/strict";
import { test } from "node:test";

import {
  bookPercent,
  categoriesOf,
  describeProgress,
  nextEpisode,
  nextSeason,
  sortForSection,
  statusChange,
  statusLabel,
  type MediaItem,
} from "@/lib/media";

const item = (over: Partial<MediaItem>): MediaItem => ({
  id: "x",
  kind: "book",
  title: "Meditations",
  creator: null,
  category: null,
  status: "want",
  current_page: null,
  total_pages: null,
  season: null,
  episode: null,
  total_seasons: null,
  started_on: null,
  finished_on: null,
  notes: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  ...over,
});

test("statuses read naturally for each kind", () => {
  assert.equal(statusLabel("book", "active"), "Reading");
  assert.equal(statusLabel("series", "want"), "Want to watch");
  assert.equal(statusLabel("movie", "done"), "Watched");
});

test("a book's progress, in pages and per cent", () => {
  const reading = item({ status: "active", current_page: 40, total_pages: 254 });
  assert.equal(bookPercent(reading), 16);
  assert.equal(describeProgress(reading), "Page 40 of 254 · 16%");
  assert.equal(describeProgress(item({ current_page: 12 })), "Page 12");
  assert.equal(describeProgress(item({ total_pages: 300 })), "300 pages");
  assert.equal(bookPercent(item({ status: "done" })), 100);
  assert.equal(bookPercent(item({ current_page: 500, total_pages: 254 })), 100);
});

test("a series' progress, and moving it on", () => {
  const show = item({ kind: "series", status: "active", season: 2, episode: 5, total_seasons: 4 });
  assert.equal(describeProgress(show), "Season 2 of 4 · Episode 5");
  assert.equal(describeProgress(item({ kind: "series", season: 1, episode: 0 })), "Season 1");
  assert.deepEqual(nextEpisode(show), { season: 2, episode: 6 });
  assert.deepEqual(nextEpisode(item({ kind: "series" })), { season: 1, episode: 1 });
  assert.deepEqual(nextSeason(show), { season: 3, episode: 0 });
});

test("finishing a book puts it on its last page and dates it", () => {
  const reading = item({ status: "active", current_page: 200, total_pages: 254, started_on: "2026-11-01" });
  assert.deepEqual(statusChange(reading, "done", "2026-11-30"), {
    status: "done",
    started_on: "2026-11-01",
    finished_on: "2026-11-30",
    current_page: 254,
  });
  // Starting one stamps the day; marking a movie watched dates both ends.
  assert.equal(statusChange(item({}), "active", "2026-11-30").started_on, "2026-11-30");
  const movie = statusChange(item({ kind: "movie" }), "done", "2026-11-30");
  assert.deepEqual([movie.started_on, movie.finished_on], ["2026-11-30", "2026-11-30"]);
});

test("the list reads as a queue; finished shows the latest first", () => {
  const a = item({ id: "a", created_at: "2026-10-01T00:00:00Z", finished_on: "2026-11-02" });
  const b = item({ id: "b", created_at: "2026-11-01T00:00:00Z", finished_on: "2026-11-20" });
  assert.deepEqual(sortForSection([b, a], "want").map((i) => i.id), ["a", "b"]);
  assert.deepEqual(sortForSection([a, b], "done").map((i) => i.id), ["b", "a"]);
});

test("categories come from the books, once each, A to Z", () => {
  assert.deepEqual(
    categoriesOf([
      item({ category: "Business" }),
      item({ category: "faith" }),
      item({ category: "business " }),
      item({ category: null }),
      item({ category: "Biography" }),
    ]),
    ["Biography", "Business", "faith"],
  );
});
