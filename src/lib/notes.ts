/**
 * Learning notes: what you took away from a book, a series, a film. Pure
 * helpers; the database side is in who-data.ts.
 */

export const SOURCE_KINDS = [
  { id: "book", label: "Book" },
  { id: "series", label: "Series" },
  { id: "anime", label: "Anime" },
  { id: "movie", label: "Movie" },
  { id: "biography", label: "Biography" },
  { id: "other", label: "Other" },
] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number]["id"];

export function isSourceKind(value: unknown): value is SourceKind {
  return typeof value === "string" && SOURCE_KINDS.some((k) => k.id === value);
}

export function sourceKindLabel(kind: SourceKind): string {
  return SOURCE_KINDS.find((k) => k.id === kind)?.label ?? kind;
}

export type LearningNote = {
  id: string;
  source_kind: SourceKind;
  source_title: string;
  title: string | null;
  body: string;
  image_paths: string[];
  created_at: string;
  updated_at: string;
};

/** Every word of the search has to appear somewhere in the note. */
export function matchesSearch(
  note: Pick<LearningNote, "source_title" | "title" | "body">,
  query: string,
): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${note.source_title}\n${note.title ?? ""}\n${note.body}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** The first line or so of a note, for the list. */
export function excerpt(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Adds freshly transcribed text under whatever is already typed. */
export function appendTranscript(existing: string, transcript: string): string {
  const before = existing.trimEnd();
  const after = transcript.trim();
  if (!after) return existing;
  return before ? `${before}\n\n${after}` : after;
}

/** The South African calendar day a note was written, as "30 Nov 2026". */
export function noteDate(createdAt: string): string {
  const time = Date.parse(createdAt);
  if (Number.isNaN(time)) return "";
  const local = new Date(time + 2 * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${local.getUTCDate()} ${months[local.getUTCMonth()]} ${local.getUTCFullYear()}`;
}

/**
 * Drops the heading from the top of a transcript once it has gone into the
 * note's own heading, so it does not appear twice.
 */
export function withoutHeading(text: string, heading: string): string {
  const normalise = (line: string) => line.replace(/^#+\s*/, "").replace(/[\s:.-]+$/, "").trim().toLowerCase();
  const [first, ...rest] = text.split("\n");
  if (!heading.trim() || normalise(first) !== normalise(heading)) return text;
  return rest.join("\n").replace(/^\s*\n/, "");
}
