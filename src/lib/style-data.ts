import type { SupabaseClient } from "@supabase/supabase-js";

import { isStyleGroup, type StyleItem } from "@/lib/style";

/** Database access for Style, under row level security like everything else. */

type DB = SupabaseClient;

/** Thrown until migration 0011 has been run, so the page can say so plainly. */
export class StyleNotSetUpError extends Error {
  constructor() {
    super("Run supabase/migrations/0011_style.sql in the Supabase SQL editor to set this up.");
  }
}

export function isMissing(error: { code?: string } | null): boolean {
  return (
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    error?.code === "42703" ||
    error?.code === "PGRST204"
  );
}

export async function listStyleItems(supabase: DB, userId: string): Promise<StyleItem[]> {
  const { data, error } = await supabase
    .from("style_items")
    .select('id, "group", kind, url, title, author, thumbnail_url, body, image_paths, created_at')
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (isMissing(error)) throw new StyleNotSetUpError();
  if (error) throw error;
  return ((data ?? []) as StyleItem[]).map((row) => ({
    ...row,
    group: isStyleGroup(row.group) ? row.group : "outfits",
    kind: row.kind === "note" ? "note" : "link",
    image_paths: row.image_paths ?? [],
  }));
}

/** Short-lived links to every photo on these items, keyed by storage path. */
export async function stylePhotoUrls(
  supabase: DB,
  items: StyleItem[],
): Promise<Record<string, string>> {
  const paths = items.flatMap((item) => item.image_paths);
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from("notes").createSignedUrls(paths, 60 * 60);
  if (error || !data) return {};
  const urls: Record<string, string> = {};
  for (const entry of data) {
    if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl;
  }
  return urls;
}

/** How much is saved, for the Home tile. Null until it is set up. */
export async function styleCount(supabase: DB, userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("style_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return error ? null : (count ?? 0);
}
