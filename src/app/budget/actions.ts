"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { budgetMonthOf, ensureMonth, listMonths } from "@/lib/data";
import { round2 } from "@/lib/money";
import { isIsoDate, isMonthKey, monthKeyToDate, shiftMonth } from "@/lib/month";
import { budgetMonthFor, paydayProblem } from "@/lib/period";
import { moveCategoryRows } from "@/lib/category-rows";
import { EVENT_CATEGORIES, guessEventCategory } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

/**
 * Every write the app makes. Each action re-reads the session, so a stale page
 * cannot write on behalf of someone else, and row level security backs that up
 * at the database.
 */

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

const MonthKeySchema = z.string().refine(isMonthKey, "Expected a month like 2026-09");
// Built in or one of your own; the database refuses any other (migration 0009).
const CategorySchema = z.string().trim().min(1).max(40);
const AmountSchema = z.coerce.number().finite().min(-1_000_000).max(10_000_000);
const DateSchema = z.string().refine(isIsoDate, "Expected a real date like 2026-09-14");

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Your session has expired. Sign in again.");
  return { supabase, userId: user.id };
}

function failure(error: unknown): { ok: false; error: string } {
  const code =
    typeof error === "object" && error && "code" in error
      ? (error as { code?: string }).code
      : undefined;
  if (code === "42703" || code === "PGRST204" || code === "42P01" || code === "PGRST205") {
    return {
      ok: false,
      error: "Run supabase/migrations/0009_events.sql in the Supabase SQL editor first.",
    };
  }
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String((error as { message: unknown }).message)
        : "Something went wrong.";
  return { ok: false, error: message };
}

function revalidateMonth() {
  revalidatePath("/budget/events", "layout");
  revalidatePath("/");
  revalidatePath("/budget", "layout");
}

/* -------------------------------------------------------------------------- */
/* Receipts                                                                   */
/* -------------------------------------------------------------------------- */

const LineItemInput = z.object({
  item_name: z.string().trim().min(1).max(200),
  amount: AmountSchema,
  quantity: z.coerce.number().finite().min(0).max(100_000).nullable().optional(),
  category: CategorySchema,
});

const SaveReceiptInput = z.object({
  store_name: z.string().trim().min(1).max(160),
  date: DateSchema,
  total: AmountSchema,
  category: CategorySchema,
  note: z.string().trim().max(500).nullable().optional(),
  image_path: z.string().trim().max(400).nullable().optional(),
  raw_extraction: z.unknown().optional(),
  line_items: z.array(LineItemInput).max(300),
  /** For a receipt on a trip or event. */
  trip: z
    .object({
      event_id: z.string().uuid(),
      /** The participant who paid; omitted means you. */
      paid_by: z.string().uuid().nullable().optional(),
      event_category: z.enum(EVENT_CATEGORIES).nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type SaveReceiptInput = z.input<typeof SaveReceiptInput>;

/** Writes a confirmed receipt and its line items. */
export async function saveReceipt(
  raw: SaveReceiptInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    const input = SaveReceiptInput.parse(raw);
    const { supabase, userId } = await session();
    const trip = input.trip
      ? await resolveTrip(supabase, userId, input.trip.event_id, input.trip.paid_by ?? null)
      : null;
    // An expense belongs to the pay period it happened in, whichever month
    // happened to be on screen when it was saved: anything from payday on the
    // 24th of September onwards comes out of October's budget (lib/period).
    // Someone else's trip receipt is in no month: it is not your spending.
    const month =
      trip && !trip.mine
        ? null
        : await ensureMonth(supabase, userId, await budgetMonthOf(supabase, userId, input.date));

    const inserted = await supabase
      .from("receipts")
      .insert({
        user_id: userId,
        month_id: month?.id ?? null,
        ...(trip
          ? {
              event_id: trip.eventId,
              paid_by: trip.paidBy,
              event_category: input.trip?.event_category ?? guessEventCategory(input.category),
            }
          : {}),
        store_name: input.store_name,
        date: input.date,
        total: round2(input.total),
        // A trip receipt counts under the trip's own category.
        category: trip ? trip.category : input.category,
        note: input.note ?? null,
        image_path: input.image_path ?? null,
        raw_extraction: input.raw_extraction ?? null,
      })
      .select("id")
      .single();

    if (inserted.error) throw inserted.error;
    const receiptId = inserted.data.id as string;

    if (input.line_items.length > 0) {
      const items = await supabase.from("line_items").insert(
        input.line_items.map((item, index) => ({
          user_id: userId,
          receipt_id: receiptId,
          item_name: item.item_name,
          amount: round2(item.amount),
          quantity: item.quantity ?? null,
          category: trip ? trip.category : item.category,
          position: index,
        })),
      );
      if (items.error) throw items.error;
    }

    revalidateMonth();
    return { ok: true, data: { id: receiptId } };
  } catch (error) {
    return failure(error);
  }
}

const UpdateReceiptInput = z.object({
  id: z.string().uuid(),
  store_name: z.string().trim().min(1).max(160).optional(),
  date: DateSchema.optional(),
  total: AmountSchema.optional(),
  category: CategorySchema.optional(),
  note: z.string().trim().max(500).nullable().optional(),
  /** When present, replaces the receipt's line items wholesale. */
  line_items: z.array(LineItemInput).max(300).optional(),
});

export type UpdateReceiptInput = z.input<typeof UpdateReceiptInput>;

export async function updateReceipt(raw: UpdateReceiptInput): Promise<ActionResult> {
  try {
    const input = UpdateReceiptInput.parse(raw);
    const { supabase, userId } = await session();

    const { id, line_items: lineItems, ...fields } = input;

    if (Object.keys(fields).length > 0) {
      const patch = { ...fields } as Record<string, unknown>;
      if (typeof fields.total === "number") patch.total = round2(fields.total);
      if (fields.date && !(await isSomeoneElses(supabase, userId, id))) {
        // Correcting a date can move the expense into another month - unless
        // someone else paid it, when it is in no month at all.
        const month = await ensureMonth(
          supabase,
          userId,
          await budgetMonthOf(supabase, userId, fields.date),
        );
        patch.month_id = month.id;
      }

      const updated = await supabase
        .from("receipts")
        .update(patch)
        .eq("id", id)
        .eq("user_id", userId);
      if (updated.error) throw updated.error;
    }

    if (lineItems) {
      const removed = await supabase
        .from("line_items")
        .delete()
        .eq("receipt_id", id)
        .eq("user_id", userId);
      if (removed.error) throw removed.error;

      if (lineItems.length > 0) {
        const items = await supabase.from("line_items").insert(
          lineItems.map((item, index) => ({
            user_id: userId,
            receipt_id: id,
            item_name: item.item_name,
            amount: round2(item.amount),
            quantity: item.quantity ?? null,
            category: item.category,
            position: index,
          })),
        );
        if (items.error) throw items.error;
      }
    }

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Checks a receipt's trip and payer belong to you, and says whether the payer
 * is you. With no payer named, it is you.
 */
async function resolveTrip(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  eventId: string,
  paidBy: string | null,
): Promise<{ eventId: string; paidBy: string; mine: boolean; category: string }> {
  const people = await supabase
    .from("event_participants")
    .select("id, is_me")
    .eq("event_id", eventId)
    .eq("user_id", userId);
  if (people.error) throw people.error;
  const rows = (people.data ?? []) as { id: string; is_me: boolean }[];
  const payer = paidBy ? rows.find((p) => p.id === paidBy) : rows.find((p) => p.is_me);
  if (!payer) throw new Error("That trip or person was not found.");
  const category = await supabase
    .from("budget_categories")
    .select("name")
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .maybeSingle();
  if (category.error) throw category.error;
  return {
    eventId,
    paidBy: payer.id,
    mine: payer.is_me,
    // Every trip has its own budget category; a trip saved without one
    // (it should not happen) falls back to Miscellaneous.
    category: category.data?.name ?? "Miscellaneous",
  };
}

/** Whether a receipt sits on a trip, paid by someone other than you. */
async function isSomeoneElses(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  receiptId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("receipts")
    .select("month_id")
    .eq("id", receiptId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data !== null && data.month_id === null;
}

const TripAssignment = z.object({
  receiptId: z.string().uuid(),
  /** Null takes the receipt off its trip. */
  eventId: z.string().uuid().nullable(),
  paidBy: z.string().uuid().nullable().optional(),
  eventCategory: z.enum(EVENT_CATEGORIES).nullable().optional(),
});

/**
 * Puts a receipt on a trip (or takes it off), with who paid and its trip
 * category. Who paid decides whether it counts in your monthly budget: yours
 * does, in the pay period of its date; someone else's does not.
 */
export async function assignReceiptToTrip(
  raw: z.input<typeof TripAssignment>,
): Promise<ActionResult> {
  try {
    const input = TripAssignment.parse(raw);
    const { supabase, userId } = await session();
    await assign(supabase, userId, input);
    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Moves receipts already saved onto a trip, as paid by you - what was scanned
 * into the month before the trip existed. Each keeps its pay period and moves
 * into the trip's category; who paid can be changed on the trip afterwards.
 */
export async function moveReceiptsToTrip(
  receiptIds: string[],
  eventId: string,
): Promise<ActionResult<{ moved: number }>> {
  try {
    const ids = z
      .array(z.string().uuid())
      .min(1, "Pick at least one receipt.")
      .max(100)
      .parse(receiptIds);
    z.string().uuid().parse(eventId);
    const { supabase, userId } = await session();
    for (const receiptId of ids) {
      await assign(supabase, userId, { receiptId, eventId, paidBy: null, eventCategory: null });
    }
    revalidateMonth();
    return { ok: true, data: { moved: ids.length } };
  } catch (error) {
    return failure(error);
  }
}

async function assign(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  input: z.output<typeof TripAssignment>,
): Promise<void> {
  const receipt = await supabase
    .from("receipts")
    .select("date, category")
    .eq("id", input.receiptId)
    .eq("user_id", userId)
    .single();
  if (receipt.error) throw receipt.error;

  const trip = input.eventId
    ? await resolveTrip(supabase, userId, input.eventId, input.paidBy ?? null)
    : null;
  const month =
    trip && !trip.mine
      ? null
      : await ensureMonth(
          supabase,
          userId,
          await budgetMonthOf(supabase, userId, receipt.data.date as string),
        );

  // On a trip, the receipt and its lines count under the trip's category;
  // taken off one, they go to Miscellaneous to be re-sorted.
  const category = trip ? trip.category : "Miscellaneous";
  const lines = await supabase
    .from("line_items")
    .update({ category })
    .eq("receipt_id", input.receiptId)
    .eq("user_id", userId);
  if (lines.error) throw lines.error;

  const { error } = await supabase
    .from("receipts")
    .update({
      category,
      month_id: month?.id ?? null,
      event_id: trip?.eventId ?? null,
      paid_by: trip?.paidBy ?? null,
      event_category: trip
        ? (input.eventCategory ?? guessEventCategory(receipt.data.category as string))
        : null,
    })
    .eq("id", input.receiptId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Removes a receipt, its line items (by cascade) and its stored file. */
export async function deleteReceipt(id: string): Promise<ActionResult> {
  try {
    z.string().uuid().parse(id);
    const { supabase, userId } = await session();

    const existing = await supabase
      .from("receipts")
      .select("image_path")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing.error) throw existing.error;

    const deleted = await supabase
      .from("receipts")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (deleted.error) throw deleted.error;

    const path = existing.data?.image_path as string | null | undefined;
    if (path) {
      // One screenshot can hold several transactions, each saved as its own
      // receipt pointing at the same file: keep it while any of them remain.
      const sharing = await supabase
        .from("receipts")
        .select("id", { count: "exact", head: true })
        .eq("image_path", path)
        .eq("user_id", userId);
      // Best effort: a leftover file is untidy but not a failure worth
      // surfacing once the receipt itself is gone.
      if (!sharing.error && (sharing.count ?? 0) === 0) {
        await supabase.storage.from("receipts").remove([path]);
      }
    }

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/** A short-lived URL for viewing a stored receipt image. */
export async function signedReceiptUrl(path: string): Promise<ActionResult<{ url: string }>> {
  try {
    z.string().min(1).max(400).parse(path);
    const { supabase } = await session();
    const { data, error } = await supabase.storage
      .from("receipts")
      .createSignedUrl(path, 60 * 10);
    if (error) throw error;
    return { ok: true, data: { url: data.signedUrl } };
  } catch (error) {
    return failure(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Month summary, budgets and fixed expenses                                  */
/* -------------------------------------------------------------------------- */

const MonthSummaryInput = z.object({
  monthKey: MonthKeySchema,
  salary: AmountSchema,
  salary_after_tax: AmountSchema,
  tithe: AmountSchema,
  rent: AmountSchema,
  investec: AmountSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
});

export type MonthSummaryInput = z.input<typeof MonthSummaryInput>;

export async function saveMonthSummary(raw: MonthSummaryInput): Promise<ActionResult> {
  try {
    const input = MonthSummaryInput.parse(raw);
    const { supabase, userId } = await session();
    const month = await ensureMonth(supabase, userId, input.monthKey);

    const { error } = await supabase
      .from("months")
      .update({
        salary: round2(input.salary),
        salary_after_tax: round2(input.salary_after_tax),
        tithe: round2(input.tithe),
        rent: round2(input.rent),
        investec: round2(input.investec),
        notes: input.notes ?? null,
      })
      .eq("id", month.id)
      .eq("user_id", userId);

    if (error) throw error;

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const BudgetsInput = z.object({
  monthKey: MonthKeySchema,
  budgets: z.array(z.object({ category: CategorySchema, budgeted_amount: AmountSchema })),
  /** Last month's overspend to pay back. Only sent when it was changed. */
  deficit: z.coerce.number().finite().min(0).max(10_000_000).optional(),
});

export type BudgetsInput = z.input<typeof BudgetsInput>;

export async function saveBudgets(raw: BudgetsInput): Promise<ActionResult> {
  try {
    const input = BudgetsInput.parse(raw);
    const { supabase, userId } = await session();
    const month = await ensureMonth(supabase, userId, input.monthKey);

    if (input.deficit !== undefined) {
      const updated = await supabase
        .from("months")
        .update({ deficit: round2(input.deficit) })
        .eq("id", month.id)
        .eq("user_id", userId);
      if (updated.error) {
        if (updated.error.code === "PGRST204" || updated.error.code === "42703") {
          throw new Error(
            "The database is missing the deficit column. Run supabase/migrations/0005_deficit.sql in the Supabase SQL editor first.",
          );
        }
        throw updated.error;
      }
    }

    const { error } = await supabase.from("budgets").upsert(
      input.budgets.map((budget) => ({
        user_id: userId,
        month_id: month.id,
        category: budget.category,
        budgeted_amount: round2(budget.budgeted_amount),
      })),
      { onConflict: "month_id,category" },
    );

    if (error) throw error;

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const FixedExpensesInput = z.object({
  monthKey: MonthKeySchema,
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        amount: AmountSchema,
        category: CategorySchema,
        include_in_budget: z.boolean(),
      }),
    )
    .max(60),
});

export type FixedExpensesInput = z.input<typeof FixedExpensesInput>;

/** Replaces the month's fixed expense list with exactly what was submitted. */
export async function saveFixedExpenses(raw: FixedExpensesInput): Promise<ActionResult> {
  try {
    const input = FixedExpensesInput.parse(raw);
    const { supabase, userId } = await session();
    const month = await ensureMonth(supabase, userId, input.monthKey);

    const seen = new Set<string>();
    for (const item of input.items) {
      const key = item.name.toLowerCase();
      if (seen.has(key)) {
        return { ok: false, error: `"${item.name}" is listed twice. Names must be unique.` };
      }
      seen.add(key);
    }

    const existing = await supabase
      .from("fixed_expenses")
      .select("id, name")
      .eq("month_id", month.id);
    if (existing.error) throw existing.error;

    const keptNames = new Set(input.items.map((item) => item.name));
    const removedIds = ((existing.data ?? []) as { id: string; name: string }[])
      .filter((row) => !keptNames.has(row.name))
      .map((row) => row.id);

    if (removedIds.length > 0) {
      const removed = await supabase
        .from("fixed_expenses")
        .delete()
        .in("id", removedIds)
        .eq("user_id", userId);
      if (removed.error) throw removed.error;
    }

    if (input.items.length > 0) {
      const upserted = await supabase.from("fixed_expenses").upsert(
        input.items.map((item, index) => ({
          user_id: userId,
          month_id: month.id,
          name: item.name,
          amount: round2(item.amount),
          category: item.category,
          include_in_budget: item.include_in_budget,
          position: index,
        })),
        { onConflict: "month_id,name" },
      );
      if (upserted.error) throw upserted.error;
    }

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

const PaydayInput = z.object({
  monthKey: MonthKeySchema,
  /** The day salary arrived, or null for the usual 24th of the month before. */
  payday: DateSchema.nullable(),
});

export type PaydayInput = z.input<typeof PaydayInput>;

/**
 * Moves the day a budget month starts - for when salary lands early because
 * the 24th is a weekend. Receipts and payments either side of the old and new
 * boundary are re-filed, so the two months always add up to what was spent.
 */
export async function savePayday(raw: PaydayInput): Promise<ActionResult> {
  try {
    const input = PaydayInput.parse(raw);
    const { supabase, userId } = await session();

    const before = await listMonths(supabase, userId);
    if (input.payday) {
      const problem = paydayProblem(input.monthKey, input.payday, before);
      if (problem) return { ok: false, error: problem };
    }

    const month = await ensureMonth(supabase, userId, input.monthKey);
    const updated = await supabase
      .from("months")
      .update({ period_start: input.payday })
      .eq("id", month.id)
      .eq("user_id", userId);
    if (updated.error) {
      if (updated.error.code === "PGRST204" || updated.error.code === "42703") {
        throw new Error(
          "The database is missing the payday column. Run supabase/migrations/0004_pay_cycle.sql in the Supabase SQL editor first.",
        );
      }
      throw updated.error;
    }

    const starts = [
      ...before.filter((s) => s.month !== input.monthKey),
      { month: input.monthKey, periodStart: input.payday },
    ];

    // Only this month and the one before share the boundary that moved.
    const neighbours = await supabase
      .from("months")
      .select("id, month")
      .eq("user_id", userId)
      .in("month", [monthKeyToDate(shiftMonth(input.monthKey, -1)), monthKeyToDate(input.monthKey)]);
    if (neighbours.error) throw neighbours.error;
    const keyOf = new Map(
      ((neighbours.data ?? []) as { id: string; month: string }[]).map((row) => [
        row.id,
        row.month.slice(0, 7),
      ]),
    );
    const monthIds = [...keyOf.keys()];

    for (const table of ["receipts", "income"] as const) {
      const rows = await supabase
        .from(table)
        .select("id, month_id, date")
        .eq("user_id", userId)
        .in("month_id", monthIds);
      if (rows.error) throw rows.error;

      for (const row of (rows.data ?? []) as { id: string; month_id: string; date: string }[]) {
        const target = budgetMonthFor(row.date, starts);
        if (target === keyOf.get(row.month_id)) continue;
        const home = await ensureMonth(supabase, userId, target);
        const moved = await supabase
          .from(table)
          .update({ month_id: home.id })
          .eq("id", row.id)
          .eq("user_id", userId);
        if (moved.error) throw moved.error;
      }
    }

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Income                                                                     */
/* -------------------------------------------------------------------------- */

const IncomeInput = z.object({
  source: z.string().trim().min(1).max(160),
  date: DateSchema,
  amount: AmountSchema,
  note: z.string().trim().max(500).nullable().optional(),
});

export type IncomeInput = z.input<typeof IncomeInput>;

/** Records money that came in, e.g. someone sending money or a refund. */
export async function saveIncome(raw: IncomeInput): Promise<ActionResult<{ id: string }>> {
  try {
    const input = IncomeInput.parse(raw);
    const { supabase, userId } = await session();
    // Like an expense, income belongs to the pay period it arrived in.
    const month = await ensureMonth(
      supabase,
      userId,
      await budgetMonthOf(supabase, userId, input.date),
    );

    const inserted = await supabase
      .from("income")
      .insert({
        user_id: userId,
        month_id: month.id,
        source: input.source,
        date: input.date,
        amount: round2(input.amount),
        note: input.note ?? null,
      })
      .select("id")
      .single();

    if (inserted.error) throw inserted.error;

    revalidateMonth();
    return { ok: true, data: { id: inserted.data.id as string } };
  } catch (error) {
    return failure(error);
  }
}

const UpdateIncomeInput = z.object({
  id: z.string().uuid(),
  source: z.string().trim().min(1).max(160).optional(),
  date: DateSchema.optional(),
  amount: AmountSchema.optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export type UpdateIncomeInput = z.input<typeof UpdateIncomeInput>;

export async function updateIncome(raw: UpdateIncomeInput): Promise<ActionResult> {
  try {
    const { id, ...fields } = UpdateIncomeInput.parse(raw);
    const { supabase, userId } = await session();

    if (Object.keys(fields).length > 0) {
      const patch = { ...fields } as Record<string, unknown>;
      if (typeof fields.amount === "number") patch.amount = round2(fields.amount);
      if (fields.date) {
        const month = await ensureMonth(
          supabase,
          userId,
          await budgetMonthOf(supabase, userId, fields.date),
        );
        patch.month_id = month.id;
      }

      const { error } = await supabase
        .from("income")
        .update(patch)
        .eq("id", id)
        .eq("user_id", userId);
      if (error) throw error;
    }

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteIncome(id: string): Promise<ActionResult> {
  try {
    z.string().uuid().parse(id);
    const { supabase, userId } = await session();

    const { error } = await supabase
      .from("income")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;

    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Your own categories                                                        */
/* -------------------------------------------------------------------------- */

const CategoryName = z
  .string()
  .trim()
  .min(1, "Name the category.")
  .max(34, "Keep the name under 35 characters.");

/** Adds a category of your own, next to the built-in six. */
export async function addCategory(name: string): Promise<ActionResult> {
  try {
    const clean = CategoryName.parse(name);
    const { supabase, userId } = await session();
    const { error } = await supabase
      .from("budget_categories")
      .insert({ user_id: userId, name: clean });
    if (error?.code === "23505") return { ok: false, error: `You already have "${clean}".` };
    if (error?.code === "23514") return { ok: false, error: `"${clean}" is a built-in category.` };
    if (error) throw error;
    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/** Renames one of your own categories, and everything filed under it. */
export async function renameCategory(from: string, to: string): Promise<ActionResult> {
  try {
    const clean = CategoryName.parse(to);
    const { supabase, userId } = await session();
    if (clean === from) return { ok: true };
    const renamed = await supabase
      .from("budget_categories")
      .update({ name: clean })
      .eq("user_id", userId)
      .eq("name", from)
      .is("event_id", null)
      .select("id");
    if (renamed.error?.code === "23505") return { ok: false, error: `You already have "${clean}".` };
    if (renamed.error?.code === "23514") return { ok: false, error: `"${clean}" is a built-in category.` };
    if (renamed.error) throw renamed.error;
    if ((renamed.data ?? []).length === 0) {
      return { ok: false, error: "Only your own categories can be renamed." };
    }
    await moveCategoryRows(supabase, userId, from, clean);
    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Removes one of your own categories. What was filed under it moves to
 * Miscellaneous, so no rand goes missing; its budgets go with it.
 */
export async function removeCategory(name: string): Promise<ActionResult> {
  try {
    CategoryName.parse(name);
    const { supabase, userId } = await session();
    const own = await supabase
      .from("budget_categories")
      .select("id, event_id")
      .eq("user_id", userId)
      .eq("name", name)
      .maybeSingle();
    if (own.error) throw own.error;
    if (!own.data) return { ok: false, error: "Only your own categories can be removed." };
    if (own.data.event_id) {
      return { ok: false, error: "This is a trip's category: it goes when the trip is deleted." };
    }
    await moveCategoryRows(supabase, userId, name, "Miscellaneous", { dropBudgets: true });
    const { error } = await supabase
      .from("budget_categories")
      .delete()
      .eq("id", own.data.id)
      .eq("user_id", userId);
    if (error) throw error;
    revalidateMonth();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
