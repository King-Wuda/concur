import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import * as z from "zod";

import { CATEGORIES, toCategory } from "@/lib/categories";
import { round2, sum } from "@/lib/money";
import type { ExtractedMoneyIn, ExtractedReceipt, ExtractedScan } from "@/lib/types";

/**
 * Reads a receipt photo, screenshot or PDF with Claude and returns structured
 * drafts the user can review: one receipt for a till slip, or one per
 * transaction for a screenshot listing several (a banking app, an Uber
 * history), plus any money that came in. Nothing here writes to the database - the draft is only a
 * proposal until the user confirms it in the review screen.
 */

/**
 * Which model reads receipts.
 *
 * Sonnet 5.5 rather than Opus: it is half the price, and on a receipt the work
 * is reading printed numbers off an image, not reasoning - a task where the
 * extra capability has little to bite on. RECEIPT_MODEL overrides it without a
 * code change, so a different model can be tried against the fixtures in
 * fixtures/receipts/ and kept or dropped on the evidence.
 */
const MODEL = process.env.RECEIPT_MODEL || "claude-sonnet-5-5";

/** Opus, Sonnet 5+ and Fable take an effort level; Haiku 4.5 rejects it. */
const SUPPORTS_EFFORT = /^claude-(opus|fable|mythos|sonnet-5)/;

export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const SUPPORTED_MIME_TYPES = [...SUPPORTED_IMAGE_TYPES, "application/pdf"] as const;

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

export function isSupportedMimeType(value: string): value is SupportedMimeType {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(value);
}

/** Thrown when this particular file could not be turned into a receipt. */
export class ExtractionError extends Error {}

/**
 * Thrown when the problem is the setup rather than the receipt - no API key,
 * no credit, rate limited. These need an answer from whoever runs the app, so
 * they are worth saying out loud rather than hiding behind "try again".
 */
export class ExtractionUnavailableError extends Error {}

const LineItemSchema = z.object({
  item_name: z
    .string()
    .describe("The item exactly as printed on the receipt, tidied of OCR noise."),
  amount: z
    .number()
    .describe(
      "Amount actually paid for this line in rand, after any per-item discount. " +
        "Discount, voucher and gift-card lines are negative.",
    ),
  quantity: z
    .number()
    .nullable()
    .describe("Quantity or weight if the receipt shows one, otherwise null."),
  category: z
    .enum(CATEGORIES)
    .describe("Category for this individual line, usually the same as the receipt category."),
});

export const ReceiptSchema = z.object({
  store_name: z
    .string()
    .describe(
      "Merchant or store name. For a ride-hailing or delivery screenshot use the " +
        "underlying merchant where it is shown, e.g. 'Uber Eats - KFC'.",
    ),
  date: z
    .string()
    .nullable()
    .describe(
      "Purchase date as YYYY-MM-DD. For a transaction in a list, that " +
        "transaction's own date. Null only if no date is shown for it at all.",
    ),
  total: z
    .number()
    .describe(
      "Total actually paid out of pocket in rand, after discounts, vouchers and " +
        "gift cards have been deducted. Never the pre-discount retail total.",
    ),
  category: z.enum(CATEGORIES).describe("Best category for the receipt as a whole."),
  line_items: z
    .array(LineItemSchema)
    .describe(
      "Every individual purchased line on the receipt. Never a summary row: no " +
        "subtotal, VAT, total, rounding, tender, change or loyalty-points lines.",
    ),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe("How confident you are in the numbers, given image quality."),
  notes: z
    .string()
    .nullable()
    .describe(
      "One short sentence for the user only if something needs their attention " +
        "(unreadable line, missing total, split payment). Otherwise null.",
    ),
});

export const MoneyInSchema = z.object({
  source: z
    .string()
    .describe("Who or what it came from, as shown, tidied - e.g. 'Salary - Acme', 'J Smith'."),
  date: z
    .string()
    .nullable()
    .describe("Date it came in as YYYY-MM-DD, or null if none is shown."),
  amount: z.number().describe("Amount received in rand, as a positive number."),
});

/** Everything one image holds: receipts going out, and money coming in. */
export const ScanSchema = z.object({
  receipts: z
    .array(ReceiptSchema)
    .describe(
      "One entry per receipt. A till slip is one; a list of transactions is one per transaction.",
    ),
  money_in: z
    .array(MoneyInSchema)
    .describe("Money received shown in a list of transactions. Empty for a till slip."),
});

export const SYSTEM_PROMPT = `You read South African till slips, invoices, and payment
screenshots and turn them into structured data for a personal monthly budget.

All amounts are South African Rand (ZAR). Return plain numbers with no currency
symbol, no thousands separators, and a full stop as the decimal separator.

Capture every individual purchased line item with its own name and amount. Do
not collapse items together, and do not stop at the total. Exclude summary rows
- subtotal, VAT/tax, total, rounding, change, tender/card lines, loyalty points
and balance carried forward are not line items.

Amounts are what came out of pocket:
- Apply discounts, specials, vouchers and gift cards. If a gift card or voucher
  covered part of the purchase, the total is what was actually paid after it,
  never the full retail price.
- Where a discount applies to one item, put the net amount on that item. Where
  it applies to the whole basket, add it as its own negative line item. A
  discount line that names a product (for example "XTRA SAVINGS - MINCE")
  applies to that product: fold it into that item's amount and do not list the
  discount separately.
- If a line shows quantity x unit price, the amount is the line total.

Categories - use exactly these six:
- Groceries: supermarkets and household food shopping.
- Transport: ride-hailing trips, fuel, taxis, public transport, parking, tolls.
- Chill: restaurants, takeaways, food delivery, bars, entertainment.
- Subscriptions: recurring monthly services.
- Lily: anything bought for Lily.
- Miscellaneous: anything that fits none of the above.

Important classification rule: a food order that appears inside a ride-hailing
or delivery app screenshot (for example KFC or Pizza Perfect in an Uber or Bolt
history) is Chill, not Transport. Only the actual trip fares in such a
screenshot are Transport. Each order and each trip is its own receipt, so each
gets its own category.

In a banking app, categorise each transaction by its merchant: a supermarket is
Groceries, a fuel station or Uber trip is Transport, a restaurant or takeaway is
Chill, Netflix or a gym debit order is Subscriptions.

One image can hold several receipts:
- A till slip, invoice or a single trip/order receipt is ONE receipt, with its
  purchased items as line items - even if it prints more than one date.
- A list of separate transactions - a banking app's transaction history, a bank
  statement, a card's recent activity, an Uber, Bolt or delivery-app history - is
  one receipt PER TRANSACTION, even when two happened on the same day. Each gets
  its own merchant, its own date and its own amount, with a single line item for
  the transaction itself (the description as shown, tidied). Never merge
  separate transactions into one receipt and never add them up.
- Return the receipts in the order they appear in the image.

Money coming in: in a list of transactions, a credit - salary, someone paying
or sending money, a refund, a reversal - is not spending. Put each one in
money_in rather than receipts. Declined, reversed or cancelled transactions,
balances and running totals are neither: leave them out.

Pending purchases are spending. A card purchase marked "Pending", "Authorised"
or "Processing", or shown with an hourglass or clock icon, has already been
paid for; the bank simply has not settled it yet. Give each one its own receipt
exactly like a settled purchase, and set its notes to "Still pending at the
bank." so the person can check it is not added a second time once it clears.

Banking apps often show their own category under a transaction ("Movies",
"Events and Tickets", "Takeaways"). Use it as a hint for which of the six
categories fits - cinema, events and tickets are Chill - but never return the
bank's label itself as a category.

Ignore transfers between the person's own accounts (for example "Transfer to
Savings") in both lists.

Dates: use the date printed for each receipt or transaction. In a list where a
date heading ("Today", "Yesterday", "3 Dec") sits above several transactions,
every transaction under it has that date; resolve "Today" and "Yesterday" from
today's date. Receipts are often filed days or weeks after the purchase, so
never comment on how a date relates to today or to any month; that is expected
and is handled elsewhere.

Be accurate rather than complete: if a figure is genuinely unreadable, leave the
line out, set confidence to low, and say so in notes. Never invent an amount.
If the image holds no receipt or transaction at all, return both lists empty.`;

let cachedClient: Anthropic | null = null;

function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ExtractionUnavailableError(
      "No Anthropic API key is configured, so photos cannot be read. Set ANTHROPIC_API_KEY and redeploy.",
    );
  }
  cachedClient ??= new Anthropic();
  return cachedClient;
}

/**
 * Turns an SDK error into something worth showing someone holding a phone.
 * Most specific first: the billing and key problems are indistinguishable from
 * a transient failure unless the message is read, and telling someone to "try
 * again in a moment" when their account is out of credit sends them looking in
 * entirely the wrong place.
 */
function describeApiError(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) {
    return new ExtractionUnavailableError(
      "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.",
    );
  }

  if (error instanceof Anthropic.PermissionDeniedError) {
    return new ExtractionUnavailableError(
      "This Anthropic API key is not allowed to use the model photos are read with.",
    );
  }

  if (error instanceof Anthropic.RateLimitError) {
    return new ExtractionUnavailableError(
      "Too many scans at once - the Anthropic API is rate limiting. Wait a minute and try again.",
    );
  }

  if (error instanceof Anthropic.BadRequestError) {
    // Out of credit arrives as a 400, not a 402, and reads as a generic bad
    // request unless the message is inspected.
    if (/credit balance/i.test(error.message)) {
      return new ExtractionUnavailableError(
        "The Anthropic account is out of credit. Top it up under Plans & Billing at console.anthropic.com.",
      );
    }
    return new ExtractionError(
      "The Anthropic API rejected that file. Try a clearer photo, or a smaller one.",
    );
  }

  if (
    error instanceof Anthropic.InternalServerError ||
    error instanceof Anthropic.APIConnectionError
  ) {
    return new ExtractionUnavailableError(
      "Could not reach the Anthropic API just now. Try again in a moment.",
    );
  }

  return error instanceof Error ? error : new Error(String(error));
}

function documentBlock(
  base64: string,
  mimeType: SupportedMimeType,
): Anthropic.ContentBlockParam {
  if (mimeType === "application/pdf") {
    return {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: base64 },
    };
  }
  return {
    type: "image",
    source: { type: "base64", media_type: mimeType, data: base64 },
  };
}

export type ExtractInput = {
  base64: string;
  mimeType: SupportedMimeType;
  /** Overrides RECEIPT_MODEL for one call; used when comparing models. */
  model?: string;
  /**
   * The month being worked on, as "YYYY-MM". Used only as a hint for receipts
   * that print an ambiguous or partial date.
   */
  monthHint?: string;
};

/**
 * The per-request half of the prompt. Exported so scripts/compare-models runs
 * exactly what the app sends rather than a copy that can drift from it.
 */
export function receiptInstruction(
  monthHint?: string,
  today: string = new Date().toISOString().slice(0, 10),
): string {
  return [
    "Extract every receipt and transaction in this image.",
    `Today is ${today}.`,
    // Only a tiebreak for a date printed without its year or month. Each receipt
    // is filed under the month on its own date, so a slip from another month is
    // normal - catching up on last week's pile - and not worth a note.
    monthHint
      ? `If a date is missing its month or year, assume it falls in or near ${monthHint}.` +
        " A receipt dated in a different month is expected and needs no note."
      : null,
    "If no date is shown for one, return null for its date rather than guessing.",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function extractReceipt({
  base64,
  mimeType,
  monthHint,
  model = MODEL,
}: ExtractInput): Promise<ExtractedScan> {
  const instruction = receiptInstruction(monthHint);

  let message;
  try {
    message = await client().messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      output_config: {
        // Not every model takes an effort level - Haiku 4.5 rejects the
        // parameter outright - so it is only sent where it is understood,
        // which keeps RECEIPT_MODEL free to name any current model.
        ...(SUPPORTS_EFFORT.test(model) ? { effort: "medium" as const } : {}),
        format: zodOutputFormat(ScanSchema),
      },
      messages: [
        {
          role: "user",
          content: [documentBlock(base64, mimeType), { type: "text", text: instruction }],
        },
      ],
    });
  } catch (error) {
    if (error instanceof ExtractionUnavailableError) throw error;
    throw describeApiError(error);
  }

  if (message.stop_reason === "refusal") {
    throw new ExtractionError(
      "The model declined to read this file. Try a clearer photo of the receipt itself.",
    );
  }

  if (message.stop_reason === "max_tokens") {
    throw new ExtractionError(
      "This receipt was too long to read in one pass. Try photographing it in two halves.",
    );
  }

  const scan = message.parsed_output ? normaliseScan(message.parsed_output) : null;
  if (!scan || (scan.receipts.length === 0 && scan.money_in.length === 0)) {
    throw new ExtractionError(
      "Could not find a receipt or transaction in that file. Check that the whole slip or screenshot is in frame and in focus.",
    );
  }
  return scan;
}

/**
 * Tidies a whole image's worth: each receipt as below, empty ones dropped (a
 * receipt with no amount and nothing on it is a misread, not a purchase), and
 * money in kept only where an amount was actually read.
 */
export function normaliseScan(parsed: z.infer<typeof ScanSchema>): ExtractedScan {
  const receipts = parsed.receipts
    .map(normaliseExtraction)
    .filter((receipt) => receipt.total !== 0 || receipt.line_items.length > 0);

  const moneyIn: ExtractedMoneyIn[] = parsed.money_in
    .map((entry) => ({
      source: entry.source.trim() || "Money in",
      date: normaliseDate(entry.date),
      // Some banking apps print credits with a plus, some with a minus.
      amount: round2(Math.abs(entry.amount)),
    }))
    .filter((entry) => entry.amount > 0);

  return { receipts, money_in: moneyIn };
}

/**
 * Tidies the model's output into something the review screen can trust:
 * amounts rounded to cents, categories guaranteed valid, empty lines dropped,
 * and a total that is never left at zero when the line items say otherwise.
 */
export function normaliseExtraction(parsed: z.infer<typeof ReceiptSchema>): ExtractedReceipt {
  const lineItems = parsed.line_items
    .map((item) => ({
      item_name: item.item_name.trim() || "Item",
      amount: round2(item.amount),
      quantity:
        item.quantity === null || !Number.isFinite(item.quantity)
          ? null
          : round2(item.quantity),
      category: toCategory(item.category),
    }))
    .filter((item) => item.item_name.length > 0);

  const itemsTotal = sum(lineItems.map((item) => item.amount));
  const total = round2(parsed.total);

  return {
    store_name: parsed.store_name.trim() || "Unknown store",
    date: normaliseDate(parsed.date),
    // A zero total with real line items is almost always a missed total row.
    total: total === 0 && itemsTotal !== 0 ? itemsTotal : total,
    category: toCategory(parsed.category),
    line_items: lineItems,
    confidence: parsed.confidence,
    notes: parsed.notes?.trim() || null,
  };
}

function normaliseDate(value: string | null): string | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return `${year}-${month}-${day}`;
}

/* -------------------------------------------------------------------------- */
/* Notes: photos of handwritten or printed notes, typed out.                  */
/* -------------------------------------------------------------------------- */

export const NotesTranscriptSchema = z.object({
  text: z
    .string()
    .describe(
      "Everything written on the pages, word for word, in reading order. Keep the " +
        "writer's structure: headings on their own line, bullets as '- ', numbered " +
        "points as '1. ', a blank line between paragraphs and between pages.",
    ),
  suggested_title: z
    .string()
    .nullable()
    .describe("A heading written at the top of the notes, if there is one. Otherwise null."),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe("How sure you are of the transcription, given the handwriting and image quality."),
  notes: z
    .string()
    .nullable()
    .describe(
      "One short sentence for the writer only if something needs their attention " +
        "(a page cut off, words you could not read). Otherwise null.",
    ),
});

export const NOTES_SYSTEM_PROMPT = `You type out photographs of someone's own notes - handwritten
or printed - on what they learnt from a book, series, anime, movie or biography.

Transcribe faithfully. Do not summarise, reword, correct their opinions, or add
anything of your own: these are their words. Fix only obvious spelling slips in
the handwriting itself.

Keep their structure: headings on their own line, bullets as "- ", numbered
points as "1. ", arrows as "->", and a blank line between paragraphs. When there
are several photos they are pages in order; separate pages with a blank line.

If a word is genuinely unreadable, write [?] in its place, set confidence to low
and say so in notes. Never guess a whole sentence.`;

export type NoteImage = { base64: string; mimeType: SupportedMimeType };

export type NotesTranscript = {
  text: string;
  suggested_title: string | null;
  confidence: "high" | "medium" | "low";
  notes: string | null;
};

export async function transcribeNotes(
  images: readonly NoteImage[],
  model: string = MODEL,
): Promise<NotesTranscript> {
  if (images.length === 0) throw new ExtractionError("There were no pages to read.");

  let message;
  try {
    message = await client().messages.parse({
      model,
      max_tokens: 16000,
      system: NOTES_SYSTEM_PROMPT,
      output_config: {
        ...(SUPPORTS_EFFORT.test(model) ? { effort: "medium" as const } : {}),
        format: zodOutputFormat(NotesTranscriptSchema),
      },
      messages: [
        {
          role: "user",
          content: [
            ...images.map((image) => documentBlock(image.base64, image.mimeType)),
            {
              type: "text",
              text:
                images.length === 1
                  ? "Type out these notes."
                  : `Type out these notes: ${images.length} pages, in order.`,
            },
          ],
        },
      ],
    });
  } catch (error) {
    if (error instanceof ExtractionUnavailableError) throw error;
    throw describeApiError(error);
  }

  if (message.stop_reason === "refusal") {
    throw new ExtractionError("The model declined to read these pages. Try a clearer photo.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new ExtractionError("Those notes were too long to read in one go. Scan fewer pages at a time.");
  }

  const parsed = message.parsed_output;
  if (!parsed || !parsed.text.trim()) {
    throw new ExtractionError(
      "Could not find any writing in that photo. Check the page is in frame and in focus.",
    );
  }

  return {
    text: parsed.text.trim(),
    suggested_title: parsed.suggested_title?.trim() || null,
    confidence: parsed.confidence,
    notes: parsed.notes?.trim() || null,
  };
}
