import type { SupabaseClient } from "@supabase/supabase-js";

import { isMediaKind, isMediaStatus, type MediaItem, type MediaKind } from "@/lib/media";

/** Database access for Media, under row level security like everything else. */

type DB = SupabaseClient;

/** Thrown until migration 0012 has been run, so a page can say so plainly. */
export class MediaNotSetUpError extends Error {
  constructor() {
    super("Run supabase/migrations/0012_media.sql in the Supabase SQL editor to set this up.");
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

export const MEDIA_COLUMNS =
  "id, kind, title, creator, category, status, current_page, total_pages, season, episode," +
  " total_seasons, started_on, finished_on, notes, created_at, updated_at";

export async function listMedia(supabase: DB, userId: string, kind: MediaKind): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from("media_items")
    .select(MEDIA_COLUMNS)
    .eq("user_id", userId)
    .eq("kind", kind)
    .order("updated_at", { ascending: false });
  if (isMissing(error)) throw new MediaNotSetUpError();
  if (error) throw error;
  return ((data ?? []) as unknown as MediaItem[]).filter(
    (row) => isMediaKind(row.kind) && isMediaStatus(row.status),
  );
}

/** What is under way and what is waiting, for the Home tile. Null until set up. */
export async function mediaGlance(
  supabase: DB,
  userId: string,
): Promise<{ reading: string[]; watching: string[]; waiting: number } | null> {
  const { data, error } = await supabase
    .from("media_items")
    .select("kind, title, status")
    .eq("user_id", userId)
    .in("status", ["active", "want"])
    .order("updated_at", { ascending: false });
  if (error) return null;
  const rows = (data ?? []) as { kind: string; title: string; status: string }[];
  return {
    reading: rows.filter((r) => r.kind === "book" && r.status === "active").map((r) => r.title),
    watching: rows.filter((r) => r.kind !== "book" && r.status === "active").map((r) => r.title),
    waiting: rows.filter((r) => r.status === "want").length,
  };
}
