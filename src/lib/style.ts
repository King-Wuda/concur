/**
 * Style: saved links to style and grooming videos, and your own style notes.
 * Pure helpers; the database side is in style-data.ts and the title lookup in
 * style-lookup.ts.
 */

export const STYLE_GROUPS = [
  { id: "outfits", label: "Outfits" },
  { id: "colours", label: "Colours" },
  { id: "hair", label: "Hair" },
  { id: "skincare", label: "Skincare" },
  { id: "cologne", label: "Cologne" },
] as const;

export type StyleGroup = (typeof STYLE_GROUPS)[number]["id"];

export function isStyleGroup(value: unknown): value is StyleGroup {
  return typeof value === "string" && STYLE_GROUPS.some((g) => g.id === value);
}

export function styleGroupLabel(group: StyleGroup): string {
  return STYLE_GROUPS.find((g) => g.id === group)?.label ?? group;
}

export type StyleItem = {
  id: string;
  group: StyleGroup;
  kind: "link" | "note";
  /** Set for a link, null for a note. */
  url: string | null;
  title: string;
  author: string | null;
  thumbnail_url: string | null;
  /** A link's note, or a note's text. */
  body: string | null;
  image_paths: string[];
  created_at: string;
};

/**
 * A note's title: the one given, else its first line, else a plain label.
 */
export function noteTitle(title: string | null | undefined, body: string | null | undefined): string {
  const given = title?.trim();
  if (given) return given.slice(0, 300);
  const firstLine = (body ?? "")
    .split("\n")
    .map((line) => line.replace(/^[-*#\d.\s]+/, "").trim())
    .find(Boolean);
  if (!firstLine) return "Style note";
  return firstLine.length <= 80 ? firstLine : `${firstLine.slice(0, 79).trimEnd()}…`;
}

/**
 * Tidies a pasted link: trims it, adds https:// when it was left off, and
 * refuses anything that is not a web address. Null when it is not a link.
 */
export function normaliseUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export type Provider = "youtube" | "tiktok" | "vimeo" | "instagram" | "pinterest" | "other";

export function providerOf(url: string): Provider {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  } catch {
    return "other";
  }
  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") return "youtube";
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  if (host === "vimeo.com" || host === "player.vimeo.com") return "vimeo";
  if (host === "instagram.com") return "instagram";
  if (host === "pinterest.com" || host.startsWith("pinterest.") || host === "pin.it") return "pinterest";
  return "other";
}

const PROVIDER_NAMES: Record<Provider, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  vimeo: "Vimeo",
  instagram: "Instagram",
  pinterest: "Pinterest",
  other: "",
};

/** Where a link is from, for a label: "YouTube", or the bare host name. */
export function sourceLabel(url: string): string {
  const provider = providerOf(url);
  if (provider !== "other") return PROVIDER_NAMES[provider];
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * The address that describes a video, for the sites that offer one without a
 * key. Only these fixed hosts are ever asked - never the pasted address itself.
 */
export function oembedEndpoint(url: string): string | null {
  const encoded = encodeURIComponent(url);
  switch (providerOf(url)) {
    case "youtube":
      return `https://www.youtube.com/oembed?format=json&url=${encoded}`;
    case "tiktok":
      return `https://www.tiktok.com/oembed?url=${encoded}`;
    case "vimeo":
      return `https://vimeo.com/api/oembed.json?url=${encoded}`;
    default:
      return null;
  }
}

/** A title for a link with none: "Instagram post", "YouTube video", or the host. */
export function fallbackTitle(url: string): string {
  switch (providerOf(url)) {
    case "youtube":
    case "vimeo":
    case "tiktok":
      return `${sourceLabel(url)} video`;
    case "instagram":
      return "Instagram post";
    case "pinterest":
      return "Pinterest pin";
    default:
      return sourceLabel(url) || "Saved link";
  }
}

export function matchesStyleSearch(
  item: Pick<StyleItem, "title" | "author" | "body" | "url">,
  query: string,
) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const source = item.url ? sourceLabel(item.url) : "note";
  const haystack = `${item.title}\n${item.author ?? ""}\n${item.body ?? ""}\n${source}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}
