import type { SupabaseClient } from "@supabase/supabase-js";

import { isSourceKind, type LearningNote } from "@/lib/notes";
import { clampRating, isHorizon, type VisionGoal } from "@/lib/vision";

/**
 * Database access for Who I Am, through the caller's request-scoped client so
 * row level security applies.
 */

type DB = SupabaseClient;

/** Thrown until migration 0010 has been run, so a page can say so plainly. */
export class WhoNotSetUpError extends Error {
  constructor() {
    super("Run supabase/migrations/0010_who_i_am.sql in the Supabase SQL editor to set this up.");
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

function check(error: { code?: string } | null) {
  if (isMissing(error)) throw new WhoNotSetUpError();
  if (error) throw error;
}

/** A current goal from Goals, as far as a lifetime goal needs to know it. */
export type LinkedGoal = { id: string; title: string; achieved_at: string | null; vision_id: string | null };

export type VisionGoalDetail = VisionGoal & { goals: LinkedGoal[] };

export async function listVision(
  supabase: DB,
  userId: string,
): Promise<{ vision: VisionGoalDetail[]; currentGoals: LinkedGoal[] }> {
  const [visionResult, goalsResult] = await Promise.all([
    supabase
      .from("vision_goals")
      .select(
        "id, title, why, difficulty, horizon, importance_me, importance_legacy, achieved_at, position",
      )
      .eq("user_id", userId)
      .order("position")
      .order("created_at"),
    supabase
      .from("goals")
      .select("id, title, achieved_at, vision_id")
      .eq("user_id", userId)
      .order("position"),
  ]);
  check(visionResult.error);
  check(goalsResult.error);

  const currentGoals = (goalsResult.data ?? []) as LinkedGoal[];
  const vision = ((visionResult.data ?? []) as VisionGoal[]).map((row) => ({
    ...row,
    horizon: isHorizon(row.horizon) ? row.horizon : "5_10y",
    difficulty: clampRating(row.difficulty),
    importance_me: clampRating(row.importance_me),
    importance_legacy: clampRating(row.importance_legacy),
    goals: currentGoals.filter((goal) => goal.vision_id === row.id),
  }));
  return { vision, currentGoals };
}

const NOTE_COLUMNS = "id, source_kind, source_title, title, body, image_paths, created_at, updated_at";

function shapeNote(row: LearningNote): LearningNote {
  return {
    ...row,
    source_kind: isSourceKind(row.source_kind) ? row.source_kind : "other",
    image_paths: row.image_paths ?? [],
  };
}

export async function listNotes(supabase: DB, userId: string): Promise<LearningNote[]> {
  const { data, error } = await supabase
    .from("learning_notes")
    .select(NOTE_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  check(error);
  return ((data ?? []) as LearningNote[]).map(shapeNote);
}

export async function getNote(
  supabase: DB,
  userId: string,
  id: string,
): Promise<LearningNote | null> {
  const { data, error } = await supabase
    .from("learning_notes")
    .select(NOTE_COLUMNS)
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  check(error);
  return data ? shapeNote(data as LearningNote) : null;
}

/**
 * Short-lived links to a note's photos, in the same order as the paths; an
 * empty string where a link could not be made.
 */
export async function signedPhotoUrls(supabase: DB, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const { data, error } = await supabase.storage.from("notes").createSignedUrls(paths, 60 * 60);
  if (error || !data) return paths.map(() => "");
  return paths.map((path) => data.find((entry) => entry.path === path)?.signedUrl ?? "");
}

/** How much is in Who I Am, for the Home tile. Null until it is set up. */
export async function whoCounts(
  supabase: DB,
  userId: string,
): Promise<{ vision: number; achieved: number; notes: number } | null> {
  const [vision, achieved, notes] = await Promise.all([
    supabase.from("vision_goals").select("id", { count: "exact", head: true }).eq("user_id", userId),
    supabase
      .from("vision_goals")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .not("achieved_at", "is", null),
    supabase.from("learning_notes").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (vision.error || achieved.error || notes.error) return null;
  return { vision: vision.count ?? 0, achieved: achieved.count ?? 0, notes: notes.count ?? 0 };
}
