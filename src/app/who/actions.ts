"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { SOURCE_KINDS } from "@/lib/notes";
import { createClient } from "@/lib/supabase/server";
import { HORIZONS } from "@/lib/vision";
import { isMissing } from "@/lib/who-data";

/**
 * Every write Who I Am makes. Each re-reads the session, and row level
 * security backs that up at the database.
 */

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

const Id = z.string().uuid();
const Rating = z.number().int().min(1).max(5);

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
    return {
      ok: false,
      error: "Run supabase/migrations/0010_who_i_am.sql in the Supabase SQL editor first.",
    };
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

function revalidateWho() {
  revalidatePath("/");
  revalidatePath("/who", "layout");
  revalidatePath("/goals", "layout");
}

/* -------------------------------------------------------------------------- */
/* Lifetime vision                                                            */
/* -------------------------------------------------------------------------- */

const VisionInput = z.object({
  title: z.string().trim().min(1, "Give it a name.").max(200),
  why: z.string().trim().max(4000).nullable(),
  difficulty: Rating,
  horizon: z.enum(HORIZONS.map((h) => h.id) as [string, ...string[]]),
  importance_me: Rating,
  importance_legacy: Rating,
  /** The current goals from Goals that serve this one. */
  goalIds: z.array(Id).max(100),
});

export type VisionInputValues = z.infer<typeof VisionInput>;

async function linkGoals(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  visionId: string,
  goalIds: string[],
) {
  // Unlink the ones no longer chosen, then link the chosen ones.
  let unlink = supabase
    .from("goals")
    .update({ vision_id: null })
    .eq("user_id", userId)
    .eq("vision_id", visionId);
  if (goalIds.length > 0) unlink = unlink.not("id", "in", `(${goalIds.join(",")})`);
  const { error: unlinkError } = await unlink;
  if (unlinkError) throw unlinkError;

  if (goalIds.length > 0) {
    const { error } = await supabase
      .from("goals")
      .update({ vision_id: visionId })
      .eq("user_id", userId)
      .in("id", goalIds);
    if (error) throw error;
  }
}

export async function saveVisionGoal(
  id: string | null,
  input: VisionInputValues,
): Promise<ActionResult<{ id: string }>> {
  try {
    const values = VisionInput.parse(input);
    const { supabase, userId } = await session();
    const row = {
      title: values.title,
      why: values.why || null,
      difficulty: values.difficulty,
      horizon: values.horizon,
      importance_me: values.importance_me,
      importance_legacy: values.importance_legacy,
    };

    let visionId: string;
    if (id) {
      Id.parse(id);
      const { error } = await supabase
        .from("vision_goals")
        .update(row)
        .eq("user_id", userId)
        .eq("id", id);
      if (error) throw error;
      visionId = id;
    } else {
      const { count } = await supabase
        .from("vision_goals")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);
      const { data, error } = await supabase
        .from("vision_goals")
        .insert({ ...row, user_id: userId, position: count ?? 0 })
        .select("id")
        .single();
      if (error) throw error;
      visionId = data.id as string;
    }

    await linkGoals(supabase, userId, visionId, values.goalIds);
    revalidateWho();
    return { ok: true, data: { id: visionId } };
  } catch (error) {
    return failure(error);
  }
}

export async function setVisionAchieved(id: string, achieved: boolean): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("vision_goals")
      .update({ achieved_at: achieved ? new Date().toISOString() : null })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;
    revalidateWho();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteVisionGoal(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    // Linked current goals stay; the database just clears their link.
    const { error } = await supabase.from("vision_goals").delete().eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateWho();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Learning notes                                                             */
/* -------------------------------------------------------------------------- */

const NoteInput = z.object({
  source_kind: z.enum(SOURCE_KINDS.map((k) => k.id) as [string, ...string[]]),
  source_title: z.string().trim().min(1, "Say what it was from: the book, series or film.").max(200),
  title: z.string().trim().max(200).nullable(),
  body: z.string().max(50000),
  image_paths: z.array(z.string().min(1).max(400)).max(30),
});

export type NoteInputValues = z.infer<typeof NoteInput>;

export async function saveNote(
  id: string | null,
  input: NoteInputValues,
): Promise<ActionResult<{ id: string }>> {
  try {
    const values = NoteInput.parse(input);
    const { supabase, userId } = await session();
    if (values.image_paths.some((path) => !path.startsWith(`${userId}/`))) {
      return { ok: false, error: "One of those photos is not yours." };
    }
    if (!values.body.trim() && values.image_paths.length === 0) {
      return { ok: false, error: "Write what you learnt, or scan a page of notes." };
    }
    const row = {
      source_kind: values.source_kind,
      source_title: values.source_title,
      title: values.title || null,
      body: values.body.trim(),
      image_paths: values.image_paths,
    };

    let noteId: string;
    if (id) {
      Id.parse(id);
      // Photos taken off the note are deleted from storage too.
      const { data: before } = await supabase
        .from("learning_notes")
        .select("image_paths")
        .eq("user_id", userId)
        .eq("id", id)
        .maybeSingle();
      const { error } = await supabase
        .from("learning_notes")
        .update(row)
        .eq("user_id", userId)
        .eq("id", id);
      if (error) throw error;
      const dropped = ((before?.image_paths as string[] | undefined) ?? []).filter(
        (path) => !values.image_paths.includes(path),
      );
      if (dropped.length > 0) await supabase.storage.from("notes").remove(dropped);
      noteId = id;
    } else {
      const { data, error } = await supabase
        .from("learning_notes")
        .insert({ ...row, user_id: userId })
        .select("id")
        .single();
      if (error) throw error;
      noteId = data.id as string;
    }

    revalidateWho();
    return { ok: true, data: { id: noteId } };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteNote(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { data, error } = await supabase
      .from("learning_notes")
      .delete()
      .eq("user_id", userId)
      .eq("id", id)
      .select("image_paths")
      .maybeSingle();
    if (error) throw error;
    const paths = (data?.image_paths as string[] | undefined) ?? [];
    if (paths.length > 0) await supabase.storage.from("notes").remove(paths);
    revalidateWho();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
