"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { createClient } from "@/lib/supabase/server";
import { normaliseUrl, noteTitle, STYLE_GROUPS } from "@/lib/style";
import { isMissing } from "@/lib/style-data";
import { lookupLinkDetails } from "@/lib/style-lookup";

/** Every write Style makes; each re-reads the session, and RLS backs it up. */

export type ActionResult = { ok: true } | { ok: false; error: string };

const Id = z.string().uuid();
const Group = z.enum(STYLE_GROUPS.map((g) => g.id) as [string, ...string[]]);
const Photos = z.array(z.string().min(1).max(400)).max(30);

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
    return { ok: false, error: "Run supabase/migrations/0011_style.sql in the Supabase SQL editor first." };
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

function revalidateStyle() {
  revalidatePath("/");
  revalidatePath("/style");
}

const LinkInput = z.object({
  url: z.string().max(2000),
  group: Group,
  note: z.string().trim().max(2000).nullable(),
});

/** Saves a link, named from the video's own title where the site gives one. */
export async function addStyleLink(input: z.infer<typeof LinkInput>): Promise<ActionResult> {
  try {
    const values = LinkInput.parse(input);
    const url = normaliseUrl(values.url);
    if (!url) return { ok: false, error: "That doesn't look like a link. Paste the whole address." };
    const { supabase, userId } = await session();
    const details = await lookupLinkDetails(url);
    const { error } = await supabase.from("style_items").insert({
      user_id: userId,
      group: values.group,
      kind: "link",
      url,
      title: details.title,
      author: details.author,
      thumbnail_url: details.thumbnail_url,
      body: values.note || null,
    });
    if (error) throw error;
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const NoteInput = z.object({
  group: Group,
  title: z.string().trim().max(300).nullable(),
  body: z.string().max(50000),
  image_paths: Photos,
});

/** Saves a style note: typed, scanned, or just photos. */
export async function addStyleNote(input: z.infer<typeof NoteInput>): Promise<ActionResult> {
  try {
    const values = NoteInput.parse(input);
    const { supabase, userId } = await session();
    if (values.image_paths.some((path) => !path.startsWith(`${userId}/`))) {
      return { ok: false, error: "One of those photos is not yours." };
    }
    if (!values.body.trim() && values.image_paths.length === 0) {
      return { ok: false, error: "Write something, or add a photo." };
    }
    const { error } = await supabase.from("style_items").insert({
      user_id: userId,
      group: values.group,
      kind: "note",
      url: null,
      title: noteTitle(values.title, values.body),
      body: values.body.trim() || null,
      image_paths: values.image_paths,
    });
    if (error) throw error;
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const UpdateInput = z.object({
  group: Group,
  title: z.string().trim().max(300).nullable(),
  body: z.string().max(50000).nullable(),
  /** Notes only: the photos to keep. */
  image_paths: Photos.optional(),
});

export async function updateStyleItem(
  id: string,
  input: z.infer<typeof UpdateInput>,
): Promise<ActionResult> {
  try {
    Id.parse(id);
    const values = UpdateInput.parse(input);
    const { supabase, userId } = await session();
    const { data: before, error: readError } = await supabase
      .from("style_items")
      .select("kind, image_paths")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!before) return { ok: false, error: "That item no longer exists." };

    const isNote = before.kind === "note";
    const kept = isNote ? (values.image_paths ?? (before.image_paths as string[])) : [];
    if (kept.some((path) => !path.startsWith(`${userId}/`))) {
      return { ok: false, error: "One of those photos is not yours." };
    }
    const body = values.body?.trim() || null;
    if (isNote && !body && kept.length === 0) {
      return { ok: false, error: "A note needs some text or a photo. Delete it instead?" };
    }
    const title = isNote ? noteTitle(values.title, body) : values.title?.trim();
    if (!title) return { ok: false, error: "Give it a name." };

    const { error } = await supabase
      .from("style_items")
      .update({ group: values.group, title, body, ...(isNote ? { image_paths: kept } : {}) })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;

    const dropped = ((before.image_paths as string[]) ?? []).filter((path) => !kept.includes(path));
    if (isNote && dropped.length > 0) await supabase.storage.from("notes").remove(dropped);
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteStyleItem(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { data, error } = await supabase
      .from("style_items")
      .delete()
      .eq("user_id", userId)
      .eq("id", id)
      .select("image_paths")
      .maybeSingle();
    if (error) throw error;
    const paths = (data?.image_paths as string[] | undefined) ?? [];
    if (paths.length > 0) await supabase.storage.from("notes").remove(paths);
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
