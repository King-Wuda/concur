import type { SupabaseClient } from "@supabase/supabase-js";

import { isOutcome, type RejectionAsk, type Tally } from "@/lib/rejections";

/** Database access for the rejections challenge, under row level security like everything else. */

type DB = SupabaseClient;

/** Thrown until migration 0013 has been run, so the page can say so plainly. */
export class RejectionsNotSetUpError extends Error {
  constructor() {
    super("Run supabase/migrations/0013_rejections.sql in the Supabase SQL editor to set this up.");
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

const COLUMNS = "id, ask, outcome, asked_on, created_at, updated_at";

/** The API hands back at most this many rows a request, so longer lists come in pages. */
const PAGE = 1000;

export async function listAsks(supabase: DB, userId: string): Promise<RejectionAsk[]> {
  const rows: RejectionAsk[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("rejection_asks")
      .select(COLUMNS)
      .eq("user_id", userId)
      .order("asked_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (isMissing(error)) throw new RejectionsNotSetUpError();
    if (error) throw error;
    const page = (data ?? []) as RejectionAsk[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows.map((row) => ({ ...row, outcome: isOutcome(row.outcome) ? row.outcome : null }));
}

/** The counts for the Home tile, counted by the database so none are cut off. Null until set up. */
export async function rejectionsGlance(supabase: DB, userId: string): Promise<Tally | null> {
  const count = (outcome?: "yes" | "no") => {
    let query = supabase
      .from("rejection_asks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (outcome) query = query.eq("outcome", outcome);
    return query;
  };
  const [all, yes, no] = await Promise.all([count(), count("yes"), count("no")]);
  if (all.error || yes.error || no.error) return null;
  const total = all.count ?? 0;
  const yesCount = yes.count ?? 0;
  const noCount = no.count ?? 0;
  return { total, yes: yesCount, no: noCount, waiting: total - yesCount - noCount };
}
