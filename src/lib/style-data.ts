import type { SupabaseClient } from "@supabase/supabase-js";

import { isStyleGroup, type StyleLink } from "@/lib/style";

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

export async function listStyleLinks(supabase: DB, userId: string): Promise<StyleLink[]> {
  const { data, error } = await supabase
    .from("style_links")
    .select('id, "group", url, title, author, thumbnail_url, note, created_at')
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (isMissing(error)) throw new StyleNotSetUpError();
  if (error) throw error;
  return ((data ?? []) as StyleLink[]).map((row) => ({
    ...row,
    group: isStyleGroup(row.group) ? row.group : "outfits",
  }));
}

/** How many links are saved, for the Home tile. Null until it is set up. */
export async function styleCount(supabase: DB, userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("style_links")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return error ? null : (count ?? 0);
}
