"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { MEDIA_KINDS, MEDIA_STATUSES, statusChange, type MediaItem } from "@/lib/media";
import { isMissing } from "@/lib/media-data";
import { todayInSouthAfrica } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";

/** Every write Media makes; each re-reads the session, and RLS backs it up. */

export type ActionResult = { ok: true } | { ok: false; error: string };

const Id = z.string().uuid();
const Count = z.number().int().min(0).max(100000).nullable();

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Your session has expired. Sign in again.");
  return { supabase, userId: user.id };
}

function failure(error: unknown): { ok: false; error: string } {
  if (typeof error === "object" && error && "code" in error && isMissing(error as { code?: string })) {
    return { ok: false, error: "Run supabase/migrations/0012_media.sql in the Supabase SQL editor first." };
  }
  if (error instanceof z.ZodError) {
    return { ok: false, error: error.issues[0]?.message ?? "Check the details and try again." };
  }
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String((error as { message: unknown }).message)
        : "Something went wrong.";
  return { ok: false, error: message };
}

function revalidateMedia() {
  revalidatePath("/");
  revalidatePath("/media", "layout");
}

const ItemInput = z.object({
  kind: z.enum(MEDIA_KINDS),
  title: z.string().trim().min(1, "Give it a title.").max(300),
  creator: z.string().trim().max(200).nullable(),
  category: z.string().trim().max(60).nullable(),
  status: z.enum(MEDIA_STATUSES),
  current_page: Count,
  total_pages: z.number().int().min(1).max(100000).nullable(),
  season: z.number().int().min(1).max(500).nullable(),
  episode: Count,
  total_seasons: z.number().int().min(1).max(500).nullable(),
  notes: z.string().trim().max(4000).nullable(),
});

export type MediaInput = z.infer<typeof ItemInput>;

function rowFrom(values: MediaInput) {
  const isBook = values.kind === "book";
  const isSeries = values.kind === "series";
  return {
    kind: values.kind,
    title: values.title,
    creator: values.creator || null,
    category: values.category || null,
    status: values.status,
    current_page: isBook ? values.current_page : null,
    total_pages: isBook ? values.total_pages : null,
    season: isSeries ? values.season : null,
    episode: isSeries ? values.episode : null,
    total_seasons: isSeries ? values.total_seasons : null,
    notes: values.notes || null,
  };
}

export async function addMedia(input: MediaInput): Promise<ActionResult> {
  try {
    const values = ItemInput.parse(input);
    const { supabase, userId } = await session();
    const today = todayInSouthAfrica();
    const row = { ...rowFrom(values), ...statusChange({ ...values, started_on: null }, values.status, today) };
    // A book started with no page given starts at the beginning.
    if (row.kind === "book" && row.status === "active" && row.current_page === null) row.current_page = 0;
    if (row.kind === "series" && row.status === "active" && row.season === null) {
      row.season = 1;
      row.episode = 0;
    }
    const { error } = await supabase.from("media_items").insert({ ...row, user_id: userId });
    if (error) throw error;
    revalidateMedia();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function updateMedia(id: string, input: MediaInput): Promise<ActionResult> {
  try {
    Id.parse(id);
    const values = ItemInput.parse(input);
    const { supabase, userId } = await session();
    const { data: before, error: readError } = await supabase
      .from("media_items")
      .select("status, started_on")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!before) return { ok: false, error: "That item no longer exists." };

    const row: Partial<MediaItem> = rowFrom(values);
    if (before.status !== values.status) {
      Object.assign(
        row,
        statusChange({ ...values, started_on: before.started_on as string | null }, values.status, todayInSouthAfrica()),
      );
    }
    const { error } = await supabase.from("media_items").update(row).eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateMedia();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/** Moves an item along: start it, finish it, put it down, or back on the list. */
export async function setMediaStatus(id: string, status: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const next = z.enum(MEDIA_STATUSES).parse(status);
    const { supabase, userId } = await session();
    const { data: item, error: readError } = await supabase
      .from("media_items")
      .select("kind, started_on, total_pages, current_page, season")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!item) return { ok: false, error: "That item no longer exists." };

    const patch: Partial<MediaItem> = statusChange(
      item as Pick<MediaItem, "kind" | "started_on" | "total_pages" | "current_page">,
      next,
      todayInSouthAfrica(),
    );
    if (next === "active" && item.kind === "book" && item.current_page === null) patch.current_page = 0;
    if (next === "active" && item.kind === "series" && item.season === null) {
      patch.season = 1;
      patch.episode = 0;
    }
    const { error } = await supabase.from("media_items").update(patch).eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateMedia();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const Progress = z.union([
  z.object({ current_page: z.number().int().min(0).max(100000) }),
  z.object({ season: z.number().int().min(1).max(500), episode: z.number().int().min(0).max(10000) }),
]);

/** Where you are now: a page, or a season and episode. */
export async function updateProgress(id: string, progress: z.infer<typeof Progress>): Promise<ActionResult> {
  try {
    Id.parse(id);
    const values = Progress.parse(progress);
    const { supabase, userId } = await session();
    const { error } = await supabase.from("media_items").update(values).eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateMedia();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteMedia(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { error } = await supabase.from("media_items").delete().eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateMedia();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
