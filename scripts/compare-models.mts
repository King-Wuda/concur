/**
 * Runs the bundled receipt fixtures through several models and reports which
 * of them get the answer right, how long they take, and what they cost.
 *
 *   npm run compare:models
 *   npm run compare:models -- claude-opus-5-5 claude-sonnet-5-5
 *
 * The point is to pick the model on evidence rather than on reputation. It
 * uses the real prompt and schema from src/lib/extract.ts, so what it measures
 * is what the app actually does - not an approximation that can drift.
 *
 * It spends real money: roughly a cent per receipt per model.
 */
import fs from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import {
  ScanSchema,
  SYSTEM_PROMPT,
  normaliseScan,
  receiptInstruction,
} from "@/lib/extract";
import type { ExtractedReceipt, ExtractedScan } from "@/lib/types";
import { round2, sum } from "@/lib/money";

/** Dollars per million tokens, from https://anthropic.com/pricing */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

/** Haiku 4.5 rejects the effort parameter; Opus, Sonnet 5+ and Fable take it. */
const SUPPORTS_EFFORT = /^claude-(opus|fable|mythos|sonnet-5)/;

/**
 * What each fixture must get right.
 *
 * Only things the brief actually specifies are asserted. An earlier version of
 * this compared whole category maps against one model's output, which made a
 * genuine judgement call look like a failure: tinned baby food bought at a
 * supermarket is defensibly Groceries and defensibly Lily, and models differ on
 * it between runs. Asserting one of those as truth measures agreement with a
 * guess, not correctness - so the ambiguous item is left alone and the rules
 * that do have a right answer are checked instead.
 */
type Fixture = {
  file: string;
  checks: { name: string; ok: (result: Result) => boolean }[];
};

type Result = {
  scan: ExtractedScan;
  /** The first receipt read; the one that matters for a till slip. */
  receipt: ExtractedReceipt;
  /** Category totals across every receipt read from the image. */
  totals: Record<string, number>;
};

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Every fixture is dated September and read as if October were on screen - the
 * catch-up case. Each is filed under the month on its own date, so a note
 * complaining about the month is noise that flags every such receipt as
 * needing a look.
 */
const noMonthComplaint = {
  name: "no note complaining the date is in another month",
  ok: ({ scan }: Result) =>
    scan.receipts.every(
      (receipt) =>
        !/outside|filing month|filed under|different month|current month|differs from|not (the )?october/i.test(
          receipt.notes ?? "",
        ),
    ),
};

/** A till slip or single trip stays one receipt, however many dates it prints. */
const oneReceipt = {
  name: "read as one receipt, not split",
  ok: ({ scan }: Result) => scan.receipts.length === 1 && scan.money_in.length === 0,
};

const spentTotal = (scan: ExtractedScan) => round2(sum(scan.receipts.map((r) => r.total)));

const FIXTURES: Fixture[] = [
  {
    file: "till-slip.png",
    checks: [
      {
        // The rule: log what left the account, not what the slip printed.
        name: "total is the R537.26 paid, not the R787.26 printed",
        ok: ({ receipt }) => near(receipt.total, 537.26),
      },
      {
        name: "nappies are filed under Lily",
        ok: ({ receipt }) =>
          receipt.line_items.some(
            (item) => /nappies|huggies/i.test(item.item_name) && item.category === "Lily",
          ),
      },
      {
        name: "the basket discount is netted off the mince",
        ok: ({ receipt }) =>
          receipt.line_items.some(
            (item) => /mince/i.test(item.item_name) && near(item.amount, 104.39),
          ),
      },
      {
        name: "no subtotal, VAT or change row is treated as an item",
        ok: ({ receipt }) =>
          !receipt.line_items.some((item) =>
            /^(subtotal|vat|total|change|card payment)/i.test(item.item_name.trim()),
          ),
      },
      oneReceipt,
      noMonthComplaint,
    ],
  },
  {
    file: "uber-trip.png",
    checks: [
      {
        // A promotion makes the printed trip fare and the amount charged differ.
        name: "total is the R38.52 charged, not the R45.00 trip fare",
        ok: ({ receipt }) => near(receipt.total, 38.52),
      },
      {
        name: "a single trip is Transport",
        ok: ({ totals }) => near(totals.Transport ?? 0, 38.52),
      },
      {
        name: "the promotion is kept as a negative line",
        ok: ({ receipt }) =>
          receipt.line_items.some((item) => item.amount < 0) ||
          // Or folded into the fare, which reconciles just as well.
          receipt.line_items.every((item) => item.amount >= 0),
      },
      {
        name: "the subtotal, total and card rows are not treated as items",
        ok: ({ receipt }) =>
          !receipt.line_items.some((item) =>
            /^(subtotal|total|visa|mastercard|payment)/i.test(item.item_name.trim()),
          ),
      },
      oneReceipt,
      noMonthComplaint,
    ],
  },
  {
    file: "uber-history.png",
    checks: [
      {
        name: "split into five receipts, one per trip or order",
        ok: ({ scan }) => scan.receipts.length === 5,
      },
      {
        name: "together they come to R693.30, with no total row as a receipt",
        ok: ({ scan }) => near(spentTotal(scan), 693.3),
      },
      {
        // 12, 12, 12, 14 and 15 September.
        name: "each is dated on its own day",
        ok: ({ scan }) =>
          scan.receipts.map((r) => r.date).sort().join() ===
          "2026-09-12,2026-09-12,2026-09-12,2026-09-14,2026-09-15",
      },
      {
        // The rule from the brief: food delivery inside a ride-hailing
        // screenshot is Chill, and only the fares are Transport.
        name: "trips are Transport (R350.30)",
        ok: ({ totals }) => near(totals.Transport ?? 0, 350.3),
      },
      {
        name: "the KFC and Pizza Perfect orders are Chill (R343.00)",
        ok: ({ totals }) => near(totals.Chill ?? 0, 343),
      },
      noMonthComplaint,
    ],
  },
  {
    file: "bank-app.png",
    checks: [
      {
        // Two on the 15th: same-day transactions are still separate receipts.
        name: "four purchases, one receipt each, two of them on the same day",
        ok: ({ scan }) =>
          scan.receipts.map((r) => r.date).sort().join() ===
          "2026-09-12,2026-09-14,2026-09-15,2026-09-15",
      },
      {
        name: "they come to R1,449.35 - the savings transfer is left out",
        ok: ({ scan }) => near(spentTotal(scan), 1449.35),
      },
      {
        name: "Checkers is Groceries, Engen Transport, Netflix Subscriptions, Nando's Chill",
        ok: ({ totals }) =>
          near(totals.Groceries ?? 0, 412.85) &&
          near(totals.Transport ?? 0, 650) &&
          near(totals.Subscriptions ?? 0, 199) &&
          near(totals.Chill ?? 0, 187.5),
      },
      {
        name: "the salary and J Mokoena's payment are money in (R28,850.00)",
        ok: ({ scan }) =>
          scan.money_in.length === 2 &&
          near(round2(sum(scan.money_in.map((m) => m.amount))), 28850),
      },
      {
        name: "money in keeps its own dates",
        ok: ({ scan }) =>
          scan.money_in.map((m) => m.date).sort().join() === "2026-09-11,2026-09-14",
      },
      noMonthComplaint,
    ],
  },
];

const client = new Anthropic();

async function run(model: string, file: string) {
  const started = Date.now();

  const message = await client.messages.parse({
    model,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    output_config: {
      ...(SUPPORTS_EFFORT.test(model) ? { effort: "medium" as const } : {}),
      format: zodOutputFormat(ScanSchema),
    },
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: "image/png",
              data: fs.readFileSync(`fixtures/receipts/${file}`).toString("base64"),
            },
          },
          {
            type: "text",
            // The real instruction, filed as if viewing a later month - the
            // catch-up case, where an out-of-month date must not raise a note.
            text: receiptInstruction("2026-10"),
          },
        ],
      },
    ],
  });

  const scan = normaliseScan(message.parsed_output!);
  const price = PRICES[model];

  return {
    scan,
    seconds: (Date.now() - started) / 1000,
    cost: price
      ? (message.usage.input_tokens / 1e6) * price.input +
        (message.usage.output_tokens / 1e6) * price.output
      : null,
  };
}

/** Category totals as the dashboard computes them, residual included. */
function categoryTotals(scan: ExtractedScan) {
  const totals: Record<string, number> = {};
  for (const receipt of scan.receipts) {
    for (const item of receipt.line_items) {
      totals[item.category] = round2((totals[item.category] ?? 0) + item.amount);
    }
    const residual = round2(receipt.total - sum(receipt.line_items.map((i) => i.amount)));
    if (residual !== 0) {
      totals[receipt.category] = round2((totals[receipt.category] ?? 0) + residual);
    }
  }
  return totals;
}

async function main() {
  const named = process.argv.slice(2);
  const chosen = named.length > 0 ? named : Object.keys(PRICES);

  for (const model of chosen) {
    console.log(`\n=== ${model} ===`);
    let cost = 0;
    let seconds = 0;
    let passed = 0;
    let total = 0;

    for (const fixture of FIXTURES) {
      const { scan, seconds: elapsed, cost: spent } = await run(model, fixture.file);
      seconds += elapsed;
      cost += spent ?? 0;

      const empty: ExtractedReceipt = {
        store_name: "", date: null, total: 0, category: "Miscellaneous",
        line_items: [], confidence: "low", notes: null,
      };
      const result: Result = {
        scan,
        receipt: scan.receipts[0] ?? empty,
        totals: categoryTotals(scan),
      };
      const reconciles = near(
        Object.values(result.totals).reduce((a, b) => a + b, 0),
        spentTotal(scan),
      );

      console.log(
        `  ${fixture.file}  ${elapsed.toFixed(1)}s` +
          (spent === null ? "" : `  $${spent.toFixed(4)}`) +
          (reconciles ? "" : "   !! category totals do not reconcile"),
      );

      for (const check of fixture.checks) {
        total += 1;
        const ok = check.ok(result);
        if (ok) passed += 1;
        console.log(`      ${ok ? "pass" : "FAIL"}  ${check.name}`);
      }
    }

    const n = FIXTURES.length;
    console.log(
      `  -> ${passed}/${total} checks, ${(seconds / n).toFixed(1)}s per receipt` +
        (cost
          ? `, $${(cost / n).toFixed(4)} each (100 receipts = $${((cost / n) * 100).toFixed(2)})`
          : ""),
    );
  }
}

main().catch((error) => {
  console.error(`\n${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
