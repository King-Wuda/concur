"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { createClient } from "@/lib/supabase/server";
import { normaliseUrl, STYLE_GROUPS } from "@/lib/style";
import { isMissing } from "@/lib/style-data";
import { lookupLinkDetails } from "@/lib/style-lookup";

/** Every write Style makes; each re-reads the session, and RLS backs it up. */

export type ActionResult = { ok: true } | { ok: false; error: string };

const Id = z.string().uuid();
const Group = z.enum(STYLE_GROUPS.map((g) => g.id) as [string, ...string[]]);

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

const AddInput = z.object({
  url: z.string().max(2000),
  group: Group,
  note: z.string().trim().max(2000).nullable(),
});

/** Saves a link, named from the video's own title where the site gives one. */
export async function addStyleLink(input: z.infer<typeof AddInput>): Promise<ActionResult> {
  try {
    const values = AddInput.parse(input);
    const url = normaliseUrl(values.url);
    if (!url) return { ok: false, error: "That doesn't look like a link. Paste the whole address." };
    const { supabase, userId } = await session();
    const details = await lookupLinkDetails(url);
    const { error } = await supabase.from("style_links").insert({
      user_id: userId,
      group: values.group,
      url,
      title: details.title,
      author: details.author,
      thumbnail_url: details.thumbnail_url,
      note: values.note || null,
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
  title: z.string().trim().min(1, "Give it a name.").max(300),
  note: z.string().trim().max(2000).nullable(),
});

export async function updateStyleLink(
  id: string,
  input: z.infer<typeof UpdateInput>,
): Promise<ActionResult> {
  try {
    Id.parse(id);
    const values = UpdateInput.parse(input);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("style_links")
      .update({ group: values.group, title: values.title, note: values.note || null })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteStyleLink(id: string): Promise<ActionResult> {
  try {
    Id.parse(id);
    const { supabase, userId } = await session();
    const { error } = await supabase.from("style_links").delete().eq("user_id", userId).eq("id", id);
    if (error) throw error;
    revalidateStyle();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
