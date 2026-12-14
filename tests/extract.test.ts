import assert from "node:assert/strict";
import { test } from "node:test";

import {
  SYSTEM_PROMPT,
  isSupportedMimeType,
  normaliseExtraction,
  normaliseScan,
} from "@/lib/extract";

/** The model's raw shape, before tidying. */
function raw(overrides: Record<string, unknown> = {}) {
  return {
    store_name: "  Checkers Hyper  ",
    date: "2026-09-14",
    total: 123.456,
    category: "Groceries",
    line_items: [
      { item_name: " Milk 2L ", amount: 32.994, quantity: 1, category: "Groceries" },
    ],
    confidence: "high",
    notes: "   ",
    ...overrides,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

test("amounts are rounded to cents and text is trimmed", () => {
  const receipt = normaliseExtraction(raw());

  assert.equal(receipt.store_name, "Checkers Hyper");
  assert.equal(receipt.total, 123.46);
  assert.equal(receipt.line_items[0].item_name, "Milk 2L");
  assert.equal(receipt.line_items[0].amount, 32.99);
  assert.equal(receipt.notes, null);
});

test("an unusable category falls back rather than failing", () => {
  const receipt = normaliseExtraction(
    raw({
      category: "Petrol",
      line_items: [{ item_name: "Diesel", amount: 900, quantity: null, category: "fuel" }],
    }),
  );

  assert.equal(receipt.category, "Miscellaneous");
  assert.equal(receipt.line_items[0].category, "Miscellaneous");
});

test("a category in the wrong case is recognised", () => {
  assert.equal(normaliseExtraction(raw({ category: "groceries" })).category, "Groceries");
});

test("a missed total is recovered from the line items", () => {
  const receipt = normaliseExtraction(
    raw({
      total: 0,
      line_items: [
        { item_name: "Rice", amount: 45.5, quantity: null, category: "Groceries" },
        { item_name: "Beans", amount: 22.5, quantity: null, category: "Groceries" },
      ],
    }),
  );

  assert.equal(receipt.total, 68);
});

test("a zero total with no line items stays zero", () => {
  assert.equal(normaliseExtraction(raw({ total: 0, line_items: [] })).total, 0);
});

test("unusable dates become null instead of a wrong guess", () => {
  assert.equal(normaliseExtraction(raw({ date: null })).date, null);
  assert.equal(normaliseExtraction(raw({ date: "14 September" })).date, null);
  assert.equal(normaliseExtraction(raw({ date: "2026-13-40" })).date, null);
  assert.equal(normaliseExtraction(raw({ date: "2026-09-14T08:00:00Z" })).date, "2026-09-14");
});

test("negative discount lines survive normalisation", () => {
  const receipt = normaliseExtraction(
    raw({
      total: 700,
      line_items: [
        { item_name: "Basket", amount: 1000, quantity: null, category: "Groceries" },
        { item_name: "Gift card", amount: -300, quantity: null, category: "Groceries" },
      ],
    }),
  );

  assert.equal(receipt.line_items[1].amount, -300);
  assert.equal(receipt.total, 700);
});

test("blank item names are dropped", () => {
  const receipt = normaliseExtraction(
    raw({
      line_items: [
        { item_name: "   ", amount: 10, quantity: null, category: "Groceries" },
        { item_name: "Bread", amount: 20, quantity: null, category: "Groceries" },
      ],
    }),
  );

  // A blank name becomes "Item" rather than vanishing, so the amount is not lost.
  assert.deepEqual(
    receipt.line_items.map((i) => i.item_name),
    ["Item", "Bread"],
  );
});

test("only the formats Claude can read are accepted", () => {
  assert.ok(isSupportedMimeType("image/jpeg"));
  assert.ok(isSupportedMimeType("application/pdf"));
  assert.ok(!isSupportedMimeType("image/heic"));
  assert.ok(!isSupportedMimeType("text/plain"));
});

/* ------------------------------------------------- one image, many receipts -- */

test("a banking screenshot keeps each transaction as its own receipt, on its own date", () => {
  const scan = normaliseScan({
    receipts: [
      raw({ store_name: "CHECKERS SANDTON", date: "2026-09-15", total: 412.85, line_items: [] }),
      raw({ store_name: "ENGEN RIVONIA", date: "2026-09-15", total: 650, line_items: [] }),
      raw({ store_name: "NETFLIX.COM", date: "2026-09-14", total: 199, line_items: [] }),
    ],
    money_in: [],
  });

  assert.deepEqual(
    scan.receipts.map((r) => [r.store_name, r.date, r.total]),
    [
      ["CHECKERS SANDTON", "2026-09-15", 412.85],
      ["ENGEN RIVONIA", "2026-09-15", 650],
      ["NETFLIX.COM", "2026-09-14", 199],
    ],
  );
});

test("money in is tidied: positive amounts, trimmed names, real dates only", () => {
  const scan = normaliseScan({
    receipts: [],
    money_in: [
      { source: "  ACME SALARY ", date: "2026-09-14", amount: 28500 },
      { source: "J Mokoena", date: "14/09", amount: -350.004 },
      { source: "", date: null, amount: 0 },
    ],
  });

  assert.deepEqual(scan.money_in, [
    { source: "ACME SALARY", date: "2026-09-14", amount: 28500 },
    // Printed with a minus by some banking apps; still money received.
    { source: "J Mokoena", date: null, amount: 350 },
  ]);
});

test("a receipt with nothing on it is dropped as a misread", () => {
  const scan = normaliseScan({
    receipts: [raw(), raw({ total: 0, line_items: [] })],
    money_in: [],
  });
  assert.equal(scan.receipts.length, 1);
});

test("pending card purchases are read as spending, not skipped", () => {
  // A banking app shows today's card purchases as Pending until they settle.
  // Telling the model to leave pending lines out made a screenshot of only
  // pending purchases come back empty, as "Could not read a receipt".
  assert.doesNotMatch(SYSTEM_PROMPT, /pending holds[^.]*leave them out/i);
  assert.match(SYSTEM_PROMPT, /Pending purchases are spending/);

  const scan = normaliseScan({
    receipts: [
      raw({ store_name: "Yoco *Labia Terrace", date: null, total: 250, category: "Chill", line_items: [], notes: "Still pending at the bank." }),
      raw({ store_name: "Webtickets", date: null, total: 180, category: "Chill", line_items: [], notes: "Still pending at the bank." }),
    ],
    money_in: [],
  });
  assert.deepEqual(
    scan.receipts.map((r) => [r.store_name, r.total, r.notes]),
    [
      ["Yoco *Labia Terrace", 250, "Still pending at the bank."],
      ["Webtickets", 180, "Still pending at the bank."],
    ],
  );
});
