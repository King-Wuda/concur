/**
 * Media: books, series and movies - what is on the list, what is under way
 * and how far along, and what is finished. Pure helpers; the database side is
 * in media-data.ts.
 */

export const MEDIA_KINDS = ["book", "series", "movie"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export function isMediaKind(value: unknown): value is MediaKind {
  return typeof value === "string" && (MEDIA_KINDS as readonly string[]).includes(value);
}

export const MEDIA_STATUSES = ["want", "active", "done", "dropped"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export function isMediaStatus(value: unknown): value is MediaStatus {
  return typeof value === "string" && (MEDIA_STATUSES as readonly string[]).includes(value);
}

export type MediaItem = {
  id: string;
  kind: MediaKind;
  title: string;
  creator: string | null;
  category: string | null;
  status: MediaStatus;
  current_page: number | null;
  total_pages: number | null;
  season: number | null;
  episode: number | null;
  total_seasons: number | null;
  started_on: string | null;
  finished_on: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

const LABELS: Record<MediaKind, Record<MediaStatus, string>> = {
  book: { want: "Want to read", active: "Reading", done: "Finished", dropped: "Put down" },
  series: { want: "Want to watch", active: "Watching", done: "Finished", dropped: "Stopped" },
  movie: { want: "Want to watch", active: "Watching", done: "Watched", dropped: "Stopped" },
};

export function statusLabel(kind: MediaKind, status: MediaStatus): string {
  return LABELS[kind][status];
}

export const KIND_LABELS: Record<MediaKind, { one: string; many: string }> = {
  book: { one: "book", many: "Books" },
  series: { one: "series", many: "Series" },
  movie: { one: "movie", many: "Movies" },
};

/** The statuses each kind is shown under, in page order. Movies are seldom "under way". */
export function sectionsFor(kind: MediaKind): MediaStatus[] {
  return kind === "movie" ? ["want", "done", "dropped"] : ["active", "want", "done", "dropped"];
}

/** How far through a book, 0-100, or null when the length is not known. */
export function bookPercent(item: Pick<MediaItem, "current_page" | "total_pages" | "status">): number | null {
  if (item.status === "done") return 100;
  if (!item.total_pages || item.current_page === null) return null;
  return Math.max(0, Math.min(100, Math.round((item.current_page / item.total_pages) * 100)));
}

/** "Page 40 of 254 · 16%", "Season 2 of 4 · Episode 5", or null. */
export function describeProgress(item: MediaItem): string | null {
  if (item.kind === "book") {
    if (item.current_page === null) return item.total_pages ? `${item.total_pages} pages` : null;
    const percent = bookPercent(item);
    return item.total_pages
      ? `Page ${item.current_page} of ${item.total_pages}${percent !== null ? ` · ${percent}%` : ""}`
      : `Page ${item.current_page}`;
  }
  if (item.kind === "series") {
    if (item.season === null) return item.total_seasons ? `${plural(item.total_seasons, "season")}` : null;
    const season = `Season ${item.season}${item.total_seasons ? ` of ${item.total_seasons}` : ""}`;
    return item.episode ? `${season} · Episode ${item.episode}` : season;
  }
  return null;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One more episode watched. */
export function nextEpisode(item: Pick<MediaItem, "season" | "episode">): { season: number; episode: number } {
  return { season: item.season ?? 1, episode: (item.episode ?? 0) + 1 };
}

/** On to the next season, from its first episode. */
export function nextSeason(item: Pick<MediaItem, "season">): { season: number; episode: number } {
  return { season: (item.season ?? 0) + 1, episode: 0 };
}

/**
 * Under way: most recently touched first. On the list: oldest first, so it
 * reads as a queue. Finished: most recently finished first.
 */
export function sortForSection(items: readonly MediaItem[], status: MediaStatus): MediaItem[] {
  const copy = [...items];
  if (status === "want") return copy.sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (status === "done") {
    return copy.sort((a, b) =>
      (b.finished_on ?? b.updated_at).localeCompare(a.finished_on ?? a.updated_at),
    );
  }
  return copy.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/** Your book categories, A to Z, from the books that use them. */
export function categoriesOf(items: readonly MediaItem[]): string[] {
  const seen = new Map<string, string>();
  for (const item of items) {
    const name = item.category?.trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * The fields that change when an item moves to another status: starting
 * stamps the start date, finishing the end date, and a finished book is on
 * its last page.
 */
export function statusChange(
  item: Pick<MediaItem, "kind" | "started_on" | "total_pages" | "current_page">,
  status: MediaStatus,
  today: string,
): Partial<MediaItem> {
  const patch: Partial<MediaItem> = { status };
  if (status === "active") {
    patch.started_on = item.started_on ?? today;
    patch.finished_on = null;
  }
  if (status === "done") {
    patch.started_on = item.started_on ?? (item.kind === "movie" ? today : null);
    patch.finished_on = today;
    if (item.kind === "book" && item.total_pages) patch.current_page = item.total_pages;
  }
  if (status === "want") patch.finished_on = null;
  return patch;
}
