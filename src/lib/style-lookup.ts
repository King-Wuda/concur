import { fallbackTitle, oembedEndpoint } from "@/lib/style";

/**
 * Looks up a video's title, channel and thumbnail from YouTube, TikTok or
 * Vimeo, so a pasted link saves with a name you will recognise. Only those
 * sites' own description endpoints are asked; any other link keeps a plain
 * title. A slow or failed lookup is never a reason not to save the link.
 */

export type LinkDetails = { title: string; author: string | null; thumbnail_url: string | null };

export async function lookupLinkDetails(url: string): Promise<LinkDetails> {
  const fallback = { title: fallbackTitle(url), author: null, thumbnail_url: null };
  const endpoint = oembedEndpoint(url);
  if (!endpoint) return fallback;

  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return fallback;
    const data = (await response.json()) as {
      title?: unknown;
      author_name?: unknown;
      thumbnail_url?: unknown;
    };
    const text = (value: unknown, max: number) =>
      typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
    const thumbnail = text(data.thumbnail_url, 2000);
    return {
      title: text(data.title, 300) ?? fallback.title,
      author: text(data.author_name, 200),
      thumbnail_url: thumbnail && /^https:\/\//i.test(thumbnail) ? thumbnail : null,
    };
  } catch {
    return fallback;
  }
}
