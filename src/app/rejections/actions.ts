"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { isIsoDate } from "@/lib/month";
import { todayInSouthAfrica } from "@/lib/period";
import { OUTCOMES } from "@/lib/rejections";
import { isMissing } from "@/lib/rejections-data";
import { createClient } from "@/lib/supabase/server";

/** Every write the rejections challenge makes; each re-reads the session, and RLS backs it up. */

export type ActionResult = { ok: true } | { ok: false; error: string };

const Id = z.string().uuid();
const Outcome = z.enum(OUTCOMES).nullable();
const AskedOn = z
  .string()
  .refine(isIsoDate, "Pick a date.")
  .refine((date) => date <= todayInSouthAfrica(), "That date is still to come.");

const AskInput = z.object({
  ask: z.string().trim().min(1, "Type what you asked for.").max(300, "Keep it under 300 characters."),
  asked_on: AskedOn,
});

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
    return { ok: false, error: "Run supabase/migrations/0013_rejections.sql in the Supabase SQL editor first." };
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

function revalidateRejections() {
  revalidatePath("/");
  revalidatePath("/rejections");
}

export async function addAsk(input: {
  ask: string;
  asked_on: string;
  outcome: "yes" | "no" | null;
}): Promise<ActionResult> {
  try {
    const values = AskInput.parse(input);
    const outcome = Outcome.parse(input.outcome);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("rejection_asks")
      .insert({ user_id: userId, ask: values.ask, asked_on: values.asked_on, outcome });
    if (error) throw error;
    revalidateRejections();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/** Ticks yes or no; null clears it back to waiting. */
export async function setOutcome(id: string, outcome: "yes" | "no" | null): Promise<ActionResult> {
  try {
    Id.parse(id);
    const value = Outcome.parse(outcome);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("rejection_asks")
      .update({ outcome: value })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;
    revalidateRejections();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function updateAsk(id: string, input: { ask: string; asked_on: string }): Promise<ActionResult> {
  try {
    Id.parse(id);
    const values = AskInput.parse(input);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("rejection_asks")
      .update(values)
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;
    revalidateRejections();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteAsk(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { error } = await supabase.from("rejection_asks").delete().eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateRejections();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
